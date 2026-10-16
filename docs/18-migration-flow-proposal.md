# 18 — Old customer → Super App: the flow the app will follow (for Moe)

Date: 2026-09-27. Written after probing prod (`baas.appofinancial.com`) with a real customer token
and with Moe's own old-app number. It proposes one deterministic flow, driven by the API's answers,
and lists exactly what the server has to return for it to work.

## 1. What prod answers today

| call | Moe's old-app number `+507 63516303` | the app-created customer `+92 3002522885` |
|---|---|---|
| `POST /signup/check-phone` | `200 {exists:true, redirect:"login", kyc_status:"verified"}` | `200 {exists:true, redirect:"login", kyc_status:"pending"}` |
| `POST /signup/migrate/check` | `200 {already_migrated:true, redirect:"login"}` | `200 {already_migrated:true, redirect:"login"}` |
| `POST /signup/login-sync` | `401 {error:"PIN not set. Please reset your PIN."}` | `200 {token, samilgo_customer_id:null, synced:null}` |
| `POST /signup/forgot-pin/send-otp` | (not tried) | `500 {error:"Failed to send OTP", detail:"…validate_otp_trigger_limit…"}` |

Three problems follow from that:

1. **An old Samilgo customer cannot get in.** `login-sync` says "PIN not set", and the only way to
   set a PIN (`forgot-pin/*`) is currently rate-limited with a 500.
2. **`migrate/check` cannot identify anyone to migrate.** It answers `already_migrated: true` for
   every number that exists in the BaaS DB, including an old-app customer who has never used the
   Super App, so `migrate/send-otp → verify-otp → execute` can never legitimately be reached.
3. **A successful `login-sync` reports no migration.** `samilgo_customer_id` and `synced` are both
   `null`, so the app cannot tell the customer what was moved, and cannot tell a migrated account
   from a brand-new one.

## 2. The flow the app will follow

One entry point: the Login screen (mobile number + 6-digit PIN). No "do you have an old account?"
question — the server decides. The app sends `device_no` (this phone's UUID) on every attempt.

```
POST /api/v1/signup/login-sync
{ phone, country_code, pin, device_no }
```

| response | what the app does |
|---|---|
| `200` + `token` | signed in. If `samilgo_customer_id` and `synced` are present → one-time sheet: "Your AppoPay account has been moved — N accounts, M cards, balance X". |
| `401 code:"PIN_NOT_SET"` | **This is the old customer.** Straight into "Set your PIN": `forgot-pin/validate → send-otp` (Samilgo SMS) `→ verify-otp → reset { new_pin, confirm_pin, device_no }` → back to login with the new PIN. |
| `401 code:"WRONG_PIN"` | error on the PIN field, stay on the screen. |
| `403 code:"DEVICE_MISMATCH"` | into the rebind flow: `rebind/validate → send-otp → verify-otp → execute { device_no }` → login again. |
| `404 code:"CUSTOMER_NOT_FOUND"` | new customer → signup (`check-phone → send-otp` WhatsApp `→ verify-otp → create-pin`). |
| `429 code:"OTP_LIMIT"` (on the OTP calls) | "Too many codes requested. Try again in N minutes." |

`migrate/*` is only used if you keep it as a separate path — see the ask below. If it stays, the app
inserts it before the PIN reset: `migrate/check` → `can_migrate:true` → `send-otp → verify-otp →
execute { phone, country_code, pin:<old app PIN>, device_no }` → `login-sync`. The app already has
all four wrappers and the screens; it is one flag away.

## 3. What we need from the server

1. **Decide which path is the migration** and make the API say so:
   - **(A) keep `migrate/*`** → `migrate/check` must answer `can_migrate:true` for a customer who
     exists on Samilgo but has never signed in to the Super App (today it says `already_migrated`
     for everyone), **or**
   - **(B) drop `migrate/*`** → then `login-sync` returning `PIN_NOT_SET` + `forgot-pin/reset` is
     the migration, and `reset` must also link the Samilgo customer (fill `samilgo_customer_id`) and
     pull the accounts/cards/balance across.
2. **Stable error codes, not prose.** Every 4xx from `login-sync` should carry
   `{ error: "<human message>", code: "PIN_NOT_SET" | "WRONG_PIN" | "DEVICE_MISMATCH" |
   "CUSTOMER_NOT_FOUND" }`. The app currently branches on the English text, which breaks the moment
   the wording changes.
3. **`login-sync` should report the migration**: `samilgo_customer_id` and
   `synced: { accounts, cards, balance }` filled on the first successful login of a migrated
   customer (both are `null` today, also for a customer created by `create-pin`).
4. **`device_no`**: the app now sends it on `login-sync`. Confirm whether it is stored and verified
   (i.e. whether a login from a different device is refused with `DEVICE_MISMATCH`), otherwise
   `rebind/execute` has no visible effect on login.
5. **OTP limit**: reset the counter for `+92 3002522885` and `+507 63516303`, return **429** with a
   clean message instead of `500 {error:"Failed to send OTP"}`, and drop the `detail` field — it
   leaks Samilgo table and function names (`validate_otp_trigger_limit`,
   `maap_otp_verify_status_rec`, `auth_cms_card_order_data_validate_condition`).

## 4. App side — already built

`portal.signup.{checkPhone, loginSync, forgotPin.*, rebind.*, migrate.*}` wrappers, the PhoneEntry /
Otp / CreatePin screens for signup, reset, rebind and migrate, and `device_no` =
`UUID.nameUUIDFromBytes(ANDROID_ID)` cached on the device (same value the old app used). Once the
answers above are fixed, the branching in §2 is a small change in `services/portalAuth.ts` and
`screens/auth/LoginScreen.tsx`.
