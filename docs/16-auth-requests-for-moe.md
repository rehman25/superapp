# What the app sends — Login, Signup, Create PIN, Forgot PIN, Rebind

SuperApp 1.9.1 (2026-09-26, Forgot PIN & Device Rebinding API **v2.0**). Exact endpoints, headers
and bodies, plus the app code that builds them. Example values only: phone `3002522885`, country
`+92`, PIN `123456`, device UUID `1399999f-111e-312f-9965-70222d9ec43c`.

Everything below goes to **BaaS** `https://baas.appofinancial.com` (prod): JSON,
`Content-Type: application/json`, `Authorization: Bearer <token>` once signed in. Every `/signup/*`
call also sends `x-api-channel: mob`. Code: `src/services/portalApi.ts`, `src/api/baas.ts`.
The app no longer calls the SEM switch for any of these flows.

---

## 1. Login (mobile + PIN)

```
POST /api/v1/signup/login-sync
Content-Type: application/json
x-api-channel: mob

{ "phone": "3002522885", "country_code": "+92", "pin": "123456" }
```

Expected: `{ success, token, refresh_token, expires_in, user }`. The app keeps `token` +
`refresh_token` and uses `Authorization: Bearer <token>` for everything after.
Observed on prod for `63516303`: `401 {"error":"PIN not set. Please reset your PIN."}`.

No device id is sent and none comes back.

```ts
// portalApi.ts
loginSync: (phone: string, country_code: string, pin: string) =>
  baas.post('/api/v1/signup/login-sync', { phone, country_code, pin }, MOB),

// portalAuth.ts — phone is the bare local number, country_code carries the plus
export async function signInWithPin(phone: string, country_code: string, pin: string) {
  const r = await portal.signup.loginSync(phone.replace(/\D/g, ''), country_code, pin);
  return finishLogin(r.token, r.user, r.user?.email, r.refresh_token);
}
```

E-mail mode (still available on the Login screen):

```
POST /api/v1/auth/login
{ "email": "customer@example.com", "password": "********" }
```

---

## 2. Signup (`/api/v1/signup/*`, all with `x-api-channel: mob`)

Order in the app: check-phone → send-otp → verify-otp → details form (no call) → create-pin →
kyc-session → kyc-status (poll) → card-product → request-card.

```
POST /api/v1/signup/check-phone
{ "phone": "3002522885", "country_code": "+92" }
→ { success, exists, message, redirect, kyc_status }        (exists:true → "Please log in")

POST /api/v1/signup/send-otp          (WhatsApp — signup only)
{ "phone": "3002522885", "country_code": "+92" }
→ { success, message, channel, expires_in }

POST /api/v1/signup/verify-otp
{ "phone": "3002522885", "country_code": "+92", "otp": "123456" }
→ { success, message }
```

```ts
// portalApi.ts
checkPhone: (phone, country_code) => baas.post('/api/v1/signup/check-phone', { phone, country_code }, MOB),
sendOtp:    (phone, country_code) => baas.post('/api/v1/signup/send-otp',    { phone, country_code }, MOB),
verifyOtp:  (phone, country_code, otp) => baas.post('/api/v1/signup/verify-otp', { phone, country_code, otp }, MOB),
```

---

## 3. Create PIN (= registration)

```
POST /api/v1/signup/create-pin
Content-Type: application/json
x-api-channel: mob

{
  "phone": "3002522885",
  "country_code": "+92",
  "pin": "123456",
  "confirm_pin": "123456",
  "full_name": "Abdur Rehman",
  "email": "customer@example.com",
  "dob": "1995-01-31",
  "national_id": "1234567890123",
  "gender": "M",                      // first letter, upper case: M / F / O
  "marital_status": "S",              // S / M / …
  "address": "Street, City",
  "country": "PK",                    // ISO-2 of the address country
  "name_on_card": "Abdur Rehman",
  "is_pep": false,
  "identity_type": "Identity Card",
  "device_no": "1399999f-111e-312f-9965-70222d9ec43c"   // same UUID as forgot-pin/reset and rebind/execute
}
```

Expected: `{ token, refresh_token, expires_in, user, samilgo_customer_id, samilgo_status,
samilgo_tokens }`. The app stores the token right away because kyc-session / kyc-status need it.

```ts
// signupSlice.ts
const device_no = await getDeviceNo();
const r = await portal.signup.createPin({
  phone: nationalNumber(f.mobile),          // bare local number
  country_code: f.phoneCc,                  // "+92"
  pin: f.mpin,
  confirm_pin: f.mpin,
  full_name: f.custName.trim().replace(/\s+/g, ' '),
  email: f.email.trim(),
  dob: f.dob,
  national_id: f.nationalId.replace(/[^a-zA-Z0-9]/g, ''),
  gender: (f.gender || 'O').charAt(0).toUpperCase(),
  marital_status: (f.maritalStatus || 'S').charAt(0).toUpperCase(),
  address: f.address.replace(/\s+/g, ' ').trim(),
  country: f.countryCode,
  name_on_card: f.custName.trim().replace(/\s+/g, ' '),
  is_pep: f.isPep,
  identity_type: (f.identityType || f.docType || 'Identity Card').replace(/[^a-zA-Z0-9 ]/g, ''),
  device_no,
});
await baasToken.set(r.token, r.refresh_token ?? null);
```

After that: `GET /api/v1/signup/kyc-session` (→ `session_url` opened in a WebView),
`GET /api/v1/signup/kyc-status` polled until `verified` / `declined`, both with the Bearer.

---

## 4. Forgot PIN (v2.0 — Samilgo Twilio SMS, through BaaS)

Screens: Login → "Forgot PIN?" → number → SMS code → new PIN + confirm. Calls, in order, all with
`x-api-channel: mob`:

```
1. POST /api/v1/signup/forgot-pin/validate
   { "phone": "3002522885", "country_code": "+92" }
   → 200 { success:true, exists:true, message:"Customer validated. Send OTP to reset PIN." }
   → 404 { error:"Customer not found" }   → app: "No AppO wallet is registered on this number."

2. POST /api/v1/signup/forgot-pin/send-otp
   { "phone": "3002522885", "country_code": "+92" }
   → { success:true, message:"OTP sent via SMS", phone, channel:"sms", expires_in:"5 minutes" }

3. POST /api/v1/signup/forgot-pin/verify-otp
   { "phone": "3002522885", "country_code": "+92", "otp": "123456" }
   → { success:true, message:"OTP verified. Set new PIN." }   /   400 { error:"Invalid or expired OTP" }

4. POST /api/v1/signup/forgot-pin/reset
   { "phone": "3002522885", "country_code": "+92",
     "new_pin": "123456", "confirm_pin": "123456",
     "device_no": "1399999f-111e-312f-9965-70222d9ec43c" }
   → { success:true, message:"PIN reset successfully", samilgo_status:"New MPIN created successfully." }
```

```ts
// portalApi.ts
forgotPin: {
  validate:  (phone, country_code)      => baas.post('/api/v1/signup/forgot-pin/validate',   { phone, country_code }, MOB),
  sendOtp:   (phone, country_code)      => baas.post('/api/v1/signup/forgot-pin/send-otp',   { phone, country_code }, MOB),
  verifyOtp: (phone, country_code, otp) => baas.post('/api/v1/signup/forgot-pin/verify-otp', { phone, country_code, otp }, MOB),
  reset:     (body: { phone; country_code; new_pin; confirm_pin; device_no }) =>
             baas.post('/api/v1/signup/forgot-pin/reset', body, MOB),
},

// ForgotPinScreen.tsx — steps 1–2
await portal.signup.forgotPin.validate(phone, cc);     // cc = "+92"; 404 → "No AppO wallet…"
await portal.signup.forgotPin.sendOtp(phone, cc);
navigation.navigate('Otp', { flow: 'reset', mobile: phone, cc, countryCode: country.code });

// OtpScreen.tsx — step 3 (flow 'reset')
await portal.signup.forgotPin.verifyOtp(mobile, cc, otp);
navigation.replace('CreatePin', { flow: 'reset', mobile, cc });

// CreatePinScreen.tsx — step 4
const r = await portal.signup.forgotPin.reset({
  phone: mobile, country_code: cc, new_pin: pin, confirm_pin: confirm, device_no: await getDeviceNo(),
});
```

---

## 5. Rebind ("Using a new phone? Rebind this device", v2.0)

```
1. POST /api/v1/signup/rebind/validate     { "phone": "3002522885", "country_code": "+92" }
2. POST /api/v1/signup/rebind/send-otp     { "phone": "3002522885", "country_code": "+92" }
3. POST /api/v1/signup/rebind/verify-otp   { "phone": "3002522885", "country_code": "+92", "otp": "123456" }
4. POST /api/v1/signup/rebind/execute
   { "phone": "3002522885", "country_code": "+92",
     "device_no": "<this phone's UUID>" }
   → { success:true, message:"Device rebound successfully. Old device has been deactivated.",
       samilgo_status:"Device ID Updated Successfully !" }
```

```ts
// PhoneEntryScreen.tsx (mode 'rebind') — steps 1–2
await portal.signup.rebind.validate(mobile, cc);       // 404 → "No AppO wallet…"
await portal.signup.rebind.sendOtp(mobile, cc);

// OtpScreen.tsx (flow 'rebind') — steps 3–4
await portal.signup.rebind.verifyOtp(mobile, cc, otp);
await portal.signup.rebind.execute({ phone: mobile, country_code: cc, device_no: await getDeviceNo() });
```

`device_no` = UUID v3 derived from Android's `ANDROID_ID`, stored on the phone (`getDeviceNo()` in
`src/utils/device.ts`) — the same value the app sent in create-pin.

---

## Verified on prod, 2026-09-26 (read-only)

| Call | Body | Result |
|---|---|---|
| `forgot-pin/validate` | 3002522885 / +92 | `200 {success:true, exists:true, message:"Customer validated. Send OTP to reset PIN."}` |
| `forgot-pin/validate` | 3000000001 / +92 | `404 {error:"Customer not found"}` |
| `rebind/validate` | 3002522885 / +92 | `200 {success:true, exists:true, message:"Customer validated. Send OTP to rebind device."}` |
| `rebind/validate` | 3000000001 / +92 | `404 {error:"Customer not found"}` |

send-otp / verify-otp / reset / execute are live writes (real SMS) and were left for the customer to
run on the phone.

## Migration (v5.0 `/signup/migrate/*`) — wired 2026-09-26

App flow (Moe's brief): Login → "Already have an AppoPay account?" → Yes → number → SMS OTP → old
6-digit Mobile PIN → execute with this phone's device UUID → login-sync. All calls carry
`x-api-channel: mob`, no Bearer. `device_no` = `UUID.nameUUIDFromBytes(ANDROID_ID)` (same as the old
app's `DeviceUuidFactory`, cached on the device).

| Step | Call | Body the app sends |
|---|---|---|
| 1 | `POST /api/v1/signup/migrate/check` | `{ "phone": "3002522885", "country_code": "+92" }` |
| 2 | `POST /api/v1/signup/migrate/send-otp` | `{ "phone", "country_code" }` |
| 3 | `POST /api/v1/signup/migrate/verify-otp` | `{ "phone", "country_code", "otp" }` |
| 4 | `POST /api/v1/signup/migrate/execute` | `{ "phone", "country_code", "pin": "<old 6-digit PIN>", "device_no": "<uuid>" }` |
| 5 | `POST /api/v1/signup/login-sync` | `{ "phone", "country_code", "pin" }` — opens the session |

Verified on prod 2026-09-26 (no SMS sent, nothing written):

| Call | Body | Result |
|---|---|---|
| `migrate/check` | 3002522885 / +92 | `200 {success:true, already_migrated:true, message:"You have already migrated to the Super App. Please log in.", redirect:"login"}` |
| `migrate/check` | 3000000001 / +92 | `200 {success:true, exists:false, can_migrate:false, message:"No existing account found. Please sign up as a new customer.", redirect:"signup"}` |
| `migrate/check` | `{}` | `400 {error:"Phone number required"}` |
| `migrate/verify-otp` | wrong code | `400 {error:"Invalid or expired OTP", detail:"…auth_cms_card_order_data_validate_condition…"}` |
| `migrate/execute` | unverified number | `400 {error:"OTP not verified. Please verify your mobile number first."}` |
| `migrate/execute` | `{}` | `400 {error:"Phone, pin, and device_no are required"}` |

How the app reads `check`: `already_migrated` → "Already Migrated", go to Login; `exists:false` or
`can_migrate:false` → "No AppoPay Account Found", offer signup; anything else → send-otp.

**Open for Moe:** (1) the success body of `migrate/execute` — the app shows `message` and, if present,
`synced.{accounts,cards}`; does it also return `token`/`refresh_token`? (2) `check` for a real old-app
customer — we assume `exists:true, can_migrate:true`. (3) An old-app (Samilgo-only) test number to run
the OTP → PIN → execute path; the developer's own number is `already_migrated`.

