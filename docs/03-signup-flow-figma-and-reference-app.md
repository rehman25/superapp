# 03 — Signup flow (Figma "Sign up" frames + reference Kotlin app)

Source of truth for the **signup** flow only (the rest of the app keeps the earlier design):

* **Visuals / order:** Figma "AppO" file, frames *10. Sign up – Number* … *34. Sign up – Scan*
  (screenshots supplied by the client on 2026-09-09).
* **Logic / API contract:** reference Android app `CustCheChen-master` (`com.customer.chen_chen`,
  Kotlin/Java) — `zaku/ui/activity/CustSignUp.kt`, `CommonPhoneFragment.kt`, `CommonOtpFragment.kt`,
  `CustomPinFragment.kt`, `ScannerActivity.java`, `Basic/Identity/ContactInfoFragment`,
  `IsExistInSwitchViewModel.java`, `RetrofitClient.java`, `Helper.getRequestHeader`.

## Screen map

| # | Figma frame | RN screen | Backend |
|---|-------------|-----------|---------|
| 1 | 10–11 Enter Your Phone Number | `PhoneEntryScreen` | — |
| 2 | 12 Send verification code? | `ConfirmDialog` (in PhoneEntry) | `mobile_app_cust_validation` → `mobile_app_send_otp` |
| 3 | 13 Verify Your Phone Number | `OtpScreen` | `mobile_app_verify_otp` |
| 4 | 14 processing / 15 success / 16 failed | `ProcessingDialog`, `ResultSheet` | — |
| 5 | (18–19 not supplied) Create / Confirm Mobile PIN | `CreatePinScreen` | — (PIN kept for register) |
| 6 | 20 Choose an ID Document | `KycDocTypeScreen` | — |
| 7 | 21 Get Ready to Scan Your ID | `KycReadyScreen{step:'id'}` | — |
| 8 | 28 Get Ready to Scan Your Face | `KycReadyScreen{step:'face'}` | `mobile_app_get_didit_session` |
| 9 | 22–24, 29–31 camera + "Proceed?" dialogs | **Didit hosted flow** in `KycWebViewScreen` | callback URL `?status=` |
| 10 | 25 Verifying Your ID… → 26/27 | `KycVerifyingScreen` phase *id* | `mobile_app_get_didit_verification_status` |
| 11 | 32 Verifying Your Face… → 33/34 | `KycVerifyingScreen` phase *face* | (same response: face_match / liveness) |
| 12 | 17 Enter Your Name in ID | `SignupDetailsScreen` | `mobile_app_card_product_type`, `mobile_app_cust_register` |
| 13 | — | back to `LoginScreen` (reference goes to LoginActivity1 after register) | `mobile_app_cust_login` |

Why the camera frames are the Didit WebView: the backend only exposes *create Didit session* and
*read Didit result*. There is no API that accepts images captured natively, so the document/selfie
capture has to happen inside Didit's hosted page (exactly what the reference `ScannerActivity` does).
Everything around it (doc choice, guidelines, verifying states, result sheets, retry) is native and
follows the Figma frames.

Fields the Figma form omits but `mobile_app_cust_register` requires are still collected: PEP yes/no
(shown at the bottom of the form), `identity_type` (doc-type screen / Didit `document_type`),
wallet product (first VIRTUAL product from `card_product_type`, else BIN 636782 / 01 / 000),
`origin_country` + `country` (country picker), `name_on_card` (= customer name).

## Calibrated API contract (from the reference app)

* Base URL `https://api.appopay.com/` — each `request_type` is the path
  (`POST https://api.appopay.com/mobile_app_send_otp`). Headers: `Content-Type: application/json`,
  `x-api-lang: en/US`, `x-api-channel: mob`, `x-api-version: 1.0.0`, `Authorization: Bearer <token>`
  (never for login/register).
* Envelope: `req_header_info{api_version "1.1", title "sem_mapp", device_addr <IP>, request_id "52"+14 digits,
  org_date ddMMyyyy, org_time HHmmss, echo_message "test_message", check_sum}`, `device_info` all `"NA"`,
  `request_key{request_type, request_id "NA"}`, `request_data`, `digest_info "NA"`.
  **check_sum = SHA-512 hex of the JSON body before `check_sum` is added** (plain hash, no AES).
* Didit calls (`mobile_app_get_didit_session`, `mobile_app_get_didit_verification_status`) send **no**
  `req_header_info`; `digest_info = SHA-512(JSON with digest_info "NA")`.
* Success = HTTP 2xx and (`resp_info.resp_code == "0"` or `resp_status == 200`). Business rejections come
  back as HTTP 500 + `resp_info` (`app_err_desc` / `app_corrective_action` / `reject_*`).
* `device_no` = type-3 UUID (MD5) of the Android ID — same derivation as the reference
  `DeviceUuidFactory`, so one phone gets one device id across apps.

| request_type | request_data |
|---|---|
| `mobile_app_cust_validation` | `inst_id, mobile_num` — HTTP 200 = exists → Login; HTTP 500+resp_info = new |
| `mobile_app_send_otp` | `inst_id, phn_no_cc "+507", mobile_num, entity_type "@CUSTOMER"` |
| `mobile_app_verify_otp` | `inst_id, phn_no_cc, mobile_num, otp` → `resp_data.message` |
| `mobile_app_get_didit_session` | `inst_id, callback_method "both"` → `url, callback, session_id, session_number, workflow_id` |
| `mobile_app_get_didit_verification_status` | `inst_id, session_id` → `resp_data.resp_info.resp_data.{status,id_verification,face_match,liveness}` |
| `mobile_app_cust_register` | `inst_id, cust_name, phn_no_cc, origin_country, is_pep, identity_type, didit_session_info{session_id,session_number,workflow_id}, mobile, name_on_card, email, address, dob ddMMyyyy, national_id, gender M/F/O, marital_status M/S/D/W, country PA, bin, subproduct_id, product_id, device_no, mpin, confirm_mpin` |
| `mobile_app_cust_login` | `inst_id, device_no, mobile, mpin` → `cust_*`, `token_info`, `key_info`, `card_list` |
| `mobile_app_forgot_mpin` | `inst_id, device_id, app_type "@CUSTOMER_APP", mobile_num, new_mpin` |

Prefill from Didit (reference fragments): name = `first_name + last_name`, ID number =
`personal_number || document_number`, DOB normalised to DD/MM/YYYY, gender M/F/Other, address,
`document_type` → `identity_type`; images = `portrait_image`, `front_image`, `back_image`.

## Preview mode

`ENV.PREVIEW_MODE` (config/env.ts) keeps the flow walkable on a phone even if a gateway call is
rejected: test OTP `123456`, KYC skipped when the Didit session can't be created, failed register →
sign-in with the same number shows a preview account. Every fallback shows a **"Preview mode"** alert
with the server's reason. Set it to `false` for production.
