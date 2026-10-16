// services/merchantPay.ts — the old Kotlin app's "Scan merchant QR & pay" (PurchaseActivity), as-is, on the
// Samilgo gateway. User 2026-10-06: *"Scan merchant QR & pay … yeh wala point karo"*.
//
// Read in full from `ui/activity/PurchaseActivity` → `ScanQrFragment` → `PurchaseFragment` / `QRUrlFragment`
// (+ `TipsFragmentBottom`, `CommonPinDialogFragment`, `layout_payment`). Every body below is the old app's,
// field for field, with the method it came from:
//
//   analyze_qrc_data              ScanQrFragment.checkType            → qr_code_info {channel_name, qrc_mode, qrc_type} + fields
//   umps_qrc_info_inquiry         ScanQrFragment.makeQrInfoInquiryRequest (URL · NONUPI_STANDARD) → trxInfo
//   umps_mpqrc_payment_emv        PurchaseFragment.makePaymentEMVJSON  (UPI · EMV, static or dynamic)
//   umps_mpqrc_payment_url        PurchaseFragment.makePaymentNonUpi   (URL · NONUPI_STANDARD)
//   mapp_card_purchase            PurchaseFragment.makePaymentJSON     (AP · EMV · STATIC = AppO's own merchant QR)
//   mobile_app_gen_cust_auth_code QRUrlFragment.generateUserAuthCodeFromApi (UnionPay H5 "redirectUrl")
//   umps_order_verify             QRUrlFragment.makeOrderRequest       (UnionPay H5 "pay?")
//   umps_mpqrc_payment_url        QRUrlFragment.makePaymentRequest     (URL · UPI_STANDARD, after order_verify)
//
// All of them go to the login's host (`gatewayTarget()` — production Samilgo) with the login's Bearer, in the
// usual header-carrying sem_mapp envelope (the old app builds them with `Helper.getRequestHeaderGSon`), except
// `mobile_app_gen_cust_auth_code`, which the old app posts header-less with no checksum (SUPERAPP_TYPES shape).
// The PIN block is ISO-0 under the clear DEK, exactly like Send Money. The odd constants (gps "+37.12/-121.23",
// usr_enrol_date "161230", device_score "5", ip "192.168.1.1" on the URL payment) are the old app's literals.
//
// "Paid" is ONLY `msgResponse.responseCode == "00"` on the UMPS payments; `mapp_card_purchase` is paid on an
// HTTP 2xx with a zero `resp_code` (the old app took any 2xx — this is stricter, never looser).

import { ApiError, callApiRaw } from '../api/httpClient';
import { RequestType } from '../api/endpoints';
import { ENV } from '../config/env';
import { getDeviceAddr, getDeviceNo } from '../utils/device';
import { keyStore } from '../security/keyStore';
import { pinBlockIso0 } from '../security/crypto';
import { gatewayTarget } from './authBackend';
import { expiryYYMM } from './superapp';
import type { CardSummary, CustomerProfile } from '../api/types';

const inst_id = ENV.INST_ID;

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
const trace = () => String(100000 + Math.floor(Math.random() * 900000));
const pad40 = (s: string) => s.slice(0, 40).padEnd(40, ' ');

function who(profile: CustomerProfile) {
  const mobile = String(profile.primary_mobile_num || '').replace(/\D/g, '');
  const cc = String(profile.phn_no_cc || '').trim();
  return {
    custId: String(profile.cust_id || ''),
    custName: String(profile.cust_name || '').replace(/\s+/g, ' ').trim(),
    mobile,
    /** old `Prefs COUNTRY_CODE + MOBILE_NUMBER` — reserved_mobile_no / sim_card */
    mobileWithCc: `${cc}${mobile}`,
  };
}

/** The ISO-0 PIN block for a card's 4-digit transaction PIN (old PinEncryptionProcess.processPinBlock). */
export function paymentPinBlock(pin: string, pan: string): string {
  const dek = keyStore.dek;
  if (!dek) throw new Error('Your card keys are not available on this phone. Please sign in again.');
  return pinBlockIso0(pin, pan, dek);
}

/** The switch's words for a refusal, in the old app's order (app_corrective_action → app_err_desc → resp_desc). */
function words(ri: any, fallback: string): string {
  return String(ri?.app_corrective_action || ri?.app_err_desc || ri?.resp_desc || ri?.reject_short_desc || fallback);
}

function refusal(e: any, fallback: string): Error {
  const ri = e instanceof ApiError ? e.respInfo : e?.respInfo;
  return new Error(ri ? words(ri, fallback) : e?.message || fallback);
}

const respData = (r: { respInfo?: any; data?: any }): any => r.respInfo?.resp_data ?? r.data?.resp_info?.resp_data;

/* ------------------------------------------------------------------ analyze_qrc_data */

/** `resp_data.fields` — the EMV tags the switch read off a merchant QR (QrAnalyzerResponse.Fields). */
export interface QrFields {
  payload_format_indicator?: string;
  point_of_initiation_method?: string;
  merchant_account_information?: string;
  merchant_category_code?: string;
  transaction_currency?: string;
  transaction_amount?: string;
  country_code?: string;
  merchant_name?: string;
  merchant_city?: string;
  acq_iin?: string;
  iss_iin?: string;
  merchant_id?: string;
  additional_data_field?: string;
  crc?: string;
  [k: string]: unknown;
}

/** Which of the old app's four paths a scanned code takes (ScanQrFragment.checkType). */
export type MerchantQrKind = 'emv' | 'ap' | 'nonupi' | 'upiUrl';

export interface AnalyzedQr {
  kind: MerchantQrKind;
  /** the old `ISSTATIC` flag — UPI EMV static/dynamic */
  isStatic: boolean;
  fields: QrFields | null;
  /** `umps_qrc_info_inquiry`'s `trxInfo`, NONUPI_STANDARD only */
  trxInfo?: Record<string, any>;
}

/**
 * Sends the scanned text to `analyze_qrc_data {qrc_data, mobile_num}` and sorts it into the old app's paths:
 * UPI·EMV (dynamic/static) → EMV payment, URL·NONUPI_STANDARD → info inquiry then URL payment,
 * URL·UPI_STANDARD → the UnionPay H5 page, AP·EMV·STATIC → AppO's own `mapp_card_purchase`.
 * The old app sends just the scheme + host of an `https://` code to the analyzer (getDomainName) and
 * the full text everywhere else — kept.
 */
export async function analyzeMerchantQr(profile: CustomerProfile, scanText: string): Promise<AnalyzedQr> {
  const { mobile } = who(profile);
  let qrcData = scanText;
  if (scanText.startsWith('https://')) {
    const m = /^(https:\/\/[^/?#]+)/i.exec(scanText);
    qrcData = m ? m[1] : 'Invalid URL';
  }
  let r;
  try {
    r = await callApiRaw<Record<string, unknown>, any>(RequestType.ANALYZE_QRC, { qrc_data: qrcData, mobile_num: mobile }, gatewayTarget());
  } catch (e) {
    throw refusal(e, 'This QR code could not be read.');
  }
  const rd = respData(r);
  const info = rd?.qr_code_info || {};
  const channel = String(info.channel_name || '').toUpperCase();
  const mode = String(info.qrc_mode || '').toUpperCase();
  const type = String(info.qrc_type || '').toUpperCase();
  const fields: QrFields | null = rd?.fields || null;

  if (channel === 'UPI' && mode === 'EMV' && (type === 'DYNAMIC' || type === 'STATIC')) {
    return { kind: 'emv', isStatic: type === 'STATIC', fields };
  }
  if (mode === 'URL' && type === 'NONUPI_STANDARD') {
    const trxInfo = await qrInfoInquiry(profile, scanText);
    return { kind: 'nonupi', isStatic: true, fields, trxInfo };
  }
  if (mode === 'URL' && type === 'UPI_STANDARD') {
    return { kind: 'upiUrl', isStatic: true, fields };
  }
  if (channel === 'AP' && mode === 'EMV' && type === 'STATIC') {
    return { kind: 'ap', isStatic: true, fields };
  }
  // the old app only logged "Unknown QR Code Type" and stayed on the camera
  throw new Error('This QR code is not a supported merchant code.');
}

/* ------------------------------------------------------------------ umps_qrc_info_inquiry */

/** `{device_id, mpqrc_payload, mobile_num}` → `trxInfo` when `msgResponse.responseCode == "00"`. */
export async function qrInfoInquiry(profile: CustomerProfile, scanText: string): Promise<Record<string, any>> {
  const { mobile } = who(profile);
  let r;
  try {
    r = await callApiRaw<Record<string, unknown>, any>(
      RequestType.UMPS_QRC_INFO_INQUIRY,
      { device_id: await getDeviceNo(), mpqrc_payload: scanText, mobile_num: mobile },
      gatewayTarget(),
    );
  } catch (e) {
    throw refusal(e, 'The merchant details could not be fetched.');
  }
  const rd = respData(r);
  const m = rd?.msgResponse;
  if (m?.responseCode !== '00') throw new Error(String(m?.responseMsg || words(r.respInfo, 'The merchant details could not be fetched.')));
  return rd?.trxInfo || {};
}

/* ------------------------------------------------------------------ what the merchant screen shows */

export interface MerchantInfo {
  name: string;
  city: string;
  mid: string;
  tid: string;
  mcc: string;
  acqIin: string;
  /** ISO-4217 numeric of the QR (or the inquiry's trxCurrency), '' when absent */
  currency: string;
  /** the amount fixed by the QR, '' when the customer types it */
  amount: string;
}

/** old `extractTerminalId`: tag 07 inside the additional data field, 8 digits */
export function terminalIdOf(additional?: string): string {
  const m = /07\d{2}(\d{8})/.exec(String(additional || ''));
  return m ? m[1] : 'NA';
}

/** PurchaseFragment.extractInformation — "NA" for every missing value, exactly like the old screen. */
export function merchantInfo(qr: AnalyzedQr): MerchantInfo {
  const f = qr.fields || {};
  let name = f.merchant_name as string | undefined;
  let currency = f.transaction_currency as string | undefined;
  let mcc = f.merchant_category_code as string | undefined;
  if (qr.kind === 'nonupi' && qr.trxInfo) {
    const t = qr.trxInfo;
    if (t.merchantName && String(t.merchantName).trim()) name = String(t.merchantName).trim();
    if (t.trxCurrency && String(t.trxCurrency).trim()) currency = String(t.trxCurrency).trim();
    if (t.mcc && String(t.mcc).trim()) mcc = String(t.mcc).trim();
  }
  const na = (v?: unknown) => (v == null || String(v).trim() === '' ? 'NA' : String(v).trim());
  return {
    name: na(name),
    city: na(f.merchant_city),
    mid: na(f.merchant_id),
    tid: terminalIdOf(f.additional_data_field as string | undefined),
    mcc: na(mcc),
    acqIin: na(f.acq_iin),
    currency: String(currency || '').trim(),
    amount: String(f.transaction_amount || '').trim(),
  };
}

/* ------------------------------------------------------------------ the payments */

/** The old layout_payment receipt's data, whichever request produced it. */
export interface MerchantPayResult {
  ok: boolean;
  message?: string;
  /** `msgInfo` (UMPS: msgID, timeStamp yyyyMMddHHmmss) */
  msgInfo?: { msgID?: string; timeStamp?: string; [k: string]: unknown };
  /** `txn_info` (mapp_card_purchase: req_id, local_date ddMMyyyy, local_time HHmmss) */
  txnInfo?: { req_id?: string; local_date?: string; local_time?: string; [k: string]: unknown };
  /** `trxInfo` (UMPS: txnType, qrcVoucherNo, retrievalReferenceNumber, settlementKey.systemTraceAuditNumber,
   *  trxCurrency, cdhldrBillAmt, cdhldrBillCurrency, merchantName, merchantID, trxAmt) */
  trxInfo?: Record<string, any>;
}

function umpsOutcome(r: { respInfo?: any; data?: any }): MerchantPayResult {
  const rd = respData(r);
  const m = rd?.msgResponse;
  const ok = m?.responseCode === '00';
  return {
    ok,
    message: ok ? undefined : String(m?.responseMsg || words(r.respInfo, 'Payment failed')),
    msgInfo: rd?.msgInfo,
    trxInfo: rd?.trxInfo,
  };
}

function failed(e: any, fallback: string): MerchantPayResult {
  const ri = e instanceof ApiError ? e.respInfo : e?.respInfo;
  const rd: any = (ri as any)?.resp_data;
  return {
    ok: false,
    message: ri ? words(ri, fallback) : e?.message || fallback,
    txnInfo: rd?.txn_info,
    msgInfo: rd?.msgInfo,
    trxInfo: rd?.trxInfo,
  };
}

/** The fields every UMPS merchant payment carries (old app literals included). */
async function umpsCommon(profile: CustomerProfile) {
  const { custId, mobileWithCc } = who(profile);
  return {
    app_user_id: custId,
    usr_enrol_date: '161230',
    capture_method: 'MANUAL',
    reserved_mobile_no: mobileWithCc,
    device_type: 'MOBILE',
    device_score: '5',
    gps: '+37.12/-121.23',
    sim_card: mobileWithCc,
  };
}

/** `umps_mpqrc_payment_emv` — UnionPay EMV merchant QR (PurchaseFragment.makePaymentEMVJSON). */
export async function payEmv(args: { profile: CustomerProfile; pan: string; scanText: string; amount: string; pin: string }): Promise<MerchantPayResult> {
  const pin_block = paymentPinBlock(args.pin, args.pan);
  const common = await umpsCommon(args.profile);
  try {
    const r = await callApiRaw<Record<string, unknown>, any>(
      RequestType.UMPS_MPQRC_PAYMENT_EMV,
      {
        device_id: await getDeviceNo(),
        card_num: args.pan,
        trx_amt: args.amount,
        mpqrc_payload: args.scanText,
        app_user_id: common.app_user_id,
        usr_enrol_date: common.usr_enrol_date,
        capture_method: common.capture_method,
        ip_address: await getDeviceAddr(),
        reserved_mobile_no: common.reserved_mobile_no,
        device_type: common.device_type,
        device_score: common.device_score,
        gps: common.gps,
        sim_card: common.sim_card,
        fld52: pin_block,
        pin_block,
      },
      gatewayTarget(),
    );
    return umpsOutcome(r);
  } catch (e) {
    return failed(e, 'Payment failed');
  }
}

/** `umps_mpqrc_payment_url` for a NONUPI_STANDARD code, with the inquiry's trxInfo (PurchaseFragment.makePaymentNonUpi). */
export async function payNonUpi(args: {
  profile: CustomerProfile;
  pan: string;
  scanText: string;
  amount: string;
  merchant: MerchantInfo;
  trxInfo: Record<string, any>;
  pin: string;
}): Promise<MerchantPayResult> {
  const pin_block = paymentPinBlock(args.pin, args.pan);
  const common = await umpsCommon(args.profile);
  const t = args.trxInfo;
  try {
    const r = await callApiRaw<Record<string, unknown>, any>(
      RequestType.UMPS_MPQRC_PAYMENT_URL,
      {
        device_id: await getDeviceNo(),
        card_num: args.pan,
        txn_id: String(t.txnID ?? ''),
        trx_amt: args.amount,
        trx_currency: String(t.trxCurrency ?? ''),
        mcc: args.merchant.mcc,
        merchant_name: args.merchant.name,
        qrc_use_case: String(t.qrcUseCase ?? ''),
        terminal_id: args.merchant.tid,
        acquirer_iin: args.merchant.acqIin,
        merchant_id: args.merchant.mid,
        mpqrc_payload: args.scanText,
        app_user_id: common.app_user_id,
        usr_enrol_date: common.usr_enrol_date,
        capture_method: common.capture_method,
        ip_address: await getDeviceAddr(),
        reserved_mobile_no: common.reserved_mobile_no,
        device_type: common.device_type,
        device_score: common.device_score,
        gps: common.gps,
        sim_card: common.sim_card,
        fld52: pin_block,
        pin_block,
      },
      gatewayTarget(),
    );
    return umpsOutcome(r);
  } catch (e) {
    return failed(e, 'Payment failed');
  }
}

/** `mapp_card_purchase` — AppO's own static merchant QR (PurchaseFragment.makePaymentJSON, ISO 0100 / 000000). */
export async function payAppoMerchant(args: {
  profile: CustomerProfile;
  card: CardSummary;
  pan: string;
  amount: string;
  merchant: MerchantInfo;
  pin: string;
}): Promise<MerchantPayResult> {
  const { custName, mobile } = who(args.profile);
  const iso_req_data = {
    fld11: trace(),
    fld12: nowHHmmss(),
    fld13: nowMMdd(),
    fld14: expiryYYMM(args.card.exp_date),
    fld18: args.merchant.mcc,
    fld19: '840',
    fld2: args.pan,
    fld22: '510',
    fld3: '000000',
    fld37: digits(12),
    fld41: args.merchant.tid,
    fld42: args.merchant.mid,
    fld43: pad40(custName),
    fld44: mobile,
    fld49: '840',
    fld51: '840',
    fld52: paymentPinBlock(args.pin, args.pan),
    mti: '0100',
    fld4: String(Math.round(Number(args.amount) * 100)).padStart(12, '0'),
  };
  try {
    const r = await callApiRaw<Record<string, unknown>, any>(RequestType.CARD_PURCHASE, { iso_req_data }, gatewayTarget());
    const ri: any = r.respInfo || r.data?.resp_info;
    const rd = respData(r);
    if (ri && String(ri.resp_code) !== '0' && String(ri.resp_code) !== '00') {
      return { ok: false, message: words(ri, 'Payment failed'), txnInfo: rd?.txn_info };
    }
    return { ok: true, txnInfo: rd?.txn_info };
  } catch (e) {
    return failed(e, 'Payment failed');
  }
}

/* ------------------------------------------------------------------ UnionPay H5 (URL · UPI_STANDARD) */

/** The old WebView's user agent, so UnionPay's H5 pages treat the app as wallet 39990296. */
export const UNIONPAY_WALLET_ID = '39990296';
export const UNIONPAY_USER_AGENT = `UnionPay/1.0 ${UNIONPAY_WALLET_ID}`;

/** `mobile_app_gen_cust_auth_code {inst_id, cust_id}` → `resp_data.auth_code` (the H5 "redirectUrl" step). */
export async function custAuthCode(profile: CustomerProfile): Promise<string> {
  const { custId } = who(profile);
  let r;
  try {
    r = await callApiRaw<Record<string, unknown>, any>(RequestType.GEN_CUST_AUTH_CODE, { inst_id, cust_id: custId }, gatewayTarget());
  } catch (e) {
    throw refusal(e, 'UnionPay sign-in could not be completed.');
  }
  const code = respData(r)?.auth_code;
  if (!code) throw new Error(words(r.respInfo, 'UnionPay sign-in could not be completed.'));
  return String(code);
}

/** `umps_order_verify` — what the H5 "pay?" page is asking for; `pay_order_info` is everything after "pay?". */
export async function verifyOrder(args: { profile: CustomerProfile; pan: string; payUrl: string }): Promise<Record<string, any>> {
  const { custId } = who(args.profile);
  const i = args.payUrl.indexOf('pay?');
  const pay_order_info = i >= 0 ? args.payUrl.slice(i + 4) : '';
  let r;
  try {
    r = await callApiRaw<Record<string, unknown>, any>(
      RequestType.UMPS_ORDER_VERIFY,
      { inst_id, device_id: await getDeviceNo(), card_num: args.pan, pay_order_info, app_user_id: custId, product_type: '01' },
      gatewayTarget(),
    );
  } catch (e) {
    throw refusal(e, 'The order could not be verified.');
  }
  const trx = respData(r)?.trxInfo;
  if (!trx) throw new Error(words(r.respInfo, 'The order could not be verified.'));
  return trx;
}

/** `umps_mpqrc_payment_url` for the H5 order (QRUrlFragment.makePaymentRequest — pin_block only, ip "192.168.1.1"). */
export async function payOrder(args: {
  profile: CustomerProfile;
  pan: string;
  payUrl: string;
  order: Record<string, any>;
  pin: string;
}): Promise<MerchantPayResult> {
  const o = args.order;
  const common = await umpsCommon(args.profile);
  const pin_block = paymentPinBlock(args.pin, args.pan);
  try {
    const r = await callApiRaw<Record<string, unknown>, any>(
      RequestType.UMPS_MPQRC_PAYMENT_URL,
      {
        inst_id,
        device_id: await getDeviceNo(),
        card_num: args.pan,
        txn_id: String(o.txnID ?? ''),
        trx_amt: String(o.trxAmt ?? ''),
        trx_currency: String(o.trxCurrency ?? ''),
        mcc: String(o.mcc ?? ''),
        merchant_name: String(o.merchantName ?? ''),
        qrc_use_case: String(o.qrcUseCase ?? ''),
        terminal_id: String(o.terminalID ?? ''),
        acquirer_iin: String(o.acquirerIIN ?? ''),
        merchant_id: String(o.merchantID ?? ''),
        mpqrc_payload: args.payUrl,
        app_user_id: common.app_user_id,
        usr_enrol_date: common.usr_enrol_date,
        capture_method: common.capture_method,
        ip_address: '192.168.1.1',
        reserved_mobile_no: common.reserved_mobile_no,
        device_type: common.device_type,
        device_score: common.device_score,
        gps: common.gps,
        sim_card: common.sim_card,
        pin_block,
      },
      gatewayTarget(),
    );
    return umpsOutcome(r);
  } catch (e) {
    return failed(e, 'Payment failed');
  }
}
