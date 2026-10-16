# AppO (SEM) Customer App — Auth System & Build Plan

> Source of truth: **SEM Customer Mobile App API Technical Spec v1.0 (11 June 2026)** + APK screen flow ([01-auth-flow](01-auth-flow-login-signup.md)) + design tokens ([assets-extracted](../assets-extracted/README.md)).
> Backend = **SEM/AppoPay CMS** via a single API Gateway (`APIGATEWAY_9004`), institution **`inst_id = "AP"`**.

---

## 1. Request / Response envelope (every call)

**HTTP headers**
```
Content-Type: application/json
x-api-channel: mob
x-api-version: 1.0.0
x-api-lang:    en/US        // or es/US for Spanish
```

**Request body**
```jsonc
{
  "req_header_info": {
    "api_version": "1.1",
    "title": "sem_mapp",
    "device_addr": "<device IP>",
    "request_id":  "<unique numeric id>",
    "org_date":    "DDMMYYYY",
    "org_time":    "HHMMSS",
    "echo_message":"<any, echoed back>",
    "check_sum":   "<see §3>"
  },
  "device_info":  { "name":"NA","manufacturer":"NA","model":"NA","version":"NA","os":"NA" },
  "request_key":  { "request_type":"<api name>", "request_id":"NA" },
  "request_data": { /* per-API payload */ },
  "digest_info":  "NA"
}
```

**Response body**
```jsonc
{ "resp_info": {
    "resp_code":"0",            // "0" = success; else failure
    "resp_status": 200,
    "resp_desc":"Approved",
    "reject_code":"0",
    "app_corrective_action":"", // user-facing message when error
    "app_err_desc":"",
    "resp_data": { /* payload */ }
} }
```
> Client rule: success ⇔ `resp_info.resp_code === "0"`. On failure show `app_corrective_action` (fallback `app_err_desc` / `resp_desc`).

---

## 2. Auth funnel — endpoints, payloads, and screen mapping

| # | Screen (APK) | API `request_type` | Key `request_data` | Returns |
|---|---|---|---|---|
| 1 | Login/Signup phone entry | `mobile_app_cust_validation` | `inst_id, mobile_num` | exists? (resp_code 0 = registered) |
| 2 | SMS-consent dialog → send | `mobile_app_send_otp` | `inst_id, mobile, phn_no_cc, entity_type:"@CUSTOMER"` | "OTP sent" |
| 3 | OTP (6 boxes) | `mobile_app_verify_otp` | `inst_id, mobile, phn_no_cc, otp` | "OTP verified" |
| 4 | KYC start | `mobile_app_get_didit_session` | `inst_id, callback_method:"both"` | `session_id, session_number, workflow_id, url` (open in WebView) |
| 5 | KYC poll | `mobile_app_get_didit_verification_status` | `inst_id, session_id` | full KYC object; `status` = Approved/Declined/… |
| 6 | Card/wallet pick | `mobile_app_card_product_type` | `inst_id` | list of `{bin, product_id, subproduct_id, max_wallet, …}` |
| 7 | Create Mobile PIN (6) | *(collected locally, sent in #8)* | — | — |
| 8 | Final submit | `mobile_app_cust_register` | see §2a | `cust_id, card_list, token_info(JWT), key_info(dmk/dek)` |
| 9 | (after register/login) | `mobile_app_update_firebase_device_token` | `inst_id, device_no, mobile_no, firebase_device_token` | ok |
| L | Login form (phone + MPIN) | `mobile_app_cust_login` | `inst_id, device_no, mobile, mpin` | same shape as register (`token_info`, `key_info`, cards) |
| R | "Tap to Rebind Your Device" | `mobile_app_change_device_id` | `inst_id, mobile, device_no, app_type:"@CUSTOMER_APP"` | "Device ID Updated" |
| F | Forgot PIN | `mapp_forgotpin` | ISO fields (fld2 card, fld52 new pinblock, fld3 `940002`) | Approved |
| P | Post-login profile refresh | `mobile_app_cust_enq` | `inst_id, mobile, device_no` | profile + `card_list` + `default_card_data` + wallet balances |

### 2a. `mobile_app_cust_register` payload (the big one)
```jsonc
{
  "inst_id":"AP",
  "cust_name":"…", "phn_no_cc":"+507", "mobile":"…", "origin_country":"…", "country":"…",
  "is_pep": false, "identity_type":"Identity Card", "national_id":"…", "gender":"M|F|O",
  "marital_status":"S|M|…", "dob":"DDMMYYYY", "email":"…", "address":"…", "name_on_card":"…",
  "didit_session_info": { "session_id":"…", "session_number": 1618, "workflow_id":"…" },
  "bin":"…", "product_id":"…", "subproduct_id":"…",   // from card_product_type
  "device_no":"<uuid>", "mpin":"######", "confirm_mpin":"######"
}
```

> **Login is MPIN-based, not password.** The APK "Enter your password" field is the **6-digit Mobile PIN (MPIN)**; the fingerprint icon is a biometric shortcut to it; "Tap to Rebind" maps to `change_device_id`. `device_no` is a stable per-install UUID (seen: `5f4d487d-7733-3314-8473-99602c697b26`).

---

## 3. Security implementation (crypto module)

**Key bootstrap (before any secured call):**
1. `cms_mapp_get_dmk` → returns **DMK**. Verify KCV: `3DES_encrypt(0x00×8, DMK)` → first bytes == `dmk_kcv`.
2. `cms_mapp_get_dek` → returns **DEK** (encrypted under DMK). `clearDEK = 3DES_decrypt(DEK, DMK)`. Verify KCV against `dek_kcv`.
   *(register/login responses also return `key_info{dmk,dek,kcv}` — refresh the cached keys from there.)*

**Checksum (`req_header_info.check_sum`):**
- For `get_dmk` / `get_dek`: `check_sum = SHA512(serialize(request without check_sum))` (hex).
- For **all other** requests: `hash = SHA512(serialize(request without check_sum))`; `check_sum = AES_encrypt(hash, clearDEK)` (hex).

**PIN block (`fld52`):** ANSI ISO-0 → `06` + PIN + `F…` XOR `0000` + 12-digit PAN → `3DES_encrypt(block, clearDEK)`.

**Card ops** ride ISO-8583 (`iso_req_data`): `fld2`=PAN, `fld3`=processing code, `fld4`=amount(12), `fld37`=RRN, `fld44`=mobile, `fld52`=pinblock, `mti`=`0100`.

> ⚠️ Crypto is integration-sensitive — must be validated against the live gateway with real DMK/DEK. Build the module behind a `SecurityService` interface so it can be unit-tested with known vectors and swapped/mocked in dev.

---

## 4. Post-auth modules (later phases, one-liners)
`cust_bal_enq` balance · `card_ministmt` mini-statement · `card_cardtocard` transfer · `mapp_card_purchase`+`analyze_qrc_data` QR pay · `umps_cpqrc_generation` my-QR · `fetch_cms_card_data`/`set_card_status`(007 active/008 block)/`set_default_card`/`decrypt_cms_card_num` cards · `handle_cms_card_data_addon`/`exist_cust_instcard_register`(+`addon_card_validation` for BANK_CARD w/ OTP)/`new_cust_instcard_register` add card (types: BANK/GIFT/LOYALTY/COUPON/ACCESS) · `cms_get/edit_entity_limit_data`+`edit_entity_txn_filter` limits · `setpin`/`pin_chg`/`pin_verify` PIN · `cust_txn_report`/`preauth_txn_reports` history · `edit_cms_customer_data` profile.

---

## 5. React Native module structure (build target)
```
src/
  api/            httpClient.ts (headers, envelope, request_id, timestamps), endpoints.ts, types.ts
  security/       crypto.ts (sha512, aes, 3des, pinblock, kcv), keyStore.ts (DMK/DEK cache), SecurityService.ts
  services/       authService.ts (validate/otp/didit/register/login/rebind/forgot)
  store/          slices: authSlice, kycSlice, deviceSlice (Redux Toolkit)
  navigation/     RootNavigator (Auth stack ↔ App stack), AuthNavigator
  screens/auth/   Onboarding, AuthHub, Login, Signup{Basic,Card,ID,Contact}, Otp, CreatePin, KycWebView, ForgotPin
  theme/          colors.ts, typography.ts, spacing.ts  (from assets-extracted/tokens)
  assets/         images + fonts (from assets-extracted/)
  utils/          deviceInfo (uuid device_no, IP), validators
```

**Build order (step 1):** theme+assets → api+security scaffolding → navigation → Onboarding/AuthHub → Login (mobile+MPIN) → Signup wizard + OTP + KYC WebView + CreatePIN → wire `cust_register`/`cust_login` → device rebind + forgot PIN.

---

## 6. Open item
- **API Gateway base URL** — not in the spec (only `kyc.appopay.com` for Didit is given). Needed to hit the backend; until then use a `.env` `API_BASE_URL` placeholder. UI + envelope + crypto can be built and unit-tested without it.
