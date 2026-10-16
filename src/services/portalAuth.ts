// services/portalAuth.ts — sign-in exactly like the customer portal's auth provider:
//   POST /api/v1/auth/login { phone, password } → { success, token, user }   (mobile number)
//   POST /api/v1/auth/login { email, password } → { success, token, user }   ("Use email instead";
//                                                  the old /api/login is 404 on UAT since cleanup-uat-v7)
//   role must be "customer" either way, then:
//   GET  /2fa/status (with that token) → enabled?
//   POST /2fa/check-device { email, device_id } → needs_2fa?
//   POST /2fa/login-verify { email, token | backup_code } → verified → POST /2fa/trust-device
// The token is only persisted (cp_token) once the 2FA step, if any, has passed.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { baasToken, BaasError } from '../api/baas';
import { portal, PortalUser } from './portalApi';
import { getDeviceNo } from '../utils/device';

const DEVICE_KEY = 'appo_device_id';
const USER_KEY = 'cp_user'; // last known /me, so a flaky server never bounces a signed-in customer to Login

async function cacheUser(user: PortalUser | null | undefined) {
  try {
    if (user) await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));
    else await AsyncStorage.removeItem(USER_KEY);
  } catch {
    /* cache only */
  }
}

async function cachedUser(): Promise<PortalUser | null> {
  try {
    const raw = await AsyncStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as PortalUser) : null;
  } catch {
    return null;
  }
}

/** Stable per-install id the portal uses for trusted devices (`appo_device_id`). */
export async function deviceId(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(DEVICE_KEY);
    if (saved) return saved;
    const id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    await AsyncStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return 'dev-unknown';
  }
}

export interface Pending2fa {
  token: string;
  /** carried through 2FA so the refresh token is not lost between the two steps */
  refresh?: string | null;
  user: PortalUser;
  email: string;
  deviceId: string;
}

export type SignInResult =
  | { needs2fa: false; token: string; user: PortalUser }
  | { needs2fa: true; pending: Pending2fa };

/** AsyncStorage key: the phone+device pairs that have already been through the migration (or a
 *  rebind), so the customer is taken through it once per phone, not on every login. */
const BOUND_KEY = 'appo_device_bound_v1';
const pairKey = (phone: string, deviceNo: string) => phone.replace(/[^0-9]/g, '') + ':' + deviceNo;

async function alreadyBound(phone: string, deviceNo: string): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(BOUND_KEY);
    return !!raw && (JSON.parse(raw) as string[]).includes(pairKey(phone, deviceNo));
  } catch {
    return false;
  }
}

/** Called once the rebind succeeds, so the next login on this phone goes straight in. */
export async function markDeviceBound(phone: string, deviceNo?: string): Promise<void> {
  try {
    const dev = deviceNo || (await getDeviceNo());
    const raw = await AsyncStorage.getItem(BOUND_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    const k = pairKey(phone, dev);
    if (!list.includes(k)) list.push(k);
    await AsyncStorage.setItem(BOUND_KEY, JSON.stringify(list.slice(-20)));
  } catch {}
}

/** The server's own signal that this is an existing (Samilgo) customer: `login-sync` answers with a
 *  `samilgo_customer_id`. `null` / "" means there is no Samilgo account behind this login, so the
 *  customer goes straight in. With an id, the phone in hand still has to be bound to the account —
 *  number → SMS OTP → verify → `rebind/execute` → sign in again — and that is done once per device. */
export function isSamilgoCustomer(r: { samilgo_customer_id?: string | null }): boolean {
  return !!r.samilgo_customer_id;
}

export async function signIn(email: string, password: string): Promise<SignInResult> {
  const r = await portal.login(email.trim(), password);
  return finishLogin(r.token, r.user, email.trim(), r.refresh_token);
}

/** The login route wants the country code + number as bare digits: "+507 6351-6303" → "50763516303". */
export function loginPhone(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** Sign in with a mobile number (any formatting — it is reduced to digits for the server). */
export async function signInWithPhone(phone: string, password: string): Promise<SignInResult> {
  try {
    const r = await portal.loginWithPhone(loginPhone(phone), password);
    return finishLogin(r.token, r.user, r.user?.email, r.refresh_token);
  } catch (e) {
    if (e instanceof BaasError && (e.status === 401 || e.status === 400)) {
      throw new BaasError('Incorrect mobile number or password.', e.status, e.body);
    }
    throw e;
  }
}

/**
 * Mobile number + 6-digit PIN on BaaS (`POST /signup/login-sync`). Used only when
 * `ENV.USE_BAAS_AUTH` is true — the switch-only sign-in lives in `authService.switchLogin`.
 *
 * `phone` must be the **bare local number** with `country_code` separate: the pair is part of the
 * lookup, so a concatenated "+923002522885" answers 404 "Customer not found". `device_no` is the
 * same UUID the signup used; BaaS does not appear to verify it today (a foreign UUID still answers
 * on the PIN), but it is sent because the doc names it and rebinding depends on it.
 *
 * Errors carry no `code` field, only English prose, so they are mapped by status, not by text.
 */
export async function signInWithPin(phone: string, countryCode: string, pin: string): Promise<SignInResult> {
  try {
    const r = await portal.signup.loginSync({
      phone: phone.replace(/\D/g, ''),
      country_code: countryCode,
      pin,
      // v7 body is exactly { phone, country_code, pin } — device_no belongs to create-pin,
      // forgot-pin/reset and rebind/execute only. (It used to be sent here too; the server ignored it.)
    });
    // `login-sync` returns a **thinner** user than `/auth/login`: the v5.0 doc shows only
    // `{ id, kyc_status }` — no `role` and no `email`. `finishLogin` rejects anything whose role is
    // not "customer", so passing it through raw fails every phone sign-in with
    // "This app is for customers only. You are undefined". This route is customer-only by
    // definition, so a missing role is filled in; a role the server *does* send is still honoured.
    // Seen live on prod 2026-09-30: a successful login-sync answers
    // `{success, message, user_id, samilgo_customer_id, token}` with **no `user` object at all** —
    // thinner even than the doc's `{id, kyc_status}`. So the id comes from the top-level `user_id`,
    // or the session would open with an empty id and every by-user call (push register, XP, loyalty)
    // would go out wrong. `/me` fills the rest on the next restore.
    const raw = (r.user || {}) as Partial<PortalUser>;
    const user: PortalUser = {
      ...(raw as PortalUser),
      id: raw.id || r.user_id || '',
      email: raw.email || '',
      role: raw.role || 'customer',
    };
    return await finishLogin(r.token || '', user, user.email, r.refresh_token);
  } catch (e) {
    if (e instanceof BaasError) {
      if (e.status === 404) throw new BaasError('No AppO wallet is registered on this number. Please sign up first.', 404, e.body);
      if (e.status === 401 || e.status === 400) throw new BaasError(e.message || 'Incorrect mobile number or PIN.', e.status, e.body);
    }
    throw e;
  }
}

/** Shared tail of both sign-in paths: role check → 2FA decision → store the token. */
async function finishLogin(token: string, user: PortalUser, email?: string | null, refresh?: string | null): Promise<SignInResult> {
  if (!token || !user) throw new BaasError('Login failed — no session returned.', 502);
  if (user.role !== 'customer') {
    throw new BaasError(`This app is for customers only. You are ${user.role}.`, 403);
  }
  const mail = (email || user.email || '').trim();
  await cacheUser(user);
  let enabled = false;
  try {
    enabled = !!(await portal.twoFactor.status(token)).enabled;
  } catch {
    enabled = false;
  }
  if (enabled) {
    const dev = await deviceId();
    let needs = true;
    try {
      needs = !!(await portal.twoFactor.checkDevice(mail, dev)).needs_2fa;
    } catch {
      needs = false; // portal: a failing device check does not block the login
    }
    if (needs) return { needs2fa: true, pending: { token, refresh, user, email: mail, deviceId: dev } };
  }
  await baasToken.set(token, refresh ?? null);
  return { needs2fa: false, token, user };
}

/** Authenticator code. */
export async function complete2fa(p: Pending2fa, code: string): Promise<{ token: string; user: PortalUser }> {
  const r = await portal.twoFactor.loginVerify({ email: p.email, token: code.trim() });
  if (!r?.verified) throw new BaasError(r?.error || 'Invalid code', 401);
  try {
    await portal.twoFactor.trustDevice(p.deviceId, p.token);
  } catch {
    /* trusting the device is best effort */
  }
  await baasToken.set(p.token, p.refresh ?? null);
  return { token: p.token, user: p.user };
}

/** Backup code (no device trust, like the portal). */
export async function completeBackup(p: Pending2fa, code: string): Promise<{ token: string; user: PortalUser }> {
  const r = await portal.twoFactor.loginVerify({ email: p.email, backup_code: code.trim() });
  if (!r?.verified) throw new BaasError(r?.error || 'Invalid backup code', 401);
  await baasToken.set(p.token, p.refresh ?? null);
  return { token: p.token, user: p.user };
}

/** App start: a stored cp_token that /me still accepts re-opens the session. */
export async function restore(): Promise<{ token: string; user: PortalUser } | null> {
  const token = await baasToken.restore();
  if (!token) return null;
  try {
    const user = await portal.me();
    if (user?.role && user.role !== 'customer') throw new BaasError('not a customer', 403);
    await cacheUser(user);
    // /me may have been replayed after a silent refresh — report the token that is live now
    return { token: baasToken.get() || token, user };
  } catch (e) {
    // only a rejected token ends the session; a 5xx / network blip keeps the customer signed in
    // on the last known profile and the screens reload their data when the server is back
    if (e instanceof BaasError && (e.status === 401 || e.status === 403)) {
      await baasToken.set(null);
      await cacheUser(null);
      return null;
    }
    const last = await cachedUser();
    return last ? { token, user: last } : null;
  }
}

export async function signOut() {
  await baasToken.set(null);
  await cacheUser(null);
}
