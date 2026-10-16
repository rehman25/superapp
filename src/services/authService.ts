// services/authService.ts — auth/onboarding operations, field-for-field like the reference
// Kotlin app (CommonPhoneFragment / CommonOtpFragment / ScannerActivity / CustomPinFragment /
// CustSignUp.makeRequest / IsExistInSwitchViewModel).

import { ApiError, callApi, callApiRaw, setAuthToken, setKeepAliveTarget } from '../api/httpClient';
import type { CallOptions } from '../api/httpClient';
import { RequestType } from '../api/endpoints';
import { ENV } from '../config/env';
import { keyStore } from '../security/keyStore';
import { getDeviceNo } from '../utils/device';
import { portal } from './portalApi';
import type {
  CardSummary,
  CustomerProfile,
  DiditSession,
  DiditVerification,
  KeyInfo,
} from '../api/types';

const inst_id = ENV.INST_ID;

/** Bootstrap DMK then DEK. Call before secured card operations. */
export async function bootstrapKeys(): Promise<void> {
  const dmkRes = await callApi<Record<string, never>, { dmk?: string; dmk_kcv?: string }>(
    RequestType.GET_DMK,
    {} as any,
  );
  if (dmkRes?.dmk) keyStore.setDmk(dmkRes.dmk, dmkRes.dmk_kcv);

  const dekRes = await callApi<Record<string, never>, { dek?: string; dek_kcv?: string }>(
    RequestType.GET_DEK,
    {} as any,
  );
  if (dekRes?.dek) keyStore.setEncryptedDek(dekRes.dek, dekRes.dek_kcv);
  await keyStore.persist();
}

/** Absorb key_info + token_info returned by login (reference IsExistInSwitchRepository).
 *  Exported because `services/superapp.ts` needs the same absorption after its own register/login. */
export function ingestSession(profile: CustomerProfile | undefined) {
  const key: KeyInfo | undefined = profile?.key_info;
  if (key?.dmk) {
    // `key_info.dek` is the DEK **encrypted under the DMK** — the old app's PinEncryptionProcess
    // (`clearDek = decrypt3DES(dmk, encryptedDek)`) decrypts it before every PIN block, and it never
    // treated the field as clear. Storing it clear here made every mapp_setpin / mapp_pin_verify block
    // wrong (read 2026-10-05). The KCVs are checked like the old app's isDEKValid: loosely (it compares
    // 4 chars and only logs), so a KCV the switch pads differently does not block the sign-in.
    try {
      // with the KCVs the doc wants verified (TSD v1.10 steps 1–2)
      keyStore.setDmk(key.dmk, key.dmk_kcv);
      if (key.dek) keyStore.setEncryptedDek(key.dek, key.dek_kcv);
    } catch (e: any) {
      // a KCV the switch formats differently must not block the sign-in — the old app only logs it;
      // store the decrypted keys anyway so the PIN block is still formed the documented way
      console.warn('key_info KCV check failed:', String(e?.message || e));
      try {
        keyStore.setDmk(key.dmk);
        if (key.dek) keyStore.setEncryptedDek(key.dek);
      } catch {
        keyStore.setClearKeys(key.dmk, key.dek);
      }
    }
    keyStore.persist();
  }
  const token = profile?.token_info?.access_token;
  // the refresh token is kept next to it (mobile_app_renew_token itself re-sends the access token, like the old app)
  if (token) setAuthToken(token, profile?.token_info?.refresh_token ?? null);
}

/**
 * mobile_app_cust_validation — reference semantics:
 *   HTTP 200            → the number already has an account
 *   HTTP 500 + resp_info → not registered yet (proceed to OTP)
 *   anything else        → network/unknown error (thrown)
 */
export async function isCustomerRegistered(mobile: string, opts?: CallOptions): Promise<boolean> {
  try {
    await callApiRaw(RequestType.CUST_VALIDATION, { inst_id, mobile_num: mobile }, opts);
    return true;
  } catch (e) {
    if (e instanceof ApiError && e.httpStatus === 500 && e.respInfo) return false;
    throw e;
  }
}

/** mobile_app_send_otp */
export function sendOtp(mobile: string, phn_no_cc: string, opts?: CallOptions) {
  return callApi(RequestType.SEND_OTP, {
    inst_id,
    phn_no_cc,
    mobile_num: mobile,
    entity_type: '@CUSTOMER',
  }, opts);
}

/** mobile_app_verify_otp — resolves with resp_data.message on success. */
export async function verifyOtp(mobile: string, phn_no_cc: string, otp: string, opts?: CallOptions): Promise<string> {
  const data = await callApi<any, { message?: string }>(RequestType.VERIFY_OTP, {
    inst_id,
    phn_no_cc,
    mobile_num: mobile,
    otp,
  }, opts);
  return data?.message || 'OTP verified';
}

/** mobile_app_get_didit_session (header-less digest envelope). */
export async function getDiditSession(opts?: CallOptions): Promise<DiditSession> {
  const data = await callApi<any, DiditSession>(RequestType.GET_DIDIT_SESSION, {
    inst_id,
    callback_method: 'both',
  }, opts);
  if (!data?.url) throw new Error('Identity verification session could not be created.');
  return data;
}

/** mobile_app_get_didit_verification_status → flattened DiditVerification. */
export async function getDiditVerification(session_id: string, opts?: CallOptions): Promise<DiditVerification> {
  const raw: any = await callApi(RequestType.GET_DIDIT_STATUS, { inst_id, session_id }, opts);
  // Reference model: resp_info.resp_data.resp_info.resp_data.{...} — unwrap defensively.
  const inner = raw?.resp_info?.resp_data ?? raw?.resp_data ?? raw ?? {};
  const idv = inner.id_verification || {};
  const face = inner.face_match || {};
  const live = inner.liveness || {};
  return {
    sessionId: inner.session_id || session_id,
    sessionNumber: inner.session_number,
    workflowId: inner.workflow_id,
    status: inner.status || idv.status || 'Unknown',
    idStatus: idv.status,
    faceStatus: face.status,
    livenessStatus: live.status,
    documentType: idv.document_type,
    documentNumber: idv.document_number,
    personalNumber: idv.personal_number,
    firstName: idv.first_name,
    lastName: idv.last_name,
    fullName: idv.full_name,
    dateOfBirth: idv.date_of_birth,
    gender: idv.gender,
    maritalStatus: idv.marital_status,
    address: idv.address || idv.formatted_address || idv.parsed_address?.formatted_address,
    nationality: idv.nationality,
    issuingState: idv.issuing_state,
    portraitImage: idv.portrait_image || face.source_image || live.reference_image,
    frontImage: idv.front_image || idv.full_front_image,
    backImage: idv.back_image || idv.full_back_image,
    raw: inner,
  };
}

export function getCardProducts() {
  return callApi<any, CardSummary[]>(RequestType.CARD_PRODUCT_TYPE, { inst_id });
}

/* ------------------------------------------------------- Link Card (SEM) --
 * Moe's "Link Card Api" doc: the customer picks a card type, and only a BANK_CARD needs an OTP.
 *   BANK_CARD  → mobile_app_addon_card_validation (sends the OTP to the registered mobile)
 *                → mobile_app_exist_cust_instcard_register { …, otp }
 *   the others → mobile_app_exist_cust_instcard_register straight away (no phn_no_cc, no otp)
 * `expiry_date` is MMYY ("0231"), `phn_no_cc` carries the plus ("+91").
 */

export type LinkCardType = 'BANK_CARD' | 'GIFT_CARD' | 'LOYALTY_CARD' | 'COUPON_CARD' | 'ACCESS_CARD';

export interface LinkCardInput {
  mobile: string; // bare local number, no country code
  phn_no_cc: string; // with the plus, e.g. "+507"
  card_num: string;
  expiry_date: string; // MMYY
  cvv: string;
  card_type: LinkCardType;
}

/** Only a bank card needs this step — it validates the card and sends the OTP. */
export async function validateAddonCard(p: LinkCardInput): Promise<string> {
  const data = await callApi<any, { message?: string }>(RequestType.ADDON_CARD_VALIDATION, {
    inst_id,
    mobile_num: p.mobile,
    card_num: p.card_num,
    expiry_date: p.expiry_date,
    cvv: p.cvv,
    card_type: p.card_type,
    phn_no_cc: p.phn_no_cc,
  });
  return data?.message || 'Card validated, OTP sent.';
}

/** Links the card to the customer. `otp` is required for BANK_CARD and omitted for the rest. */
export async function registerExistingCustCard(p: LinkCardInput & { otp?: string }): Promise<CardSummary & Record<string, any>> {
  const bank = p.card_type === 'BANK_CARD';
  return callApi<any, any>(RequestType.EXIST_CUST_INSTCARD_REGISTER, {
    card_num: p.card_num,
    cvv: p.cvv,
    expiry_date: p.expiry_date,
    inst_id,
    mobile_num: p.mobile,
    card_type: p.card_type,
    ...(bank ? { phn_no_cc: p.phn_no_cc, otp: p.otp } : {}),
  });
}

/** request_data for mobile_app_cust_register — **exactly** the payload Waseem (Samilgo) sent on
 *  2026-09-28, key for key. Notably it carries **no** `name_on_card`, `bin`, `subproduct_id` or
 *  `product_id` (an earlier guess had those), and `origin_country` is the country's **name**
 *  ("India") while `country` is the ISO-2 code ("IN"). `session_number` came back as a number. */
export interface RegisterPayload {
  cust_name: string;
  phn_no_cc: string; // "+91"
  origin_country: string; // country NAME, e.g. "India"
  is_pep: boolean;
  identity_type: string; // "Identity Card"
  /** SEMAlgo's Technical Specification Document V1.0 carries this; Waseem's payload did not. */
  name_on_card?: string;
  /** Waseem's payload carries this; the doc does not. Sent only when KYC actually produced one. */
  didit_session_info?: { session_id: string; session_number: number | string; workflow_id: string };
  mobile: string; // bare local number
  email: string;
  address: string;
  dob: string; // DDMMYYYY
  national_id: string;
  gender: string; // M | F | O
  marital_status: string; // M | S | D | W
  country: string; // ISO-2, e.g. IN
  /** the virtual card product picked on the old app's Card Info step */
  bin?: string;
  subproduct_id?: string;
  product_id?: string;
  mpin: string;
}

/** Sign-up on the BaaS like the portal: POST /api/v2/register (e-mail + password = the
 *  6-digit MPIN, name, E.164 phone, country, ID document details from the Didit step). */
export async function registerCustomer(p: RegisterPayload): Promise<any> {
  const phone = `+${p.phn_no_cc.replace(/\D/g, '')}${p.mobile.replace(/\D/g, '')}`;
  return portal.register({
    email: p.email,
    password: p.mpin,
    full_name: p.cust_name,
    phone,
    country: p.country,
    id_type: p.identity_type,
    id_number: p.national_id,
    dob: p.dob,
    gender: p.gender,
    address: p.address,
  });
}

/** Switch registration — `mobile_app_cust_register`. The key **order** below is Waseem's payload
 *  verbatim (2026-09-28); the gateway hashes the serialised body, so keeping the order identical
 *  costs nothing and removes one variable if it ever rejects us. */
/**
 * `mobile_app_cust_register`, with the body SEMAlgo's doc prints.
 *
 * Field order follows the doc. Two fields are conditional because the two specs we were given
 * disagree, and neither side has reconciled them:
 *  - **`name_on_card`** is in the doc, absent from Waseem's 2026-09-28 payload — sent when provided.
 *  - **`didit_session_info`** is the reverse: Waseem requires it, the doc has no KYC field at all —
 *    sent only when a Didit session actually exists, so neither spec is violated by an empty one.
 */
export async function registerCustomerOnSwitch(p: RegisterPayload, opts?: CallOptions): Promise<CustomerProfile> {
  const device_no = await getDeviceNo();
  // Key order = the live old app's CustSignUp.makeRequest (2026-10-09): didit_session_info after
  // identity_type, name_on_card after mobile, then the chosen card product (bin / subproduct_id /
  // product_id) before device_no. Optional fields are only sent when they exist.
  const body: Record<string, unknown> = {
    inst_id,
    cust_name: p.cust_name,
    phn_no_cc: p.phn_no_cc,
    origin_country: p.origin_country,
    is_pep: p.is_pep,
    identity_type: p.identity_type,
  };
  if (p.didit_session_info?.session_id) body.didit_session_info = p.didit_session_info;
  body.mobile = p.mobile;
  if (p.name_on_card) body.name_on_card = p.name_on_card;
  Object.assign(body, {
    email: p.email,
    address: p.address,
    dob: p.dob,
    national_id: p.national_id,
    gender: p.gender,
    marital_status: p.marital_status,
    country: p.country,
  });
  if (p.bin) body.bin = p.bin;
  if (p.subproduct_id) body.subproduct_id = p.subproduct_id;
  if (p.product_id) body.product_id = p.product_id;
  Object.assign(body, { device_no, mpin: p.mpin, confirm_mpin: p.mpin });
  return callApi<any, CustomerProfile>(RequestType.CUST_REGISTER, body, opts);
}

/**
 * Signup for a customer who already holds an AppO card — `mobile_app_new_cust_instcard_register`, the old
 * CustSignUp.makeNewRequest ("Do you have appO Card? Yes"). Body in the old app's exact order: no phn_no_cc, no
 * didit_session_info, no card product — the card itself (card_num / cvv / expiry_date) is the identity link.
 */
export async function registerWithInstCard(
  p: {
    cust_name: string;
    mobile: string;
    name_on_card: string;
    email: string;
    address: string;
    dob: string;
    national_id: string;
    gender: string;
    marital_status: string;
    country: string;
    card_num: string;
    cvv: string;
    expiry_date: string;
    mpin: string;
  },
  opts?: CallOptions,
): Promise<CustomerProfile> {
  const device_no = await getDeviceNo();
  return callApi<any, CustomerProfile>(
    RequestType.NEW_CUST_INSTCARD_REGISTER,
    {
      inst_id,
      cust_name: p.cust_name,
      mobile: p.mobile,
      name_on_card: p.name_on_card,
      email: p.email,
      address: p.address,
      dob: p.dob,
      national_id: p.national_id,
      gender: p.gender,
      marital_status: p.marital_status,
      country: p.country,
      card_num: p.card_num,
      cvv: p.cvv,
      expiry_date: p.expiry_date,
      device_no,
      mpin: p.mpin,
      confirm_mpin: p.mpin,
    },
    opts,
  );
}

/** mobile_app_cust_login (mobile + device_no + 6-digit MPIN). */
/** mobile_app_cust_login on the switch (mobile + device_no + 6-digit MPIN). */
export async function switchLogin(mobile: string, mpin: string, opts?: CallOptions): Promise<CustomerProfile> {
  const device_no = await getDeviceNo();
  // body is identical in both specs — SEMAlgo's doc prints {device_no, inst_id, mobile, mpin}
  const profile = await callApi<any, CustomerProfile>(RequestType.CUST_LOGIN, {
    inst_id,
    device_no,
    mobile,
    mpin,
  }, opts);
  setKeepAliveTarget(opts); // the token is renewed on the login's own host
  ingestSession(profile);
  return profile;
}

/** mobile_app_forgot_mpin (after OTP) — reference MobilePinFragment.makeJsonRequestForForgotMpin. */
export async function forgotMpin(mobile: string, newMpin: string, opts?: CallOptions): Promise<string> {
  const device_id = await getDeviceNo();
  const data = await callApi<any, { status?: string }>(RequestType.FORGOT_MPIN, {
    inst_id,
    device_id,
    app_type: '@CUSTOMER_APP',
    mobile_num: mobile,
    new_mpin: newMpin,
  }, opts);
  return data?.status || 'Mobile PIN updated successfully';
}

/** mobile_app_change_device_id (Tap to Rebind, after OTP). */
export async function changeDevice(mobile: string, opts?: CallOptions) {
  const device_no = await getDeviceNo();
  return callApi(RequestType.CHANGE_DEVICE_ID, {
    inst_id,
    device_no,
    mobile,
    app_type: '@CUSTOMER_APP',
  }, opts);
}

export async function updateFcmToken(mobile_no: string, firebase_device_token: string) {
  const device_no = await getDeviceNo();
  return callApi(RequestType.UPDATE_FCM_TOKEN, {
    inst_id,
    device_no,
    mobile_no,
    firebase_device_token,
  });
}

/**
 * mobile_app_cust_enq — the customer, their cards and every card's wallet balance.
 *
 * Exactly the old app's request (`HomeLandingActivity1.getCustRequest()`): `{inst_id, mobile}` with the
 * Bearer from `mobile_app_cust_login` (httpClient adds it — this type is not in NO_AUTH_TYPES). The old
 * app sends **no `device_no`** here: the line is commented out in its source, so ours sends none either.
 * `opts` must be the same host the login went to (`authBackend.gatewayTarget()`), or the token is a
 * stranger there.
 */
export async function custEnq(mobile: string, opts?: CallOptions): Promise<CustomerProfile> {
  return callApi<any, CustomerProfile>(RequestType.CUST_ENQ, { inst_id, mobile }, opts);
}
