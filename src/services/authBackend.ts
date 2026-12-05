// services/authBackend.ts — the ONE place that decides which backend signup / login / forgot PIN /
// rebind / KYC run on. Screens and slices call this file, never `portal.signup.*` or the SEM
// wrappers directly.
//
// ── CURRENT SPEC (2026-10-04): MOE'S v7 DOC — `ENV.AUTH_BACKEND = 'baas'` ───────────────────────────
// "Super App — Signup and Migration API Instructions" v7.0 (Abdurrahman_Signup_Migration_Instructions_v7.pdf).
// The app talks **only to BaaS** (`/api/v1/signup/*`). BaaS calls Samilgo internally; the app never
// sends a Samilgo payload (request_key / request_type / req_header_info) and never calls the gateway
// for these flows. Its "Common Mistakes" are rules for this file:
//   • do NOT generate an OTP yourself — BaaS generates and sends it
//   • do NOT verify an OTP yourself   — BaaS (or Samilgo, for forgot PIN / rebind) verifies it
//   • do NOT skip check-phone         — it decides signup vs existing-customer login
//   • do NOT send didit_session_info in create-pin — KYC is a separate step AFTER create-pin
//   • ALWAYS store the token from create-pin / login-sync; ALWAYS send device_no as a UUID
// Flow order on this backend: check-phone → send-otp → verify-otp → create-pin (= register + token)
// → kyc-session → kyc-status → request-card. An existing customer (check-phone exists:true) goes
// send-otp → verify-otp → login-sync instead (see PhoneEntryScreen + OtpScreen flow 'login').
// Full notes: CLAUDE.md → "Moe's v7 instructions".
//
// The other two values of `ENV.AUTH_BACKEND` ('switch' = Samilgo `mobile_app_*` through the gateway,
// 'superapp' = SEMAlgo's `mobile_superapp_cust_*` family) are **dormant** — kept in the tree so a
// switch back is one line, not a rebuild. Nothing in the v7 flows reaches them.
//
// What differs between the backends, beyond the URL:
//   • **Screen order.** The switch's `mobile_app_cust_register` carries `didit_session_info`, so KYC
//     must finish first → SignupDetails → Kyc* → CreatePin(register). BaaS creates the customer at
//     `create-pin` and runs KYC against the token it returns → SignupDetails → CreatePin → Kyc*.
//     `KYC_BEFORE_PIN` drives that.
//   • **OTP channel.** BaaS signup = WhatsApp; forgot PIN / rebind = Samilgo SMS. `otpChannel()` is
//     what the screen copy reads, so a customer is never told the wrong channel.
//   • **Session.** A BaaS sign-in yields a `cp_token`, so every BaaS-backed screen works. A switch /
//     superapp sign-in yields a SEM token only → `authState.semOnly`, and those screens stay empty.
//
// Sign-in itself is not here: it has different *reducer* effects on each side (`cp_token` + 2FA vs
// `semOnly`), so it stays as two thunks in `store/authSlice.ts` — `signInWithPin` (BaaS login-sync)
// and `signInWithMpin` (SEM) — that `LoginScreen` and `CreatePinScreen` pick between with this flag.

import * as biometric from './biometric';
import { ENV } from '../config/env';
import { portal } from './portalApi';
import * as sem from './authService';
import { getDeviceNo } from '../utils/device';
import { BaasError } from '../api/baas';
import { nationalNumber } from '../utils/validators';
import type { DiditVerification } from '../api/types';

/** Which backend signup + login run on — see `ENV.AUTH_BACKEND` for what each one means. */
export const AUTH_BACKEND: 'baas' | 'switch' | 'superapp' = ENV.AUTH_BACKEND;

/** SEMAlgo's Technical Specification Document V1.0 family (docs/19-samilgo-superapp-apis.md). */
export const USE_SUPERAPP_AUTH = AUTH_BACKEND === 'superapp';
/** BaaS `/api/v1/signup/*`. Kept as a boolean because several screens already branch on it. */
export const USE_BAAS_AUTH = AUTH_BACKEND === 'baas';
/** Samilgo `mobile_app_cust_*` called directly. */
export const USE_SWITCH_AUTH = AUTH_BACKEND === 'switch';

/** Login + rebind run as the old Kotlin app does them (Samilgo gateway, see ENV.LOGIN_REBIND_BACKEND). */
export const OLD_APP_LOGIN = ENV.LOGIN_REBIND_BACKEND === 'old-app';
/** Mobile + PIN sign-in goes to BaaS `login-sync` (v7) — i.e. BaaS auth AND not the old-app login. */
export const USE_BAAS_LOGIN = USE_BAAS_AUTH && !OLD_APP_LOGIN;

/** Signup + KYC run as the old Kotlin app does them (Samilgo gateway, see ENV.SIGNUP_BACKEND). */
export const OLD_APP_SIGNUP = USE_BAAS_AUTH && ENV.SIGNUP_BACKEND === 'old-app';
/** Signup runs on BaaS `/signup/*` (v7). */
export const USE_BAAS_SIGNUP = USE_BAAS_AUTH && !OLD_APP_SIGNUP;
/** Signup + KYC on the Samilgo side (old app, or the dormant 'switch' backend). */
const SEM_SIGNUP = !USE_BAAS_AUTH || OLD_APP_SIGNUP;

/**
 * true → the identity check runs **before** the PIN screen.
 *
 * Only the `switch` family needs that, because its `mobile_app_cust_register` carries
 * `didit_session_info` and so cannot be sent until Didit has finished. BaaS's `create-pin` and the
 * Super App's `mobile_superapp_cust_register` both register without a KYC field, so for them the PIN
 * screen comes first and KYC follows it.
 */
export const KYC_BEFORE_PIN = USE_SWITCH_AUTH || OLD_APP_SIGNUP;

/** Which flow an OTP belongs to. The switch has one OTP endpoint; BaaS has one per flow. */
export type OtpPurpose = 'signup' | 'reset' | 'rebind';

/**
 * What the screens must *say* the code arrived on. No screen hardcodes a channel.
 *
 * v7 "OTP Channel Summary": signup and existing-customer login = **WhatsApp** (BaaS generates,
 * sends and verifies it); forgot PIN and rebind = **SMS** (Samilgo/Twilio sends and verifies it).
 * The switch's own `mobile_app_send_otp` (only reachable when `AUTH_BACKEND` is not 'baas') is an SMS.
 */
export function otpChannel(purpose: OtpPurpose): 'SMS' | 'WhatsApp' {
  if (USE_BAAS_AUTH) return purpose === 'signup' && !OLD_APP_SIGNUP ? 'WhatsApp' : 'SMS';
  return 'SMS';
}

/**
 * Which gateway host the **non-doc** calls go to.
 *
 * SEMAlgo's Technical Specification Document V1.0 defines four APIs and none of them is a phone
 * check, an OTP, a PIN reset or a rebind. Those still come from the older `mobile_app_*` family —
 * but in `superapp` mode they must run on the **same host as the login**, or they act on a customer
 * who does not exist there. That bit the rebind first: login refused `63516303` with
 * "already binded to other deviceId" on UAT, and the Rebind button would have called
 * `mobile_app_change_device_id` on **production**, where that customer is a different record.
 *
 * `undefined` keeps the default `ENV.API_BASE_URL`, which is what the other two backends want.
 */
const GATEWAY = USE_BAAS_AUTH
  ? // BaaS auth never talks to the gateway — except the old-app login + rebind, which post to the old
    // app's own host with its own URL shape (`${base}${request_type}`)
    OLD_APP_LOGIN || OLD_APP_SIGNUP
    ? { baseURL: ENV.OLD_APP_BASE_URL }
    : undefined
  : ENV.SUPERAPP_BASE_URL
  ? { endpoint: ENV.SUPERAPP_BASE_URL }
  : undefined;

/** Does this OTP purpose run on the Samilgo gateway (the old app's calls) instead of BaaS?
 *  Everything when auth is not 'baas'; with 'baas', only rebind — and only while it is the old app's. */
function viaSamilgo(purpose: OtpPurpose): boolean {
  // forgot PIN rides with the old-app login (2026-10-09, user OK): cust_validation → send_otp (SMS) →
  // verify_otp → mobile_app_forgot_mpin, like the old CommonPhoneFragment(isFromReset) → MobilePinFragment
  return (
    !USE_BAAS_AUTH ||
    (OLD_APP_LOGIN && (purpose === 'rebind' || purpose === 'reset')) ||
    (OLD_APP_SIGNUP && purpose === 'signup')
  );
}

/** The same target, for callers outside this file (authSlice's rebind-then-login shortcut). */
export function gatewayTarget() {
  return GATEWAY;
}

/** A 404 from BaaS validate == "this number has no wallet", which is what `false` means here. */
function notFound(e: any): boolean {
  return e instanceof BaasError ? e.status === 404 : e?.status === 404;
}

/**
 * Both backends want the **bare local number** with the country code sent separately — BaaS answers
 * `404 "Customer not found"` for `"+923002522885"`, and the switch answers "MobileNumber not found".
 * Normalising here rather than in each screen is deliberate: the reset and rebind screens used to hand
 * over their raw text field (so spaces, dashes or a typed-in "+92" went straight to the server) while
 * signup called `nationalNumber()` without the dial code, so it could not strip one either. This is
 * the one choke point every flow passes through, so it is the only place that has to be right.
 */
function local(mobile: string, cc: string): string {
  return nationalNumber(mobile, cc);
}

/**
 * Does this number already have a wallet?
 *  - signup wants `false` to continue (an existing number is sent to Login)
 *  - reset / rebind want `true` (there has to be an account to act on)
 */
export async function isRegistered(mobile: string, cc: string, purpose: OtpPurpose): Promise<boolean> {
  const phone = local(mobile, cc);
  if (viaSamilgo(purpose)) return sem.isCustomerRegistered(phone, GATEWAY);
  try {
    if (purpose === 'signup') return (await portal.signup.checkPhone(phone, cc))?.exists === true;
    const r =
      purpose === 'reset'
        ? await portal.signup.forgotPin.validate(phone, cc)
        : await portal.signup.rebind.validate(phone, cc);
    // v2.0 answers { success, exists } — a bare success with no `exists` still means "found"
    return r?.exists !== false;
  } catch (e) {
    if (notFound(e)) return false;
    throw e;
  }
}

/** Words for the two BaaS OTP failures a customer can actually hit. Everything else keeps the
 *  server's own message. */
function otpError(e: any): Error {
  if (e instanceof BaasError) {
    // v7: "Rate limit: max 3 OTPs per hour per phone. If exceeded: 429 with retry_in_minutes."
    if (e.status === 429) {
      const mins = Number(e.body?.retry_in_minutes);
      return new Error(
        Number.isFinite(mins) && mins > 0
          ? `Too many codes requested for this number. Please try again in ${Math.ceil(mins)} minute${Math.ceil(mins) === 1 ? '' : 's'}.`
          : 'Too many codes requested for this number. Please try again later.',
      );
    }
    // signup send-otp / verify-otp sit behind an API-key gate (prod too — see ENV.BAAS_API_KEY)
    if (e.status === 401 && /api key/i.test(e.message || '')) {
      return new Error('The verification service is not available in this build yet. Please try again later.');
    }
  }
  return e instanceof Error ? e : new Error(String(e));
}

/**
 * Send the code. The channel is `otpChannel(purpose)` — tell the customer that one, not "SMS".
 *
 * **The app never generates the code** (v7: "Do NOT generate OTP yourself — our API generates and
 * sends it"). Signup / existing-customer: BaaS generates + sends over WhatsApp. Forgot PIN / rebind:
 * Samilgo sends an SMS. Either way the same side that sent it verifies it in [verifyOtp].
 */
export async function sendOtp(mobile: string, cc: string, purpose: OtpPurpose): Promise<void> {
  const phone = local(mobile, cc);
  if (viaSamilgo(purpose)) {
    await sem.sendOtp(phone, cc, GATEWAY);
    return;
  }
  try {
    if (purpose === 'signup') await portal.signup.sendOtp(phone, cc);
    else if (purpose === 'reset') await portal.signup.forgotPin.sendOtp(phone, cc);
    else await portal.signup.rebind.sendOtp(phone, cc);
  } catch (e) {
    throw otpError(e);
  }
}

/** Verify the code — **on the server** (v7: "Do NOT verify OTP yourself — our API verifies it").
 *  Throws with the server's own words when it is wrong or expired. */
export async function verifyOtp(mobile: string, cc: string, otp: string, purpose: OtpPurpose): Promise<void> {
  const phone = local(mobile, cc);
  if (viaSamilgo(purpose)) {
    await sem.verifyOtp(phone, cc, otp, GATEWAY);
    return;
  }
  try {
    if (purpose === 'signup') await portal.signup.verifyOtp(phone, cc, otp);
    else if (purpose === 'reset') await portal.signup.forgotPin.verifyOtp(phone, cc, otp);
    else await portal.signup.rebind.verifyOtp(phone, cc, otp);
  } catch (e) {
    throw otpError(e);
  }
}

/** Forgot PIN, last step. The OTP must already be verified — both backends check that. */
export async function resetPin(mobile: string, cc: string, newPin: string): Promise<string> {
  const phone = local(mobile, cc);
  let msg: string;
  if (viaSamilgo('reset')) {
    msg = await sem.forgotMpin(phone, newPin, GATEWAY);
  } else {
    const r = await portal.signup.forgotPin.reset({
      phone,
      country_code: cc,
      new_pin: newPin,
      confirm_pin: newPin,
      device_no: await getDeviceNo(),
    });
    msg = r?.message || r?.samilgo_status || 'PIN reset successfully';
  }
  // the PIN saved for fingerprint login is the old one now — drop it; the next PIN sign-in offers it again
  await biometric.disable();
  return msg;
}

/** Rebind, last step: move the account's device binding to this phone. */
export async function rebindDevice(mobile: string, cc: string): Promise<string> {
  const device_no = await getDeviceNo();
  const phone = local(mobile, cc);
  if (viaSamilgo('rebind')) {
    // the old app shows `resp_data.status` as a toast and goes back to Login
    const r: any = await sem.changeDevice(phone, GATEWAY);
    return typeof r === 'string' ? r : r?.status || r?.message || 'Device rebind successful';
  }
  const r = await portal.signup.rebind.execute({ phone, country_code: cc, device_no });
  return r?.message || r?.samilgo_status || 'Device rebind successful';
}

/**
 * Didit session for the KYC WebView. `session_number` / `workflow_id` are only used by the switch's
 * register call, so on BaaS they come back empty and nothing reads them.
 *
 * **Both Didit calls go through `GATEWAY` too.** They used to default to `ENV.API_BASE_URL`, i.e. a
 * session was created on **production** while the customer was being registered on UAT — and the
 * session id is then embedded in `mobile_app_cust_register`'s `didit_session_info`, so the register
 * would have carried a session the UAT switch has never heard of. Same class of bug as the rebind one.
 */
export async function kycSession(): Promise<{
  url: string;
  session_id: string;
  session_number: number | string;
  workflow_id: string;
  /** the callback URL prefix the WebView watches for (old app: `resp_data.callback`) */
  callback?: string;
}> {
  if (SEM_SIGNUP) {
    const s = await sem.getDiditSession(GATEWAY);
    return {
      url: s.url,
      session_id: s.session_id,
      session_number: s.session_number,
      workflow_id: s.workflow_id,
      callback: s.callback,
    };
  }
  const r = await portal.signup.kycSession();
  return { url: r?.session_url || '', session_id: r?.session_id || '', session_number: '', workflow_id: '' };
}

/** Normalised to the three words the screens understand: verified | declined | pending. */
export async function kycStatus(sessionId?: string): Promise<string> {
  if (SEM_SIGNUP) return normaliseKyc((await kycVerification(sessionId)).status);
  const r = await portal.signup.kycStatus();
  // v7 prints `status`; the 2026-09 live responses used `kyc_status` — accept both
  return String(r?.status || r?.kyc_status || 'pending').toLowerCase();
}

/** Didit's words → verified | declined | pending. */
export function normaliseKyc(raw?: string): string {
  const s = String(raw || '').toLowerCase();
  return s.includes('approv') || s.includes('verified') ? 'verified' : s.includes('declin') || s.includes('reject') ? 'declined' : s || 'pending';
}

/**
 * The whole Didit result on the Samilgo side (`mobile_app_get_didit_verification_status`) — the old app's
 * CustomPinFragment reads it once and prefills Basic / Card / Identity info from it, and the register call
 * takes its `workflow_id`.
 */
export async function kycVerification(sessionId?: string): Promise<DiditVerification> {
  if (!sessionId) throw new Error('No verification session to check.');
  return sem.getDiditVerification(sessionId, GATEWAY);
}
