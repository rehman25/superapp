# Samilgo Super App APIs — `mobile_superapp_cust_*` (SEMAlgo, 2026-09-30)

Source: **"Mobile app Customer Kyc and Request For Card APIs" v1.0**, author Shiv Shankar, owner
SEMAlgo Technologies Pvt Ltd, sent on Telegram by **Mukesh Daipule** 2026-09-30 ("please refer the
api document for super app"). The `.docx` is in `D:\AppO-Docs\`; this file is the cleaned, usable
copy — the original's JSON was HTML-escaped inside single-cell tables and is unreadable as sent.

**Architecture decision recorded the same day** — Samilgo's own backend dev (~Maljetty, +91 95000
14668): *"Super app will connect semalgo system as well as Baas"*. So the Super App talks to **both**:
Samilgo for the customer/card/wallet surface below, BaaS for everything else it already uses. The
call-by-call split is still being settled — see "Open questions" at the end.

## Transport

```
POST https://api.appopay.com/superapp        ← the doc's host is UAT
Content-Type:    application/json
x-api-lang:      en/US
x-api-channel:   mob
x-api-version:   1.0.0
```

The gateway dispatches on `request_key.request_type`, **not** on the path — verified in this project
earlier: `/superapp`, `/superapp/<type>` and `/<type>` all route the same. The **host** does matter:
production is `https://api.stuffrspay.com/apigateway/`, which is what `ENV.API_BASE_URL` holds.

Every body is the standard SEM envelope (`api/envelope.ts` builds it):

```json
{
  "digest_info": "NA",
  "device_info": { "name": "NA", "manufacturer": "NA", "model": "NA", "version": "NA", "os": "NA" },
  "request_key": { "request_type": "<see below>", "request_id": "NA" },
  "request_data": { ... }
}
```

## The four request types

| # | request_type | purpose | auth |
|---|---|---|---|
| 1 | `mobile_superapp_cust_register` | create the customer + wallet | none |
| 2 | `mobile_superapp_cust_request_for_card` | issue a card | none |
| 3 | `mobile_superapp_cust_login` | mobile + MPIN → tokens | none |
| 4 | `mobile_superapp_cust_enq` | cards, wallet balance, profile | **Bearer** `access_token` from login |

---

## 1. `mobile_superapp_cust_register`

```json
"request_data": {
  "inst_id": "AP",
  "cust_name": "Kishore",
  "phn_no_cc": "+91",
  "origin_country": "India",
  "is_pep": false,
  "identity_type": "Identity Card",
  "mobile": "7358325092",
  "name_on_card": "Kishore",
  "email": "kishores001@gmail.com",
  "address": "f6 ruby enclave 18/33, Valmiki street east Tambaram Chennai 600059",
  "dob": "07091997",
  "national_id": "607431028768",
  "gender": "M",
  "marital_status": "S",
  "country": "IN",
  "device_no": "62c7194-f577-33b5-b3d1-dc51c0f02a62",
  "mpin": "123456",
  "confirm_mpin": "123456"
}
```

Response `resp_info.resp_data` carries the new customer and **two things the app must keep**:

```json
{
  "cust_id": "000000000000530",
  "cust_status": "1",
  "key_info": {
    "dmk": "23645BEF3434C408F216E6CB854A2A52", "dmk_kcv": "6189D978B491C8E6",
    "dek": "C7E3AA70588EA60122990F9F8FF31B8E", "dek_kcv": "B92422"
  },
  "token_info": {
    "access_token": "eyJ…", "access_token_exp": "15", "access_token_exp_unit": "MINS",
    "refresh_token": "eyJ…", "refresh_token_exp": "15", "refresh_token_exp_unit": "MINS"
  },
  "primary_mobile_num": "7358325092", "phn_no_cc": "+91", "origin_country": "India",
  "addr_1": "…", "addr_2": "…", "dob": "07091997", "gender": "M", "marital_status": "S",
  "national_id": "607431028768", "primary_mail_addr": "…", "created_date": "22092026"
}
```

`key_info` is the card-data encryption material (see §2) — the same DMK/DEK pair the app otherwise
fetches with `cms_mapp_get_dmk` / `cms_mapp_get_dek` into `src/security/keyStore.ts`. Here the switch
hands them over with the registration itself.

**Differs from Waseem's `mobile_app_cust_register` (2026-09-28)** — these are two different request
types for the same job, and the app currently sends Waseem's:

| field | `mobile_app_cust_register` (Waseem) | `mobile_superapp_cust_register` (this doc) |
|---|---|---|
| `didit_session_info` | **present** — binds the KYC session | **absent** |
| `name_on_card` | absent | **present** |

Which one the Super App should use is **unresolved** — see Open questions.

---

## 2. `mobile_superapp_cust_request_for_card`

```json
"request_data": { "inst_id": "AP", "cust_id": "000000000000530", "product_id": "06", "subproduct_id": "001" }
```

`product_id "06"` / `subproduct_id "001"` = **UPI CONSUMER / UNION PAY WALLET** in the sample. The doc
does not say which API lists the available products (`mobile_app_card_product_type` returns them for
the non-superapp family and is public).

Response:

```json
{
  "card_ref_num": "622964960000000000000402",
  "mask_card_num": "622964******3663",
  "card_status": "005", "card_status_desc": "InActive",
  "product_name": "UPI CONSUMER",
  "cvv1": "089", "cvv2": "089", "icvv": "546",
  "e_card_num": "032B027FB66B26F3D2F…",   ← ENCRYPTED
  "exp_date":   "032B027FB66B26F3D2F…"    ← ENCRYPTED
}
```

**`e_card_num` and `exp_date` come back encrypted** and need the `dek` from `key_info`. The document
gives **no algorithm** — that has to be asked for before a card number can ever be displayed.
A card is issued **InActive** (`005`); how it is activated is not in the doc either.

---

## 3. `mobile_superapp_cust_login`

```json
"request_data": { "inst_id": "AP", "device_no": "62c7194-…", "mobile": "7358325092", "mpin": "123456" }
```

Response is the same profile shape as register (incl. a fresh `key_info` — note the `dek` **changes**
per login while the `dmk` stays), plus:

```json
"token_info": { "access_token": "eyJ…", "access_token_exp": "3600", "access_token_exp_unit": "MINS" }
```

`3600 MINS` = 60 hours, which looks like a unit error (seconds was probably meant). Register says
`15 MINS` for the same field. Worth confirming before building any refresh logic on it.

The JWT payload decodes to `{"TokenKey":"<cust_id>|<device_no>|@CUSTOMER_APP", "exp":…, "iss":"AP"}`
— i.e. **the token itself is bound to the device_no**, which is why one number / one device matters.

---

## 4. `mobile_superapp_cust_enq`

Needs `Authorization: Bearer <access_token>` from login.

```json
"request_data": { "inst_id": "AP", "mobile": "7358325092" }
```

Returns the profile plus `card_list[]`, each entry:

```json
{
  "bin": "62296496", "bin_name": "UPI CONSUMER",
  "card_ref_num": "622964960000000000000402",
  "mask_card_num": "622964******3663",
  "card_status": "005", "card_status_desc": "InActive",
  "card_type": "PREPAID", "card_issuance_type": "VIRTUAL", "card_encoding_type": "INSTANT",
  "card_entity_type": "@CUSTOMER",
  "card_token_info": "CARD TOKEN NOT FOUND",
  "exp_date": "22092031",
  "hash_card_num": "3cb2cfd9…",
  "img_data": "https://appopay-aml-frontend.s3.us-east-2.amazonaws.com/….png",
  "product_id": "06", "subproduct_id": "001", "subproduct_name": "UNION PAY WALLET",
  "service_code": "220",
  "wallet_info": {
    "wallet_num": "000000000000000000000917", "wallet_currency": "840",
    "avail_bal": "0", "ledger_bal": "0", "preauth_bal": "0",
    "commission_bucket": "0", "discount_bucket": "0", "expense_bucket": "0",
    "cvv1": "089", "cvv2": "201", "icvv": "546", "wallet_status": "1"
  }
}
```

plus `default_card_data: { card_ref_num, cust_id, default_card_status, inst_id }` (all `"NA"` until a
default is set).

**Two confirmations this gives us, both already handled in the app:**

1. **`card_token_info` is the bare string `"CARD TOKEN NOT FOUND"`**, not an array, when the card has no
   UnionPay token. This is exactly the shape `umps.hceCardToken()` was written for — it was found by
   reading the reference app's custom Gson deserializer, and the official doc now confirms it.
   Indexing that field blindly would throw.
2. `wallet_currency "840"` is the ISO-4217 **numeric** code for USD, not a letter code.

---

## Verified live, 2026-10-01 (validation-only — unused number, empty bodies, nothing written)

Sent with exactly the envelope `api/envelope.ts` now builds for `SUPERAPP_TYPES` (header-less, no
checksum). **The envelope is correct** — every real request type parsed it and reached its own business
logic:

| call | **UAT** `api.appopay.com` | **PROD** `api.stuffrspay.com/apigateway/` |
|---|---|---|
| `cust_login` (unused number) | `96` — *"The MobileNumber provided in the input was not found."* | `96 RCsystemerror` |
| `cust_enq` (no Bearer) | `96` — *"Fld[header_data.auth_token] Not Found · Decode token failed!. Invalid access token"* | `96 RCsystemerror` |
| `cust_register` (empty body) | `96` — *"Fld[request_data.inst_id] Not Found · Pattern validation failed for InstitutionId"* | `96 RCsystemerror` |
| **control** (a `request_type` that cannot exist) | `96 RCsystemerror` | `96 RCsystemerror` |

Two conclusions:

1. **On UAT the family is live and our bodies are accepted.** `cust_login` did a real lookup,
   `cust_enq` demanded the Bearer exactly as documented, and `cust_register` validated field by field.
2. **On PRODUCTION the family is not mounted.** All four prod answers — including the deliberately
   fake request type — are the bare `RCsystemerror` with no `app_err_desc`, which is the gateway's
   signature for an unknown `request_type`. The path is not the issue (the gateway dispatches on
   `request_key.request_type`, not the URL).

**Also checked, because the doc's endpoint is `https://api.appopay.com/superapp` and the path could
have mattered on prod:** all four prod path shapes — `/apigateway/<type>`, `/apigateway/superapp`,
`/superapp`, `/apigateway/superapp/<type>` — give the identical `RCsystemerror`, and so does a fake
request_type on the same path. The path is not the issue; the family is simply absent from prod.

### How the app handles it: `ENV.SUPERAPP_BASE_URL`

Pointing `ENV.API_BASE_URL` at UAT would drag the **whole** SEM surface there (HCE/UMPS, Add Card,
step-up OTP, forgot PIN, rebind) and prod customers do not exist on UAT — so **only this family is
routed separately**:

- `ENV.SUPERAPP_BASE_URL = 'https://api.appopay.com/'` — UAT, for this family alone.
- `api/httpClient.ts` takes an optional `CallOptions { baseURL }` per call; everything else still goes
  to `API_BASE_URL` (prod). The `[API] SEM <type> @<host> → …` log names the host when it is overridden,
  so a UAT-only call is obvious in the console.
- `services/superapp.ts` funnels all four calls through one `call()` helper, so the host is decided in
  exactly one place.

**The day SEMAlgo deploys the family to production, set `SUPERAPP_BASE_URL: ''`** — empty means "use
`API_BASE_URL`" and nothing else changes.

## Open questions (asked, not yet answered)

1. **Which API family does the Super App use** — `mobile_app_cust_*` (Waseem, 2026-09-28, carries
   `didit_session_info`) or `mobile_superapp_cust_*` (this doc, carries `name_on_card`)? Two Samilgo
   people have given two different answers for the same job.
2. **Which calls go to Samilgo and which to BaaS?** "Both" is the stated architecture but not a split.
   This matters because BaaS `create-pin` returns `samilgo_customer_id: null` today — i.e. registering
   on one side does not create the customer on the other, which is the root of the migration failures.
3. **How is `e_card_num` / `exp_date` decrypted** with `dek` / `dmk`? No algorithm is given.
4. **Where does KYC fit?** The document is titled "Customer KYC and …" but contains **no KYC API**, and
   `mobile_superapp_cust_register` has no `didit_session_info`. Is KYC required before
   `request_for_card`?
5. **Deploy the family to production.** Verified 2026-10-01: `mobile_superapp_cust_*` answers properly
   on UAT but is **not mounted on prod** (`api.stuffrspay.com/apigateway/`) — an unknown-request-type
   `RCsystemerror`, identical to a fabricated name. The app runs against prod.
6. **Card product list** — which API enumerates `product_id` / `subproduct_id` for the superapp family?
7. **Card activation** — cards are issued `005 / InActive`, and **the full status-code table is not
   given**. `005` is the only code documented anywhere; there is no stated code for "active", so the
   app can only answer "is it still inactive" (`isInactive()`), never "is it active".
8. `access_token_exp` units (`3600 MINS` on login vs `15 MINS` on register).

## Device-binding rule from the same thread (2026-09-30)

~Maljetty: *"1. The device Id should be same for normal and super app. 2. At a time both app should not
work — if customer login to any one app the other has to be closed or logout."* ~Maljetty again:
*"Already we have designed as one mobile number one device id."*

**Those two requirements contradict each other, and #1 is not achievable here.** `ANDROID_ID` is scoped
per **app-signing key** since Android 8, so the old app (`com.customer.chen_chen`, its own key) and the
Super App (`com.stuffrs.superapp`, `CN=AppO Super App`) necessarily derive **different** `device_no`
values on the same phone. Waseem said the same thing, attributing it to the package name — it is the
signing key, but the conclusion is the same.

**This is fine and needs nothing from them**, because requirement #2 is satisfied *by* the difference:
the Super App's first login hits "already binded to other deviceId" → `mobile_app_change_device_id`
rebinds to the new `device_no` → the Super App works and the old app stops. One-way migration, which is
the intent. Keeping our own package name and signing key is therefore correct; the old app's keystore is
**not** needed.

Consequence for our own builds, worth remembering: **debug and release APKs are signed with different
keys, so they also produce different `device_no` values.** A customer registered from a debug build will
look like a new device to Samilgo from the release build, and will be asked to rebind. Stay on one build
type per test account.

The real blocker is unrelated to any of this: customer `000000000000186` (`+507 63516303`) has **no row
in CMS's Device Info table**, so `change_device_id` has nothing to overwrite and answers
`CMS_Admin_Service.80`. Samilgo has to create that row, or make the call upsert.
