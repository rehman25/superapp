// services/profileSem.ts — the live old app's Profile package, on production Samilgo (2026-10-09, user:
// "Profile wala package: Edit Profile + Photo upload + Card Status + Transaction Limits + Transactions list").
// Every body is the old app's, field for field and in its order:
//
//   Edit profile      ProfileDetailsActivity (edit=true)     → mobile_app_edit_cms_customer_data
//   Card status       zaku CardStatusFragment / ProfileActivity1.cardStatusParameter → mobile_app_set_card_status
//   Transaction limit zaku TransactionLimitFragment          → mobile_app_cms_get_entity_limit_info
//                                                             → mobile_app_cms_edit_entity_limit_data
//   Transactions      zaku TransactionFragment               → POST /transaction_report, request_type
//                                                               mobile_app_cust_txn_report, NO check_sum
//
// All header-carrying sem_mapp envelopes on the login's host (`gatewayTarget()`) with its Bearer. These are
// writes on real customers' data (except the two reads) — the customer drives them from the phone.
//
// Photo upload is NOT here: in the old app its UI is hidden (`layoutUpload` gone, the only line that shows
// it is commented out) and it posts multipart to another host (system.appopay.com:9047); the live old app
// shows only the KYC selfie (services/profilePhoto.ts).

import { ApiError, callApiRaw } from '../api/httpClient';
import { RequestType } from '../api/endpoints';
import { ENV } from '../config/env';
import { gatewayTarget } from './authBackend';
import type { CardSummary, CustomerProfile } from '../api/types';

const inst_id = ENV.INST_ID;

/** The old app's error words: app_corrective_action (unless "NA") → app_err_desc → reject_long_desc → resp_desc. */
function words(ri: any, fallback: string): string {
  const a = ri?.app_corrective_action;
  return String((a && a !== 'NA' && a) || ri?.app_err_desc || ri?.reject_long_desc || ri?.reject_short_desc || ri?.resp_desc || fallback);
}

async function post(type: string, data: Record<string, unknown>, fallback: string, path?: string): Promise<any> {
  try {
    const r = await callApiRaw<Record<string, unknown>, any>(type, data, { ...gatewayTarget(), path });
    return r.respInfo ?? r.data?.resp_info ?? r.data;
  } catch (e: any) {
    const ri = e instanceof ApiError ? e.respInfo : e?.respInfo;
    throw new Error(ri ? words(ri, fallback) : e?.message || fallback);
  }
}

function mobileOf(profile: CustomerProfile): string {
  return String(profile.primary_mobile_num || '').replace(/\D/g, '');
}

/* ------------------------------------------------------------------ Edit profile */

export interface ProfileEdit {
  name: string;
  /** ddMMyyyy */
  dob: string;
  nationalId: string;
  address: string;
  /** M | F | O */
  gender: string;
  /** M | S | D | W */
  marital: string;
}

/** ProfileDetailsActivity's address clean-up, step for step. */
export function cleanAddress(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[\r\n]+/g, ' ')
    .replace(/[^a-zA-Z0-9.,|_/:#\-' ]/g, '')
    .replace(/,\s*,+/g, ',')
    .replace(/^[,\s]+|[,\s]+$/g, '')
    .replace(/\s+/g, ' ');
}

/** `mobile_app_edit_cms_customer_data` — request_data in the old app's exact order (email is not sent). */
export async function editProfile(profile: CustomerProfile, edit: ProfileEdit): Promise<void> {
  await post(
    RequestType.EDIT_CMS_CUSTOMER_DATA,
    {
      address: cleanAddress(edit.address),
      inst_id,
      marital_status: edit.marital,
      gender: edit.gender,
      cust_id: String(profile.cust_id || ''),
      cust_name: edit.name.trim(),
      dob: edit.dob,
      national_id: edit.nationalId.trim(),
      // the old app's own literal (ProfileDetailsActivity line 660: "Base64 if available")
      profile_image: 'abcdefg',
    },
    'Something went wrong',
  );
}

/* ------------------------------------------------------------------ Card status */

/** `mobile_app_set_card_status` — 007 = Active, 008 = Block. Resolves the switch's `resp_data.status` (old toast). */
export async function setCardStatus(profile: CustomerProfile, card: CardSummary, active: boolean): Promise<string> {
  const ri = await post(
    RequestType.SET_CARD_STATUS,
    {
      card_ref_num: card.card_ref_num,
      inst_id,
      card_status: active ? '007' : '008',
      mobile_no: mobileOf(profile),
    },
    'The card status could not be changed.',
  );
  return String(ri?.resp_data?.status || (active ? 'Card activated' : 'Card blocked'));
}

/* ------------------------------------------------------------------ Transaction limit */

export interface LimitRow {
  limit_status?: string;
  limit_region?: string;
  max_limit?: string | number;
  min_limit?: string | number;
  entity_type?: string;
  entity_id?: string;
  limit_name?: string;
  txn_category?: string;
  card_process_type?: string;
  limit_currency?: string;
  daily_limit_flag?: string;
  daily_limit?: string;
  daily_count?: string;
  weekly_limit_flag?: string;
  weekly_limit?: string;
  weekly_count?: string;
  monthly_limit_flag?: string;
  monthly_limit?: string;
  monthly_count?: string;
  subproduct_limit_info?: { min_limit?: number | string; max_limit?: number | string };
  [k: string]: unknown;
}

/** `mobile_app_cms_get_entity_limit_info {inst_id, card_ref_num}` → `resp_data.entity_limit_info[0]`. */
export async function getLimit(card: CardSummary): Promise<LimitRow | null> {
  const ri = await post(RequestType.GET_ENTITY_LIMIT, { inst_id, card_ref_num: card.card_ref_num }, 'The transaction limit could not be loaded.');
  const list = ri?.resp_data?.entity_limit_info;
  return Array.isArray(list) && list.length ? (list[0] as LimitRow) : null;
}

const str = (v: unknown, fallback: string) => (v === undefined || v === null || v === '' ? fallback : String(v));

/** `mobile_app_cms_edit_entity_limit_data` — every field and fallback of TransactionLimitFragment. */
export async function editLimit(
  card: CardSummary,
  row: LimitRow,
  set: { domestic: boolean; active: boolean; maxLimit: number },
): Promise<void> {
  await post(
    RequestType.EDIT_ENTITY_LIMIT,
    {
      inst_id,
      entity_type: str(row.entity_type, '@CARD_REF_NUM'),
      entity_id: str(row.entity_id, card.card_ref_num),
      limit_name: str(row.limit_name, 'REGULAR CUSTOMER LIMIT GROUP'),
      limit_region: set.domestic ? 'D' : 'I',
      txn_category: str(row.txn_category, 'MAPP_PURCHASE'),
      card_process_type: str(row.card_process_type, 'L'),
      limit_currency: str(row.limit_currency, '840'),
      limit_status: set.active ? '1' : '08',
      min_limit: str(row.min_limit, '1'),
      max_limit: String(Math.round(set.maxLimit)),
      daily_limit_flag: str(row.daily_limit_flag, '1'),
      daily_limit: str(row.daily_limit, '1'),
      daily_count: str(row.daily_count, '0'),
      weekly_limit_flag: str(row.weekly_limit_flag, '1'),
      weekly_limit: str(row.weekly_limit, '1'),
      weekly_count: str(row.weekly_count, '0'),
      monthly_limit_flag: str(row.monthly_limit_flag, '1'),
      monthly_limit: str(row.monthly_limit, '1'),
      monthly_count: str(row.monthly_count, '0'),
    },
    'The transaction limit could not be saved.',
  );
}

/* ------------------------------------------------------------------ Transactions */

export interface SemTxn {
  req_num?: string;
  local_date?: string;
  local_time?: string;
  to_cust_name?: string;
  txn_amount?: string;
  txn_type?: string;
  rrn?: string;
  resp_desc?: string;
  resp_code?: string;
  card_num?: string;
  [k: string]: unknown;
}

/** "ALL" (Continue), or the filter sheet's Confirmed "0" / Canceled "1" / Pending "-1". */
export type TxnStatus = 'ALL' | '0' | '1' | '-1';

/**
 * `mobile_app_cust_txn_report`, posted to `/transaction_report` like the old Retrofit method, without a
 * check_sum. Dates are yyyy-MM-dd. Resolves the rows newest first (old: sorted by `req_num` descending);
 * no rows → [] (the old app's "No transactions found").
 */
export async function txnReport(profile: CustomerProfile, from: string, to: string, status: TxnStatus = 'ALL'): Promise<SemTxn[]> {
  const ri = await post(
    RequestType.CUST_TXN_REPORT,
    {
      from_date: from,
      to_date: to,
      issuer: inst_id,
      cust_id: String(profile.cust_id || ''),
      txn_type: 'ALL',
      resp_code: status,
    },
    'Server error. Check date format.',
    'transaction_report',
  );
  if (String(ri?.resp_code) !== '0' || !Array.isArray(ri?.resp_data)) return [];
  return (ri.resp_data as SemTxn[]).slice().sort((a, b) => Number(b.req_num || 0) - Number(a.req_num || 0));
}
