// api/types.ts — request/response envelope types (spec v1.0, calibrated against the
// reference Kotlin app).

export interface ReqHeaderInfo {
  api_version: string;
  title: string;
  device_addr: string;
  request_id: string;
  org_date: string; // DDMMYYYY
  org_time: string; // HHMMSS
  echo_message: string;
  check_sum?: string;
}

export interface DeviceInfo {
  name: string;
  manufacturer: string;
  model: string;
  version: string;
  os: string;
}

export interface RequestKey {
  request_type: string;
  request_id: string;
}

/**
 * Two envelope shapes exist in the reference app:
 *  • header  — req_header_info (+check_sum) / device_info / request_key / request_data / digest_info "NA"
 *  • digest  — device_info / request_key / request_data / digest_info = SHA512 (Didit calls only)
 */
export interface ApiRequest<T = Record<string, unknown>> {
  req_header_info?: ReqHeaderInfo;
  device_info: DeviceInfo;
  request_key: RequestKey;
  request_data: T;
  digest_info: string;
}

// The server wraps everything in resp_info. Success = resp_code "0" or resp_status 200.
export interface RespInfo<T = any> {
  resp_code?: string;
  resp_status?: number | string;
  resp_desc?: string;
  reject_code?: string;
  reject_short_desc?: string;
  reject_long_desc?: string;
  reject_module?: string;
  reject_module_type?: string;
  app_corrective_action?: string;
  app_err_desc?: string;
  resp_data?: T;
}

export interface ApiResponse<T = any> {
  resp_info: RespInfo<T>;
}

export function isSuccess(resp: RespInfo | undefined): boolean {
  if (!resp) return false;
  if (resp.resp_code !== undefined && String(resp.resp_code) === '0') return true;
  if (resp.resp_status !== undefined && Number(resp.resp_status) === 200) return true;
  return false;
}

/** Same precedence as the reference app's error handlers. */
export function errorMessage(resp: RespInfo | undefined): string {
  if (!resp) return 'No response from server.';
  return (
    resp.app_err_desc ||
    resp.app_corrective_action ||
    resp.reject_long_desc ||
    resp.reject_short_desc ||
    resp.resp_desc ||
    `Request failed (code ${resp.resp_code ?? resp.resp_status ?? '?'}).`
  );
}

// ---- Auth domain shapes (partial; extend as needed) ----
export interface TokenInfo {
  access_token: string;
  access_token_exp?: string;
  access_token_exp_unit?: string;
  refresh_token?: string;
  refresh_token_exp?: string;
  refresh_token_exp_unit?: string;
}

export interface KeyInfo {
  dmk: string;
  dmk_kcv: string;
  dek: string;
  dek_kcv: string;
}

/**
 * A UnionPay token the switch has issued for a card — what `umps_replenish_token_luk` and
 * `umps_token_state_update` mean by `token`. From the reference app's
 * `ProfileResponse.CardTokenInfo`; `use_case_indicator` is `"HCE"` for a tap-to-pay token.
 */
export interface CardTokenInfo {
  card_ref_num?: string;
  card_token?: string;
  card_token_expiry?: string;
  device_id?: string;
  inst_id?: string;
  mask_card_num?: string;
  mask_card_token?: string;
  payment_account_ref?: string;
  token_status?: string;
  use_case_indicator?: string;
}

/**
 * The wallet behind a card — the switch's balance surface (`mobile_superapp_cust_enq`, see
 * `docs/19-samilgo-superapp-apis.md`). **Every amount is a string**, and `wallet_currency` is the
 * ISO-4217 **numeric** code (`"840"` = USD), not a letter code — use `walletBalance()` /
 * `walletCurrency()` from `services/superapp.ts` rather than reading these raw.
 */
export interface WalletInfo {
  wallet_num?: string;
  wallet_status?: string;
  wallet_currency?: string;
  avail_bal?: string;
  ledger_bal?: string;
  preauth_bal?: string;
  commission_bucket?: string;
  discount_bucket?: string;
  expense_bucket?: string;
  card_ref_num?: string;
  inst_id?: string;
  /** shown once at issuance; never persist these */
  cvv1?: string;
  cvv2?: string;
  icvv?: string;
}

export interface CardSummary {
  bin: string;
  bin_name: string;
  card_ref_num: string;
  card_name: string;
  card_status: string;
  /** `"InActive"` while `card_status` is `005` — read with `isInactive()` in `services/superapp.ts` */
  card_status_desc: string;
  card_type: string;
  mask_card_num: string;
  product_id: string;
  product_name: string;
  subproduct_id: string;
  subproduct_name: string;
  exp_date: string;
  img_data?: string;
  wallet_info?: WalletInfo;
  // --- also returned by mobile_superapp_cust_enq (docs/19) ---
  /** `INSTANT` */
  card_encoding_type?: string;
  /** `@CUSTOMER` */
  card_entity_type?: string;
  /** `VIRTUAL` / physical */
  card_issuance_type?: string;
  encoding_name?: string;
  /** SHA-512 of the PAN — this is the "Hashcardnum" the Link Card API matches on */
  hash_card_num?: string;
  service_code?: string;
  /**
   * The switch answers with a **string** `"CARD TOKEN NOT FOUND"` here instead of an empty array
   * when the card has no token yet — the reference app needed a custom Gson deserializer for exactly
   * that. Read it through `hceCardToken()` in `services/umps.ts`, never by indexing.
   */
  card_token_info?: CardTokenInfo[] | string;
}

export interface CustomerProfile {
  cust_id: string;
  cust_name: string;
  cust_status: string;
  primary_mobile_num: string;
  phn_no_cc: string;
  primary_mail_addr: string;
  dob: string;
  gender: string;
  marital_status: string;
  national_id: string;
  origin_country: string;
  addr_1?: string;
  addr_2?: string;
  // --- also returned by the Super App family (docs/19) ---
  inst_id?: string;
  /** DDMMYYYY */
  created_date?: string;
  secondary_mobile_num?: string;
  secondary_mail_addr?: string;
  card_list?: CardSummary[];
  /** `card_ref_num` / `default_card_status` are `"NA"` until a default is actually set */
  default_card_data?: { card_ref_num: string; default_card_status: string; cust_id?: string; inst_id?: string };
  token_info?: TokenInfo;
  key_info?: KeyInfo;
  didit_session_info?: { session_id?: string };
  /** present when the session came from BaaS (services/baasSession) */
  baas?: {
    userId: string;
    kycStatus?: string;
    role?: string;
    accountIds: string[];
    cardIds: string[];
  };
}

/** mobile_app_get_didit_session → resp_data */
export interface DiditSession {
  session_id: string;
  session_number: string | number;
  workflow_id: string;
  url: string;
  status?: string;
  callback?: string; // callback URL prefix the WebView must intercept
  session_token?: string;
  inst_id?: string;
}

/**
 * Parsed mobile_app_get_didit_verification_status (reference SeassionViewResponse:
 * resp_info.resp_data.resp_info.resp_data.{id_verification, face_match, liveness, ...}).
 */
export interface DiditVerification {
  sessionId: string;
  sessionNumber?: string | number;
  workflowId?: string;
  status: string; // Approved | Declined | In Review | ...
  idStatus?: string;
  faceStatus?: string;
  livenessStatus?: string;
  documentType?: string;
  documentNumber?: string;
  personalNumber?: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  dateOfBirth?: string; // as returned (usually YYYY-MM-DD)
  gender?: string; // M | F | ...
  maritalStatus?: string;
  address?: string;
  nationality?: string;
  issuingState?: string;
  portraitImage?: string;
  frontImage?: string;
  backImage?: string;
  raw?: any;
}
