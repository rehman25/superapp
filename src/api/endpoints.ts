// api/endpoints.ts — request_type constants for every backend operation (spec v1.0 +
// reference ApiConstants). Each one is also the URL path: `${API_BASE_URL}${request_type}`.

export const RequestType = {
  // ---- Key bootstrap ----
  GET_DMK: 'cms_mapp_get_dmk',
  GET_DEK: 'cms_mapp_get_dek',

  // ---- Auth / onboarding ----
  CUST_VALIDATION: 'mobile_app_cust_validation',
  SEND_OTP: 'mobile_app_send_otp',
  VERIFY_OTP: 'mobile_app_verify_otp',
  GET_DIDIT_SESSION: 'mobile_app_get_didit_session',
  GET_DIDIT_STATUS: 'mobile_app_get_didit_verification_status',
  CARD_PRODUCT_TYPE: 'mobile_app_card_product_type',
  CUST_REGISTER: 'mobile_app_cust_register',
  CUST_LOGIN: 'mobile_app_cust_login',
  CHANGE_DEVICE_ID: 'mobile_app_change_device_id',
  FORGOT_MPIN: 'mobile_app_forgot_mpin',
  RESET_MPIN: 'mobile_app_reset_mpin',
  RENEW_TOKEN: 'mobile_app_renew_token',
  UPDATE_FCM_TOKEN: 'mobile_app_update_firebase_device_token',
  CUST_ENQ: 'mobile_app_cust_enq',
  EDIT_CUSTOMER: 'mobile_app_edit_cms_customer_data',

  // ---- PIN ----
  SET_PIN: 'mapp_setpin',
  PIN_CHANGE: 'mapp_pin_chg',
  PIN_VERIFY: 'mapp_pin_verify',
  FORGOT_PIN: 'mapp_forgotpin',

  // ---- Cards ----
  VIEW_PHYSICAL_CARD_PRODUCT: 'mobile_app_view_physical_card_product_type',
  FETCH_CARD_DATA: 'mobile_app_fetch_cms_card_data',
  DECRYPT_CARD_NUM: 'decrypt_cms_card_num',
  SET_CARD_STATUS: 'mobile_app_set_card_status',
  /** old ProfileDetailsActivity "Edit profile" save */
  EDIT_CMS_CUSTOMER_DATA: 'mobile_app_edit_cms_customer_data',
  /** old TransactionFragment — posted to the PATH `transaction_report`, no check_sum (see NO_CHECKSUM_TYPES) */
  CUST_TXN_REPORT: 'mobile_app_cust_txn_report',
  SET_DEFAULT_CARD: 'mobile_app_set_default_card',
  ADDON_CARD: 'mobile_app_handle_cms_card_data_addon',
  ADDON_CARD_VALIDATION: 'mobile_app_addon_card_validation',
  EXIST_CUST_INSTCARD_REGISTER: 'mobile_app_exist_cust_instcard_register',
  NEW_CUST_INSTCARD_REGISTER: 'mobile_app_new_cust_instcard_register',

  // ---- Limits / filters ----
  GET_ENTITY_LIMIT: 'mobile_app_cms_get_entity_limit_info',
  EDIT_ENTITY_LIMIT: 'mobile_app_cms_edit_entity_limit_data',
  EDIT_TXN_FILTER: 'mobile_app_cms_edit_entity_txn_filter',

  // ---- Payments / txns ----
  ANALYZE_QRC: 'analyze_qrc_data',
  CARD_PURCHASE: 'mapp_card_purchase',
  CARD_TO_CARD: 'mapp_card_cardtocard',
  BAL_ENQ: 'mobile_app_cust_bal_enq',
  MINI_STMT: 'mapp_card_ministmt',
  CPQRC_GENERATION: 'umps_cpqrc_generation',
  // Scan merchant QR & pay (old PurchaseActivity → services/merchantPay.ts)
  UMPS_QRC_INFO_INQUIRY: 'umps_qrc_info_inquiry',
  UMPS_MPQRC_PAYMENT_EMV: 'umps_mpqrc_payment_emv',
  UMPS_MPQRC_PAYMENT_URL: 'umps_mpqrc_payment_url',
  UMPS_ORDER_VERIFY: 'umps_order_verify',
  GEN_CUST_AUTH_CODE: 'mobile_app_gen_cust_auth_code',
  TXN_REPORT: 'transaction_report',
  PREAUTH_TXN_REPORT: 'mapp_card_preauth_txn_reports',

  // ---- UMPS / UnionPay HCE (tap-to-pay) ----
  // Bodies taken from the client's own Kotlin app (TokenWorker.kt, LukRequestWorker.java,
  // HceVirtualToken.java, CardfaceDownloader.java, CardDetailActivity.java) — they are in no
  // document. See services/umps.ts for each one's fields.
  UMPS_TOKEN_REQUEST: 'umps_token_request',
  UMPS_REPLENISH_TOKEN_LUK: 'umps_replenish_token_luk',
  UMPS_TOKEN_STATE_UPDATE: 'umps_token_state_update',
  FETCH_UMPS_HCE_CARD_INFO: 'fetch_umps_hce_card_info',
  UMPS_CARDFACE_DOWNLOADING: 'umps_cardface_downloading',
  UMPS_ADDITIONAL_PROCESSING_RESULT: 'umps_additional_processing_result',

  // ---- Samilgo Super App family (SEMAlgo doc v1.0, docs/19-samilgo-superapp-apis.md) ----
  // A customer/card/wallet surface of its own, separate from the `mobile_app_cust_*` family.
  // `cust_enq` is the only one that needs the Bearer from `cust_login`.
  SUPERAPP_REGISTER: 'mobile_superapp_cust_register',
  SUPERAPP_REQUEST_FOR_CARD: 'mobile_superapp_cust_request_for_card',
  SUPERAPP_LOGIN: 'mobile_superapp_cust_login',
  SUPERAPP_ENQ: 'mobile_superapp_cust_enq',
} as const;

export type RequestTypeValue = (typeof RequestType)[keyof typeof RequestType];

// ISO-8583 processing codes (fld3).
export const ProcessingCode = {
  SET_PIN: '940001',
  PIN_CHANGE: '940000',
  FORGOT_PIN: '940002',
  PURCHASE: '000000',
  CARD_TO_CARD: '400000',
} as const;

// Requests that use the header-less body (digest_info = SHA512) — reference ScannerActivity /
// CustomPinFragment.getSessionRequest.
export const DIGEST_ONLY_TYPES: string[] = [
  RequestType.GET_DIDIT_SESSION,
  RequestType.GET_DIDIT_STATUS,
  // old PreAuthFragment.getPreAuthReportRequest builds this same header-less digest body (device_info all "NA")
  RequestType.PREAUTH_TXN_REPORT,
];

/**
 * UMPS / HCE requests use a **third** body shape, copied from the reference app's own UMPS builders
 * (`TokenWorker.buildTokenRequest`, `LukRequestWorker.lukRequest`, `HceVirtualToken
 * .buildCardInfoRequest`, `CardDetailActivity.sendResultToServer`):
 *
 *   { digest_info: "NA", device_info, request_key: { request_type, request_id, check_sum }, request_data }
 *
 * i.e. **no `req_header_info` at all**, `digest_info` stays the literal "NA", and the checksum goes
 * inside `request_key` rather than the header. They do carry `Authorization: Bearer <SEM token>`.
 * (`decrypt_cms_card_num`, which the token request depends on, is a normal header-carrying call.)
 */
/**
 * The Super App family uses a **fourth** shape — the plainest of all, exactly as SEMAlgo's doc prints
 * it (`docs/19-samilgo-superapp-apis.md`):
 *
 *   { digest_info: "NA", device_info, request_key: { request_type, request_id }, request_data }
 *
 * No `req_header_info`, and **no checksum anywhere** (unlike the UMPS shape, which carries one inside
 * `request_key`). The gateway does not enforce the checksum — verified on prod — so this matches the
 * doc rather than adding a field it never asked for.
 */
export const SUPERAPP_TYPES: string[] = [
  RequestType.SUPERAPP_REGISTER,
  RequestType.SUPERAPP_REQUEST_FOR_CARD,
  RequestType.SUPERAPP_LOGIN,
  RequestType.SUPERAPP_ENQ,
  // The old app posts this one with the same plain shape (HomeLandingActivity1.setDefaultCardApi /
  // AllCardsHostFragment: digest_info + device_info + request_key{type,id} + request_data, no header, no
  // checksum) and the Bearer — so it rides this branch of the envelope rather than the UMPS one.
  RequestType.SET_DEFAULT_CARD,
  // QRUrlFragment.generateUserAuthCodeFromApi posts this one the same plain way (no header, no checksum).
  RequestType.GEN_CUST_AUTH_CODE,
  // LukRequestWorker's renew: the same plain shape, `{auth_token}` in request_data and NO Bearer.
  RequestType.RENEW_TOKEN,
];

/** Header-carrying requests the old app sends WITHOUT a check_sum (TransactionFragment.getTransactionReportRequest). */
export const NO_CHECKSUM_TYPES: string[] = ['mobile_app_cust_txn_report'];

export const UMPS_TYPES: string[] = [
  RequestType.UMPS_TOKEN_REQUEST,
  RequestType.UMPS_REPLENISH_TOKEN_LUK,
  RequestType.UMPS_TOKEN_STATE_UPDATE,
  RequestType.FETCH_UMPS_HCE_CARD_INFO,
  RequestType.UMPS_CARDFACE_DOWNLOADING,
  RequestType.UMPS_ADDITIONAL_PROCESSING_RESULT,
];
