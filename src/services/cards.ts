// services/cards.ts — the old Kotlin app's card operations, as-is, on the Samilgo gateway.
//
// User 2026-10-05: *"old app main jao wahan sy card flow daikho … jaisi sy old sy uthao"*. Every request
// here is the old app's body field for field, with the source it was read from:
//
//   decrypt_cms_card_num          ClearCardManager.buildClearCardRequest          → clear PAN
//   mapp_pin_verify               ClearCardManager.buildPinVerifyRequest          → "Approved" gate for View
//   mapp_setpin                   HomeLandingActivity1.setPinRequest              → Activate = set transaction PIN
//   mobile_app_set_default_card   HomeLandingActivity1.setDefaultCardApi          → Confirm on My Cards
//   mapp_card_ministmt            HomeLandingActivity1.getRequiredRequest         → Home's Recent (last 10)
//   umps_cpqrc_generation         AppoCodeFragment.getQrBarCodeRequest            → Pay: customer QR + barcode
//   umps_additional_processing_result  AppoCodeFragment (Accept/Reject after the merchant scanned)
//   mobile_app_cust_enq (receiver)     SendMoneyFragment — the receiver's name, cust_id and cards by mobile
//   mapp_card_cardtocard               EnterMoneyFragment — Send Money (ISO 0100 / 400000, fld56 = receiver PAN)
//
// All of them go to the same host as the login (`authBackend.gatewayTarget()` — production Samilgo) and
// carry the login's Bearer. The PIN block (fld52) is ANSI ISO-0 under the clear DEK, which is the
// `key_info.dek` **decrypted with the DMK** (old PinEncryptionProcess) — `ingestSession` does that.
//
// Honest notes: `mapp_pin_verify`'s ISO fields are the old app's hardcoded values (fld11 "001118",
// fld41 "T0V0S101", fld42 "921059180210006"…) — copied, not invented here. The old app treats an HTTP 2xx
// on `mapp_setpin` / `set_default_card` as success without reading the body; this file does read
// `resp_info` when it is there and refuses on a non-zero code, which is stricter, never looser.

import { ApiError, callApi, callApiRaw, renewSamilgoToken } from '../api/httpClient';
import { RequestType } from '../api/endpoints';
import { ENV } from '../config/env';
import { getDeviceAddr, getDeviceNo } from '../utils/device';
import { keyStore } from '../security/keyStore';
import { pinBlockIso0 } from '../security/crypto';
import { gatewayTarget } from './authBackend';
import { custEnq } from './authService';
import { expiryYYMM } from './superapp';
import type { CardSummary, CustomerProfile } from '../api/types';

const inst_id = ENV.INST_ID;

/** The customer facts every call needs, read off the signed-in profile. */
function who(profile: CustomerProfile) {
  return {
    custId: String(profile.cust_id || ''),
    custName: String(profile.cust_name || '').replace(/\s+/g, ' ').trim(),
    mobile: String(profile.primary_mobile_num || '').replace(/\D/g, ''),
  };
}

function pinBlock(pin: string, pan: string): string {
  const dek = keyStore.dek;
  if (!dek) throw new Error('Your card keys are not available on this phone. Please sign in again.');
  return pinBlockIso0(pin, pan, dek);
}

const digits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
const two = (n: number) => String(n).padStart(2, '0');
const nowHHmmss = () => {
  const d = new Date();
  return `${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
};
const nowMMdd = () => {
  const d = new Date();
  return `${two(d.getMonth() + 1)}${two(d.getDate())}`;
};
/** old Helper.getTraceNumber: a 6-digit number from 100000 */
const trace = () => String(100000 + Math.floor(Math.random() * 900000));
/** old Helper.getString40Digit: `String.format("%-40s", s)` */
const pad40 = (s: string) => s.slice(0, 40).padEnd(40, ' ');

/** The gateway's words for a refusal, in the old app's order of preference. */
function refusal(e: any, fallback: string): Error {
  const ri = e instanceof ApiError ? e.respInfo : e?.respInfo;
  const msg = ri?.app_corrective_action || ri?.app_err_desc || ri?.resp_desc || e?.message;
  return new Error(String(msg || fallback));
}

/* ------------------------------------------------------------------ decrypt_cms_card_num */

/**
 * The clear PAN of any card by its owner's `cust_id` — the sender's or, for Send Money, the receiver's chosen
 * card. `mobile` is the **logged-in** customer's number even for the receiver's card (the old
 * EnterMoneyFragment sends it that way). Reference: ClearCardManager.buildClearCardRequest.
 */
export async function clearPanFor(args: { custId: string; cardRefNum: string; mobile: string }): Promise<string> {
  // body exactly as SEMAlgo's TSD v1.10 "Card-to-Card Transaction Flow" prints it: inst_id, mobile_num, cust_id,
  // card_ref_num — the old app's extra device_no / device_id are not in the spec and are not sent
  const data = await callApi<Record<string, unknown>, any>(
    RequestType.DECRYPT_CARD_NUM,
    { inst_id, mobile_num: args.mobile, cust_id: args.custId, card_ref_num: args.cardRefNum },
    gatewayTarget(),
  );
  const pan = data?.d_card_num || data?.dCardNum || data?.card_num;
  if (!pan) throw new Error('The card number could not be fetched.');
  return String(pan);
}

/** The clear PAN of one of the signed-in customer's own cards. */
export function clearPan(profile: CustomerProfile, card: CardSummary): Promise<string> {
  const { custId, mobile } = who(profile);
  return clearPanFor({ custId, cardRefNum: card.card_ref_num, mobile });
}

/* ------------------------------------------------------------------ mobile_app_cust_enq (another customer) */

/**
 * Who owns a mobile number, with their cards — the old Send Money's receiver lookup (`{inst_id, mobile}` with
 * the sender's Bearer). Throws with the switch's words when the number has no customer.
 */
export function lookupCustomer(mobile: string): Promise<CustomerProfile> {
  return custEnq(mobile.replace(/\D/g, ''), gatewayTarget());
}

/* ------------------------------------------------------------------ mapp_pin_verify */

/**
 * Checks the 4-digit transaction PIN against the card before its details are shown.
 * Resolves on the switch's `resp_desc == "Approved"`, otherwise throws with its own words.
 * Reference: ClearCardManager.buildPinVerifyRequest / verifyPin.
 */
export async function verifyCardPin(pan: string, pin: string): Promise<void> {
  const iso_req_data = {
    mti: '0100',
    fld2: pan,
    fld3: '000000',
    fld11: '001118',
    fld12: '163756',
    fld13: '0817',
    fld14: '3009',
    fld18: '0601',
    fld19: '590',
    fld22: '510',
    fld41: 'T0V0S101',
    fld42: '921059180210006',
    fld49: '840',
    fld52: pinBlock(pin, pan),
  };
  let r;
  try {
    r = await callApiRaw<Record<string, unknown>, any>(RequestType.PIN_VERIFY, { iso_req_data }, gatewayTarget());
  } catch (e) {
    throw refusal(e, 'PIN verification failed');
  }
  const ri: any = r.respInfo || r.data?.resp_info;
  if (!/^approved$/i.test(String(ri?.resp_desc || '').trim())) {
    throw new Error(String(ri?.app_corrective_action || ri?.app_err_desc || ri?.resp_desc || 'Invalid PIN'));
  }
}

/* ------------------------------------------------------------------ mapp_setpin */

/**
 * "Activate" = set the card's transaction PIN (ISO 0100 / 940001). Reference: HomeLandingActivity1.setPinRequest.
 * Success message in the old app: " PIN created successfully. You can now use it for transactions."
 */
export async function setCardPin(profile: CustomerProfile, card: CardSummary, pan: string, pin: string): Promise<void> {
  const { custName, mobile } = who(profile);
  const ccy = String(card.wallet_info?.wallet_currency || '840');
  const iso_req_data = {
    fld11: trace(),
    fld12: nowHHmmss(),
    fld13: nowMMdd(),
    fld14: expiryYYMM(card.exp_date),
    fld18: '0601',
    fld19: '356',
    fld2: pan,
    fld22: '510',
    fld3: '940001',
    fld37: digits(12),
    fld41: digits(8),
    fld43: pad40(custName),
    fld44: mobile,
    fld49: ccy,
    fld51: ccy,
    fld52: pinBlock(pin, pan),
    mti: '0100',
  };
  try {
    const r = await callApiRaw<Record<string, unknown>, any>(RequestType.SET_PIN, { iso_req_data }, gatewayTarget());
    const ri: any = r.respInfo || r.data?.resp_info;
    if (ri && String(ri.resp_code) !== '0' && String(ri.resp_code) !== '00') throw new ApiError(ri, undefined, r.status);
  } catch (e) {
    throw refusal(e, 'Transaction PIN setup failed');
  }
}

/* ------------------------------------------------------------------ mapp_forgotpin */

/**
 * Forgot Card PIN — a new 4-digit transaction PIN for the card. Reference: zaku ForgotCardPinFragment
 * .getRequiredTypeKeyRequest: the setpin body with fld3 `940002`, plus fld42 = cust_id, fld49/51 = "840"
 * (`Helper.getCurrencyCode()`). Success only when `resp_data.card_info.card_seq_num == "001"`, as the old app checks.
 */
export async function forgotCardPin(profile: CustomerProfile, card: CardSummary, pan: string, pin: string): Promise<void> {
  const { custId, custName, mobile } = who(profile);
  const iso_req_data = {
    fld11: trace(),
    fld12: nowHHmmss(),
    fld13: nowMMdd(),
    fld14: expiryYYMM(card.exp_date),
    fld18: '0601',
    fld19: '356',
    fld2: pan,
    fld22: '510',
    fld3: '940002',
    fld37: digits(12),
    fld41: digits(8),
    fld42: custId,
    fld43: pad40(custName),
    fld44: mobile,
    fld49: '840',
    fld51: '840',
    fld52: pinBlock(pin, pan),
    mti: '0100',
  };
  let ri: any;
  try {
    const r = await callApiRaw<Record<string, unknown>, any>(RequestType.FORGOT_PIN, { iso_req_data }, gatewayTarget());
    ri = r.respInfo || r.data?.resp_info;
  } catch (e) {
    throw refusal(e, 'The card PIN could not be reset');
  }
  const seq = String(ri?.resp_data?.card_info?.card_seq_num || '');
  if (seq !== '001') throw refusal(new ApiError(ri, undefined, 200), 'The card PIN could not be reset');
}

/* ------------------------------------------------------------------ mapp_card_preauth_txn_reports */

/** One pre-auth transaction (old PreAuthReportResponse.RespData — the fields its adapter and receipt read). */
export interface PreAuthTxn {
  local_date?: string;
  local_time?: string;
  to_cust_name?: string;
  cust_name?: string;
  txn_amount?: string;
  txn_name?: string;
  txn_type?: string;
  rrn?: string;
  stan?: string;
  card_num?: string;
  term_id?: string;
  acceptor_id?: string;
  acq_curr_code?: string;
  auth_code?: string;
  [k: string]: unknown;
}

/** The card's pre-authorisations. Reference: zaku PreAuthFragment (`{inst_id, card_ref_num}`, digest-only envelope). */
export async function preAuthReport(card: CardSummary): Promise<PreAuthTxn[]> {
  try {
    const r = await callApiRaw<Record<string, unknown>, any>(
      RequestType.PREAUTH_TXN_REPORT,
      { inst_id, card_ref_num: card.card_ref_num },
      gatewayTarget(),
    );
    const ri: any = r.respInfo || r.data?.resp_info;
    const d = ri?.resp_data;
    return Array.isArray(d) ? (d as PreAuthTxn[]) : d && typeof d === 'object' ? [d as PreAuthTxn] : [];
  } catch (e: any) {
    // "no records" comes back as a refusal on this switch; an empty list is the honest answer to that
    const ri = e instanceof ApiError ? e.respInfo : e?.respInfo;
    if (/no record|not found|no data/i.test(String(ri?.app_err_desc || ri?.resp_desc || ''))) return [];
    throw refusal(e, 'Pre-auth transactions could not be loaded');
  }
}

/* ------------------------------------------------------------------ mobile_app_set_default_card */

/** Make a card the server's default. Reference: HomeLandingActivity1.setDefaultCardApi (`card_status: "1"`). */
export async function setDefaultCard(profile: CustomerProfile, card: CardSummary): Promise<void> {
  const { custId } = who(profile);
  try {
    const r = await callApiRaw<Record<string, unknown>, any>(
      RequestType.SET_DEFAULT_CARD,
      { inst_id, cust_id: custId, card_ref_num: card.card_ref_num, card_status: '1' },
      gatewayTarget(),
    );
    const ri: any = r.respInfo || r.data?.resp_info;
    if (ri && String(ri.resp_code) !== '0' && String(ri.resp_code) !== '00') throw new ApiError(ri, undefined, r.status);
  } catch (e) {
    throw refusal(e, 'The default card could not be updated');
  }
}

/* ------------------------------------------------------------------ mapp_card_ministmt */

/** One row of the last-10 statement, the fields the old MiniStatementAdapter shows (plus a few it carries). */
export interface MiniTxn {
  txn_type?: string;
  txn_name?: string;
  txn_amount?: string;
  txn_status?: string;
  txn_category?: string;
  tran_date?: string;
  tran_time?: string;
  local_date?: string;
  local_time?: string;
  to_cust_name?: string;
  rrn?: string;
  resp_code?: string;
  resp_desc?: string;
  card_num?: string;
  card_ref_num?: string;
  term_loc?: string;
  acq_curr_code?: string;
  pcode?: string;
  [k: string]: unknown;
}

/** The card's last transactions — Home's "Recent". Reference: HomeLandingActivity1.getRequiredRequest. */
export async function miniStatement(profile: CustomerProfile, card: CardSummary): Promise<MiniTxn[]> {
  const { mobile } = who(profile);
  const data = await callApi<Record<string, unknown>, any>(
    RequestType.MINI_STMT,
    { inst_id, device_no: await getDeviceNo(), card_ref_num: card.card_ref_num, mobile },
    gatewayTarget(),
  );
  const list = Array.isArray(data) ? data : Array.isArray(data?.txn_activity_list) ? data.txn_activity_list : [];
  return list as MiniTxn[];
}

/* ------------------------------------------------------------------ umps_cpqrc_generation */

export interface CustomerQr {
  /** `trxInfo.emvCpqrcPayload[0]` — what the QR image encodes */
  qr: string;
  /** `trxInfo.barcodeCpqrcPayload[0]` — CODE-128 under it */
  barcode: string;
}

/**
 * The customer-presented UnionPay QR (CPQRC) for one card — the "Appo Code" the merchant scans.
 * Reference: AppoCodeFragment.getQrBarCodeRequest; the odd constants (gps, usr_enrol_date,
 * device_score) are the old app's own literals.
 */
export async function generateCustomerQr(profile: CustomerProfile, pan: string): Promise<CustomerQr> {
  const { custId, mobile } = who(profile);
  const send = async () => callApiRaw<Record<string, unknown>, any>(
    RequestType.CPQRC_GENERATION,
    {
      device_id: await getDeviceNo(),
      card_num: pan,
      cpqrc_no: '1',
      gps: '+37.12/-121.23',
      sim_card: mobile,
      app_user_id: custId,
      usr_enrol_date: '161230',
      capture_method: 'MANUAL',
      ip_address: await getDeviceAddr(),
      reserved_mobile_no: mobile,
      device_type: 'MOBILE',
      device_score: '5',
    },
    gatewayTarget(),
  );
  let r;
  try {
    r = await send();
  } catch (e: any) {
    // The UMPS engine answers a call it cannot handle — an expired 15-min Samilgo token included — with a bare
    // 500 `…"Internal Panic Recovered"` (prod 2026-10-10) instead of a token error, so httpClient's own renew never
    // fires. Renew once and ask again; generating a fresh code twice is harmless.
    // Proved on prod 2026-10-15: a valid token gets a real UmpsEng answer, an expired/invalid one gets this panic.
    if (!/internal panic|empty response/i.test(String(e?.message || ''))) throw e;
    const expired = new Error('Your session has expired. Please sign in again to show your payment code.');
    if (!(await renewSamilgoToken(gatewayTarget()).catch(() => false))) throw expired;
    try {
      r = await send();
    } catch (e2: any) {
      throw /internal panic|empty response/i.test(String(e2?.message || '')) ? expired : e2;
    }
  }
  const rd: any = r.respInfo?.resp_data ?? r.data?.resp_info?.resp_data;
  const m = rd?.msgResponse;
  if (m?.responseCode !== '00') {
    throw new Error(String(m?.responseMsg || (r.respInfo as any)?.app_err_desc || (r.respInfo as any)?.resp_desc || 'The payment code could not be generated.'));
  }
  const qr = rd?.trxInfo?.emvCpqrcPayload?.[0];
  const barcode = rd?.trxInfo?.barcodeCpqrcPayload?.[0];
  if (!qr) throw new Error('The switch returned no payment code.');
  return { qr: String(qr), barcode: String(barcode || '') };
}

/* ------------------------------------------------------------------ umps_additional_processing_result */

/** What the switch pushes over the WebSocket once the merchant has scanned the QR. */
export interface AdditionalProcessingPush {
  request_type: string; // "push_additional_processing_data"
  device_id: string;
  token: string;
  qr_code_type: string;
  qr_code_payload: string;
  txn_amount: string;
  txn_currency: string;
  merchant_name: string;
}

export interface PaymentOutcome {
  approved: boolean;
  responseCode?: string;
  responseMsg?: string;
  /** `msgInfo.timeStamp` — the old receipt prints it as the transaction number and splits date/time from it */
  timeStamp?: string;
  /** `msgInfo.msgID` */
  msgId?: string;
  /** `trxInfo` (txnType, qrcVoucherNo, retrievalReferenceNumber, settlementKey.systemTraceAuditNumber, …) */
  trxInfo?: Record<string, any>;
}

/**
 * The customer's answer to the merchant's scan: Accept → `CONTINUING`, Reject → `REJECTED`. The response's
 * `msgResponse.responseCode == "00"` is the only "paid" signal there is. Reference: AppoCodeFragment (Accept/Reject).
 */
export async function answerPayment(push: AdditionalProcessingPush, accept: boolean): Promise<PaymentOutcome> {
  const r = await callApiRaw<Record<string, unknown>, any>(
    RequestType.UMPS_ADDITIONAL_PROCESSING_RESULT,
    {
      device_id: push.device_id,
      token: push.token,
      qr_code_type: push.qr_code_type,
      qr_code_payload: push.qr_code_payload,
      txn_amount: push.txn_amount,
      txn_currency: push.txn_currency,
      merchant_name: push.merchant_name,
      payment_status: accept ? 'CONTINUING' : 'REJECTED',
    },
    gatewayTarget(),
  );
  const rd: any = r.respInfo?.resp_data ?? r.data?.resp_info?.resp_data;
  const m = rd?.msgResponse;
  return {
    approved: m?.responseCode === '00',
    responseCode: m?.responseCode,
    responseMsg: m?.responseMsg || (r.respInfo as any)?.app_err_desc || (r.respInfo as any)?.resp_desc,
    timeStamp: rd?.msgInfo?.timeStamp,
    msgId: rd?.msgInfo?.msgID,
    trxInfo: rd?.trxInfo,
  };
}

/* ------------------------------------------------------------------ mapp_card_cardtocard */

export interface CardToCardTxn {
  txn_amount?: string;
  local_time?: string;
  local_date?: string;
  tran_date?: string;
  tran_time?: string;
  req_id?: string;
  txn_type?: string;
  rrn?: string;
  stan?: string;
  auth_code?: string;
}

export interface CardToCardResult {
  ok: boolean;
  /** the switch's words on a refusal (app_err_desc → app_corrective_action → resp_desc) */
  message?: string;
  txn?: CardToCardTxn;
  /** `card_info.m_card_num` — the masked sender card the old receipt prints and barcodes */
  cardNum?: string;
  /** `acct_info.avail_bal` — the sender's balance after the transfer (SEMAlgo TSD v1.10 response) */
  newBalance?: string;
  /** `cust_info.to_cust_name` — the receiver as the switch knows them */
  toName?: string;
}

function readC2C(body: any): { txn?: CardToCardTxn; cardNum?: string; newBalance?: string; toName?: string } {
  const rd = body?.resp_info?.resp_data ?? body?.resp_data ?? body;
  return {
    txn: rd?.txn_info,
    cardNum: rd?.card_info?.m_card_num,
    newBalance: rd?.acct_info?.avail_bal,
    toName: rd?.cust_info?.to_cust_name,
  };
}

/**
 * Send Money, card to card — the old EnterMoneyFragment's `mapp_card_cardtocard` (ISO 0100 / 400000): the
 * sender's clear PAN in fld2, the receiver's in fld56, the amount as 12-digit cents in fld4 and the sender's
 * card transaction PIN as an ISO-0 block in fld52 (no separate verify call — the switch checks it).
 * The old app treats any HTTP 2xx as success; a `resp_code` other than 0 on a 2xx is refused here as well.
 */
export async function cardToCard(args: {
  profile: CustomerProfile;
  fromCard: CardSummary;
  fromPan: string;
  toPan: string;
  amountCents: number;
  pin: string;
}): Promise<CardToCardResult> {
  const { custId, custName, mobile } = who(args.profile);
  const iso_req_data = {
    mti: '0100',
    fld2: args.fromPan,
    fld3: '400000',
    fld4: String(Math.round(args.amountCents)).padStart(12, '0'),
    fld11: trace(),
    fld12: nowHHmmss(),
    fld13: nowMMdd(),
    fld14: expiryYYMM(args.fromCard.exp_date),
    fld18: '1001',
    fld19: '840',
    fld22: '510',
    fld37: digits(12),
    fld41: '00000000',
    fld42: custId,
    fld43: pad40(custName),
    fld44: mobile,
    fld49: '840',
    fld51: '840',
    fld52: pinBlock(args.pin, args.fromPan),
    fld56: args.toPan,
  };
  try {
    const r = await callApiRaw<Record<string, unknown>, any>(RequestType.CARD_TO_CARD, { iso_req_data }, gatewayTarget());
    const ri: any = r.respInfo || r.data?.resp_info;
    const parsed = readC2C(r.data);
    if (ri && String(ri.resp_code) !== '0' && String(ri.resp_code) !== '00') {
      return { ok: false, message: String(ri.app_err_desc || ri.app_corrective_action || ri.resp_desc || 'Unknown error'), ...parsed };
    }
    return { ok: true, ...parsed };
  } catch (e: any) {
    const ri = e instanceof ApiError ? e.respInfo : e?.respInfo;
    const parsed = readC2C({ resp_info: ri });
    const message = ri
      ? String((ri as any).app_err_desc || (ri as any).app_corrective_action || ri.resp_desc || 'Unknown error')
      : e?.message || 'Transaction failed. Please try again.';
    return { ok: false, message, ...parsed };
  }
}
