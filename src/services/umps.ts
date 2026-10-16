// services/umps.ts — the Samilgo (UMPS) side of UnionPay tap-to-pay.
//
// **Where these bodies come from.** They are in no document Moe has sent. They were read off the
// client's own Kotlin app (`AppO-Docs/CustCheChen-master`), which calls the same switch:
//
//   umps_token_request                → TokenWorker.kt `buildTokenRequest` / `makeTokenRequestSuspend`
//   decrypt_cms_card_num              → TokenWorker.kt `clearRequestBody` / `getClearCardSuspend`
//   umps_replenish_token_luk          → LukRequestWorker.java `lukRequest` / `makeLukRequest`
//   umps_token_state_update           → TokenWorker.kt `buildTokenStateUpdateRequest`
//   fetch_umps_hce_card_info          → HceVirtualToken.java `buildCardInfoRequest`
//   umps_additional_processing_result → CardDetailActivity.java `sendResultToServer`
//   umps_cardface_downloading         → CardfaceDownloader.java
//
// All of them use the header-less UMPS envelope (`UMPS_TYPES` in `api/endpoints.ts`) and require the
// SEM Bearer token, which `authService.ingestSession()` installs after a switch sign-in — so HCE only
// works while the customer is signed in through Samilgo.
//
// The orchestration that strings these together lives in `services/hce.ts`; this file is only the
// transport, one function per request type.

import { callApi, callApiRaw } from '../api/httpClient';
import { RequestType } from '../api/endpoints';
import { ENV } from '../config/env';
import { getDeviceNo } from '../utils/device';
import type { CardSummary } from '../api/types';

/**
 * The card's HCE token, or null when it has none yet (so it needs provisioning).
 *
 * Handles the switch's two shapes: a `card_token_info` array, or the bare string
 * `"CARD TOKEN NOT FOUND"` it sends instead when there is no token — the reference app carried a
 * custom Gson deserializer for that, and indexing it blindly would throw here.
 * An `HCE` token is preferred; a card may also hold tokens for other use cases.
 */
/** Everything the switch said about a refusal: msgResponse plus the gateway's reject fields. */
function switchWords(ri: any, fallback: string): string {
  if (!ri) return fallback;
  const m = ri?.resp_data?.msgResponse;
  const parts = [
    m?.responseCode || m?.responseMsg ? `${m?.responseMsg || 'Refused'} (${m?.responseCode})` : '',
    ri.resp_code !== undefined ? `resp_code ${ri.resp_code}` : '',
    ri.reject_code && String(ri.reject_code) !== '0' ? `reject_code ${ri.reject_code}` : '',
    ri.reject_module ? `module ${ri.reject_module}` : '',
    ri.reject_long_desc || ri.reject_short_desc || ri.resp_desc || '',
    ri.app_err_desc || '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : fallback;
}

/** The old app's `cardTokenInfo[0].cardToken` — the first token on the card, whatever its use case. */
export function firstCardToken(card: Pick<CardSummary, 'card_token_info'>): string | null {
  const info = card?.card_token_info;
  if (!Array.isArray(info) || !info.length) return null;
  return info[0]?.card_token ? String(info[0].card_token) : null;
}

export function hceCardToken(card: Pick<CardSummary, 'card_token_info'>): string | null {
  const info = card?.card_token_info;
  if (!Array.isArray(info)) return null; // "CARD TOKEN NOT FOUND", undefined, anything else
  const hce = info.find(t => String(t?.use_case_indicator || '').toUpperCase() === 'HCE' && t?.card_token);
  return (hce?.card_token || info.find(t => t?.card_token)?.card_token) ?? null;
}

/** A limited-use key as the switch returns it under `trxInfo.tokenKey[]`. */
export interface UmpsTokenKey {
  atc: string;
  limitedUseKey: string;
  limitedUseKey2: string;
  derivationData: string;
  dekID: string;
  ttl: number;
}

/** `token_action` values the switch accepts on umps_token_state_update. */
export type TokenAction = 'ACTIVE' | 'SUSPEND' | 'DELETE';

/** Reads `resp_info.resp_data` off a raw UMPS answer — these calls do not use `isSuccess`, they
 *  carry their own `msgResponse.responseCode` ("00" = approved) inside resp_data. */
async function umps<T extends Record<string, unknown>>(type: string, data: T): Promise<any> {
  const r = await callApiRaw<T>(type, data);
  return r.respInfo?.resp_data ?? r.data?.resp_info?.resp_data ?? r.data;
}

/** UnionPay's own approval code, nested one level deeper than the SEM `resp_code`. */
function approved(respData: any): boolean {
  return respData?.msgResponse?.responseCode === '00';
}

function refused(respData: any, fallback: string): Error {
  const m = respData?.msgResponse;
  return new Error(m?.responseMsg || m?.responseCode ? `${m?.responseMsg || 'Refused'} (${m?.responseCode})` : fallback);
}

/**
 * Step 1 of provisioning — the clear PAN. The token request needs the real card number, and the app
 * only holds the CMS reference, so the switch decrypts it for us.
 *
 * This is a **normal** SEM call (it carries `req_header_info`), unlike everything else in this file.
 * Reference: `TokenWorker.clearRequestBody` → `SemAPIInterface.getClearCard`.
 */
export async function clearCardNumber(args: {
  custId: string;
  cardRefNum: string;
  mobile: string;
}): Promise<string> {
  const data = await callApi<Record<string, unknown>, any>(RequestType.DECRYPT_CARD_NUM, {
    inst_id: ENV.INST_ID,
    device_no: await getDeviceNo(),
    mobile_num: args.mobile,
    cust_id: args.custId,
    card_ref_num: args.cardRefNum,
  });
  // the reference reads respInfo.respData.getdCardNum(); the field is `d_card_num` on the wire
  const pan = data?.d_card_num || data?.dCardNum || data?.card_num;
  if (!pan) throw new Error('The switch did not return the card number.');
  return String(pan);
}

/**
 * Step 2 of provisioning — ask UMPS to tokenise the card for HCE. `sdkProperties` is the opaque
 * string `HceApiService.getSDKProperties()` produces on this device; it binds the token to this
 * install, so it must come from the SDK and never be cached across devices.
 *
 * Returns the opaque `cardInfo` blob, which goes straight into the SDK's `cardProvision()`.
 * Reference: `TokenWorker.buildTokenRequest` + `makeTokenRequestSuspend`.
 */
export async function tokenRequest(args: {
  cardNumber: string;
  expiryDate: string;
  sdkProperties: string;
}): Promise<string> {
  // 2026-10-09 ("Error (99)" on Moe's phone): keep the WHOLE answer, so the dialog can show the switch's own
  // reject fields next to msgResponse — `umps()` drops everything but resp_data.
  let raw: any;
  try {
    raw = await callApiRaw<Record<string, unknown>>(RequestType.UMPS_TOKEN_REQUEST, {
      device_id: await getDeviceNo(),
      card_num: args.cardNumber,
      use_case_indicator: 'HCE',
      expiry_date: args.expiryDate,
      sdk_properties: args.sdkProperties,
    });
  } catch (e: any) {
    throw new Error(switchWords(e?.respInfo, e?.message || 'The token request failed.'));
  }
  const ri: any = raw?.respInfo || raw?.data?.resp_info;
  const data = ri?.resp_data ?? raw?.data;
  const cardInfo = data?.trxInfo?.hceInfo?.cardInfo;
  if (!cardInfo) throw new Error(switchWords(ri, 'The switch returned no card info to provision.'));
  return String(cardInfo);
}

/**
 * Top up a token's limited-use keys. `token` is the **card token** the switch issued (from the card
 * list / `cardTokenInfo[].cardToken`), not the SDK's local token id; `lukSecret` comes from the SDK
 * (`tokenValidForProcessing().lukSecret`).
 *
 * Reference: `LukRequestWorker.lukRequest` + `makeLukRequest`.
 */
export async function replenishLuk(args: { token: string; lukSecret: string }): Promise<UmpsTokenKey[]> {
  const data = await umps(RequestType.UMPS_REPLENISH_TOKEN_LUK, {
    device_id: await getDeviceNo(),
    token: args.token,
    luk_secret: args.lukSecret,
  });
  if (!approved(data)) throw refused(data, 'The switch refused to issue new keys.');
  const keys = data?.trxInfo?.tokenKey;
  if (!Array.isArray(keys) || keys.length === 0) throw new Error('The switch returned no keys.');
  return keys.map((k: any) => ({
    atc: String(k.atc ?? ''),
    limitedUseKey: String(k.limitedUseKey ?? ''),
    limitedUseKey2: String(k.limitedUseKey2 ?? ''),
    derivationData: String(k.derivationData ?? ''),
    dekID: String(k.dekID ?? ''),
    ttl: Number(k.ttl ?? 0),
  }));
}

/** Suspend / resume / delete a token on the switch. Reference: `TokenWorker.buildTokenStateUpdateRequest`. */
export async function tokenStateUpdate(args: { token: string; action: TokenAction }): Promise<void> {
  const data = await umps(RequestType.UMPS_TOKEN_STATE_UPDATE, {
    inst_id: ENV.INST_ID,
    device_id: await getDeviceNo(),
    token: args.token,
    token_action: args.action,
  });
  // the old app only goes on when msgResponse.responseCode is "00"
  if (!approved(data)) throw refused(data, 'The switch did not confirm the token change.');
}

/** The switch's HCE view of a card (token state, masked token, expiry). Reference: `HceVirtualToken.buildCardInfoRequest`. */
export function hceCardInfo(cardRefNum: string): Promise<any> {
  return umps(RequestType.FETCH_UMPS_HCE_CARD_INFO, {
    inst_id: ENV.INST_ID,
    card_ref_num: cardRefNum,
  });
}

/**
 * Answer a UnionPay "additional processing" push — the step-up UnionPay asks for on some QR
 * payments. Every field except `paymentStatus` comes from the push payload untouched.
 * Reference: `CardDetailActivity.sendResultToServer`.
 */
export function additionalProcessingResult(args: {
  deviceId: string;
  token: string;
  qrCodeType: string;
  qrCodePayload: string;
  txnAmount: string;
  txnCurrency: string;
  merchantName: string;
  paymentStatus: string;
}): Promise<any> {
  return umps(RequestType.UMPS_ADDITIONAL_PROCESSING_RESULT, {
    device_id: args.deviceId,
    token: args.token,
    qr_code_type: args.qrCodeType,
    qr_code_payload: args.qrCodePayload,
    txn_amount: args.txnAmount,
    txn_currency: args.txnCurrency,
    merchant_name: args.merchantName,
    payment_status: args.paymentStatus,
  });
}

/** Card artwork for a token. Reference: `CardfaceDownloader` (response field `cardfaceData`). */
export async function cardface(cardfaceId: string): Promise<string | null> {
  const data = await umps(RequestType.UMPS_CARDFACE_DOWNLOADING, {
    inst_id: ENV.INST_ID,
    cardface_id: cardfaceId,
  });
  return data?.cardfaceData ? String(data.cardfaceData) : null;
}
