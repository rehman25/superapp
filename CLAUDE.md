# CLAUDE.md — AppO Financial Customer Super App

Guidance for Claude Code (and any future session) working in this repo. Keep this file updated
as decisions change — it is the durable memory for this project, separate from `docs/*.md`
(which are the detailed, dated build logs) and the user's personal `MEMORY.md` (cross-project).

## ⚠️ READ FIRST — signup / login / OTP / KYC follow Moe's v7 doc (2026-10-04)

**`Abdurrahman_Signup_Migration_Instructions_v7.pdf` (Moe, signed "Moon (Backend)", v7.0, 2026-10-02) is
the only current spec for signup, existing-customer login, forgot PIN, rebind, OTP and KYC.** It
supersedes the `/superapp` one-URL rule, the app-side WhatsApp OTP and the "Samilgo AND BaaS" question
that fill the sections further down — those are **history**, and each is marked `SUPERAPP-ERA` /
`SUPERSEDED` / `DORMANT` in its heading. In one sentence: **the app talks only to BaaS
(`/api/v1/signup/*`); BaaS talks to Samilgo; the app never sends a Samilgo payload and never generates
or verifies an OTP itself.** Details, the endpoint list, what was changed and what is still blocked:
the section **"Moe's v7 instructions — the current spec"** just below. `ENV.AUTH_BACKEND` is `'baas'`.

**One exception, by the user's later instruction (2026-10-04): login and rebind are the OLD Kotlin app's
flow, as-is** — straight to the Samilgo gateway (`mobile_app_cust_login`, `mobile_app_cust_validation` →
`_send_otp` → `_verify_otp` → `_change_device_id`). See **"Login + rebind = the old Kotlin app's flow"**
two sections down; `ENV.LOGIN_REBIND_BACKEND` flips just those two back to v7.

## What this app is

React Native 0.87 (New Architecture / Fabric), TypeScript, Redux Toolkit. It is the **mobile
version of the BaaS customer portal** at `https://baas.appopay.com/customer-portal` — the
portal's pages and BaaS APIs are the spec. It is **not** a port of the old Kotlin/switch app
(`Downloads/CustCheChen-master`) — that repo is only useful as a secondary reference for flows
the portal doesn't cover (e.g. signup/KYC), never as the primary spec.

- `applicationId` is **`com.stuffrs.superapp`** since 2026-09-28 (user: "package name yeh use kar
  com.stuffrs.superapp"; it was `com.appopay` until then). The Kotlin/Java **`namespace` stays
  `com.appopay`** — that is only the source package, so no file moved and the launcher activity is
  still `com.appopay.MainActivity`. adb therefore takes the **new id with the old class**:
  `adb shell am start -n com.stuffrs.superapp/com.appopay.MainActivity`, `adb uninstall
  com.stuffrs.superapp`, `run-as com.stuffrs.superapp`. Using the wrong id makes `adb install` /
  `am start` silently no-op against a stale package — and note a new id means Android treats this as
  a **different app**: it installs next to `com.appopay` instead of updating it, so uninstall the old
  one on test phones or two icons appear. Any `google-services.json` Moe sends must be registered for
  `com.stuffrs.superapp`, not `com.appopay`.
- Package name in `package.json`: `AppoPay`.
- User communicates in Roman Urdu; replies to them should be in Roman Urdu.

## Golden rule: design images are reference, not replica

When the client (Moe) sends Figma frames or screenshots for a flow, they define **structure and
flow only** — screen order, what fields exist, what a button does. They are **not** a visual
spec. Every screen must be restyled in the app's own existing design language (tokens below)
unless the user explicitly asks for a pixel replica. This was corrected hard once already
("tum design replica kardia jab app ka apna design wohi follow karna tha") — do not regress on
it. Applies to: marketplace screens, AppO Social, VAS cards, new Home sections — everything.

## Moe's v7 instructions — the current spec (2026-10-04)

Source: `Abdurrahman_Signup_Migration_Instructions_v7.pdf`. User, handing it over: *"moe ny new
instruction di please isko follow kar aur memory update, confuse nahi hona, clear bataya us bhut sari
baatain isme"*. UAT `https://baas.appopay.com` | PROD `https://baas.appofinancial.com` (the app points
at **PROD**, `ENV.BAAS_BASE_URL`). **Signup on PROD is a real registration + real card + real OTP —
never run one yourself, hand number / OTP / PIN entry to the user.**

**The rules (the doc's "IMPORTANT" and "Common Mistakes"), which are rules for the code:**
- Only talk to BaaS. **Never** send `request_key` / `request_type` / `req_header_info` to it, never call
  Samilgo directly for these flows.
- Do **not** generate an OTP yourself, do **not** verify one yourself — BaaS does both.
- Do **not** skip `check-phone` — it decides new signup vs existing customer.
- Do **not** send `didit_session_info` in `create-pin` — KYC is its own step after it.
- Always store the token from `create-pin` / `login-sync`; always send `device_no` as a UUID
  (`UUID.nameUUIDFromBytes(ANDROID_ID)` — `utils/device.ts getDeviceNo()` already does).

**Flow 1 — new customer** (`check-phone` → `exists:false`)

| # | call | body → answer |
|---|---|---|
| 1 | `POST /signup/check-phone` | `{phone (bare local), country_code ("+92")}` → `{exists:false}` |
| 2 | `POST /signup/send-otp` | `{phone, country_code}` → `{message:"OTP sent via WhatsApp", channel:"whatsapp", expires_in:"5 minutes"}`; **max 3 per hour per phone, else `429` with `retry_in_minutes`** |
| 3 | `POST /signup/verify-otp` | `{phone, country_code, otp}` → `{success}` / `{error:"Invalid OTP"}` |
| 4 | `POST /signup/create-pin` | `{phone, country_code, pin, confirm_pin, full_name, email, dob (DDMMYYYY), national_id, gender, marital_status, address, country (ISO-2), name_on_card, is_pep, identity_type, device_no}` → `{user_id, samilgo_customer_id, samilgo_status, token, refresh_token, expires_in:604800, next_step:"kyc_verification"}` |
| 5 | `GET /signup/kyc-session` (Bearer) | → `{session_id, session_url, session_token, status:"not_started"}`; `session_url` opens in the WebView |
| 6 | `GET /signup/kyc-status` (Bearer) | → `{status:"verified", full_name, document_number}` or `{status:"pending"}`. **The doc prints `status`; older live answers used `kyc_status` — the app reads both.** |
| 7 | `POST /signup/request-card` (Bearer) | `{product_id:"06", subproduct_id:"001"}` → **flat** `{card_ref_num, card_status:"InActive", mask_card_num, product_name}` (the older handoff nested it under `card` — the app accepts both) |

**Flow 2 — existing (old-app / Samilgo) customer** (`check-phone` → `exists:true, redirect:"login"`):
`send-otp` → `verify-otp` (the same two endpoints, WhatsApp) → `POST /signup/login-sync`
**`{phone, country_code, pin}` only** (the customer's *existing* PIN; no `device_no`) → `{user_id,
samilgo_customer_id, token, refresh_token, synced:{accounts, cards, balance}, user:{id, phone,
kyc_status, role}}`. BaaS logs in to Samilgo, verifies the PIN and pulls cards + balance. Moe's own
words: *"we verify the phone (WhatsApp OTP), Samilgo verifies the PIN, and we pull all card/balance
data to the super app."* Store the token; the customer is logged in and migrated.

**(Flow 2 above is v7's design; in this app login is the old app's — see the exception section.)**

**Flow 3 — forgot PIN:** `forgot-pin/validate` → `send-otp` (**SMS**, Samilgo sends) → `verify-otp`
(Samilgo verifies) → `reset {phone, country_code, new_pin, confirm_pin, device_no}`.
**Flow 4 — rebind:** `rebind/validate` → `send-otp` (**SMS**) → `verify-otp` → `execute {phone,
country_code, device_no (the NEW device)}`.

| flow | OTP channel | who sends | who verifies |
|---|---|---|---|
| new signup, existing-customer login | WhatsApp (template) | BaaS | BaaS |
| forgot PIN, rebind | SMS (Twilio) | Samilgo | Samilgo |

Headers: `Content-Type: application/json`; `Authorization: Bearer <token>` only on authenticated calls
(kyc-session, kyc-status, card-product, request-card); `x-api-key` on signup `send-otp` + `verify-otp`.
The app also keeps sending `x-api-channel: mob` from the Sept-22 handoff (v7 neither lists nor forbids
it). Token 7 days, refresh 30 days (`api/baas.ts` already refreshes). v7 also lists
`/signup/migrate/{check,send-otp,verify-otp,execute}` (#18-21) but **none of its flows uses them** — the
app does not call them (the wrappers and `Otp {flow:'migrate'}` stay dormant).

**What changed in the app for v7 (2026-10-04; `tsc` clean; NOT yet built, NOT yet device-tested):**
- `ENV.AUTH_BACKEND = 'baas'`. The three OTP workaround flags (`OTP_VIA_WHATSAPP`,
  `OTP_VERIFY_ON_SWITCH`, `OTP_SKIP_VERIFY_SIGNUP`) are **deleted** — they existed only because the app
  generated its own code. `services/whatsappOtp.ts` is **retired** to
  `docs/archive/whatsappOtp.ts.retired.txt` (outside the build, banner on top).
- `authBackend.sendOtp` / `verifyOtp` → BaaS only; `otpError()` turns `429` into "try again in N
  minutes" and the API-key 401 into an honest "service not available in this build yet".
- ~~An existing customer goes OTP → Login → `login-sync` (v7 Flow 2)~~ — **built, then reverted the same
  day** when the user asked for the old app's login: an existing number typed into signup is now told
  "Account Already Exists" and sent to Login (`PhoneEntryScreen`), and Login runs the old app's
  `mobile_app_cust_login`. v7's Flow 2 (`send-otp` → `verify-otp` → `login-sync`) is therefore **not
  implemented in the UI**; its wrappers (`portal.signup.loginSync`, `signInWithPin`) stay, behind
  `LOGIN_REBIND_BACKEND: 'baas'`.
- `portalAuth.signInWithPin` sends exactly `{phone, country_code, pin}` (only used when
  `LOGIN_REBIND_BACKEND` is `'baas'`).
- `portal.signup.sendOtp` / `verifyOtp` add `x-api-key` from `ENV.BAAS_API_KEY` when it is set.
- `kycStatus()` reads `status` **or** `kyc_status`; `RequestCardScreen` accepts the flat request-card.
- Preview / test shortcuts are **off whenever auth runs on BaaS** (OtpScreen's `123456` bypass,
  PhoneEntry's "continue with the test code", KycReady's "continue without KYC", KycVerifying's
  "continue as verified") — in a debug build they would hide exactly the server errors being tested.
- Dormant, **not deleted** (a switch back is one line): the `'switch'` and `'superapp'` backends,
  `services/superapp.ts`, the SEM wrappers in `authService.ts`, `ENV.SUPERAPP_BASE_URL`.

**Probed live 2026-10-04 (read-only; nothing was sent to any phone):**

| call | answer |
|---|---|
| `GET /signup/status` (prod + UAT) | `200 {status:"active", otp_channel:"whatsapp"}` |
| `check-phone` unused number | `200 {exists:false, next_step:"send_otp"}` (v7 prints `action:"signup"`; the app reads `exists`) |
| `check-phone` the user's `+92 3002522885` | **prod** `exists:true, redirect:"login", kyc_status:"pending"` · **UAT** `exists:false` |
| `send-otp {}` · `verify-otp {}` (prod **and** UAT) | **`401 {"error":"API key or Bearer token required"}`** |
| `forgot-pin/verify-otp {}` · `rebind/verify-otp {}` | `400 {"error":"Phone and OTP required"}` — **no key needed** |
| `login-sync {}` · `create-pin {}` | `400 {"error":"Phone and PIN required"}` — **no key needed** |

**Blockers and open questions — none of them is app work:**
1. **`x-api-key` — signup OTP cannot work without it.** v7 says "on UAT"; **prod enforces it too**, and
   only on signup `send-otp` + `verify-otp`. `ENV.BAAS_API_KEY` is `''` — paste the key there when Moe
   sends it. (A key inside an APK is extractable; it is a gate, not a secret.)
2. **WhatsApp AUTHENTICATION template** — the 2026-09-23 WhatsApp doc said it was being registered
   (24-48 h). Unconfirmed. Without it Meta drops a cold OTP to anyone who has not messaged AppoPay in
   24 h, which is every new signup customer — and the API still answers `success:true`.
3. **3 OTPs per hour per phone** — a tester burns that in minutes; the app now says how long to wait.
4. `request-card` needs KYC `verified` first (403 otherwise); `GET card-product` exists as well.
5. The app is on **PROD** BaaS, while v7 talks about the key "on UAT". Which host should the test
   build use?
6. v7's "do NOT call Samilgo directly" is about signup / login / forgot / rebind / KYC. **Add Card,
   step-up OTP, Visa Direct and UMPS/HCE still call the SEM gateway** (`API_BASE_URL`, prod) and v7
   does not cover them. Ask Moe whether those move behind BaaS too.

## Login + rebind = the old Kotlin app's flow, as-is (2026-10-04) — the ONE exception to v7

User, right after handing over v7: *"old app ka source main se humain login and rebind ka flow uthana
hai"* and *"is app main as it is laga dena hai"*. So **for these two flows only**, the later instruction
beats v7: they run exactly as the old app (`D:/AppO-Docs/CustCheChen-master`, the `zaku/` UI that
`SplashActivity1` launches) does them — straight to the Samilgo gateway, not through BaaS. **Signup, KYC
and forgot PIN stay on BaaS per v7.** One flag controls it: `ENV.LOGIN_REBIND_BACKEND` (`'old-app'` now;
`'baas'` puts login on `login-sync` and rebind on `rebind/*` again, nothing else to change).

**What the old app does** (read from the source, not guessed):

- **Login** — `LoginFragment1`: country + mobile + **6-digit MPIN** (digits only, "Please enter MPIN"), the
  last number is prefilled (`setSavedLoginData`) → `IsExistInSwitchViewModel.getLoginDetails` →
  `mobile_app_cust_login {inst_id:"AP", device_no, mobile, mpin}` (no Bearer). Success → stores
  `cust_id`, `cust_name`, `token_info{access_token, refresh_token}`, `key_info{dmk, dek, *_kcv}`, goes Home.
  Failure → one dialog titled **"Login Error"** with `app_err_desc` (else `reject_short_desc`, else
  `resp_desc`). The screen also carries "Tap to Rebind Your Device", "Forgot password" (→ reset) and
  "Create wallet" (→ signup). A number that already has a wallet, typed into *signup*, gets the message
  "Account Already Exists" and is sent to Login (`CommonPhoneFragment.isNumberExists`).
- **Rebind** — Login → "Tap to Rebind" → `CommonPhoneFragment(isFromReBinding)`: country + number →
  consent dialog "send verification code" (Agree) → `mobile_app_cust_validation {inst_id, mobile_num}` →
  `mobile_app_send_otp {inst_id, phn_no_cc:"+92", mobile_num, entity_type:"@CUSTOMER"}` (**SMS**, Samilgo
  sends) → `CommonOtpFragment`: 6 boxes, resend timer → `mobile_app_verify_otp {inst_id, phn_no_cc,
  mobile_num, otp}`, success when `resp_status == "200"`, toast the message →
  `mobile_app_change_device_id {inst_id, device_no, mobile, app_type:"@CUSTOMER_APP"}` → toast
  `resp_data.status` → back to Login with the task cleared. No MPIN and no token anywhere in the rebind.
- Base URL `APPOSEM_BASE_URL = https://api.appopay.com/` (UAT; prod `api.stuffrspay.com/apigateway/` is
  commented out in `gradle.properties`), posted to `${base}${request_type}`. Headers `x-api-lang`,
  `x-api-channel: mob`, `x-api-version`, plus Bearer on everything except login/register.

**What changed in the app for it:**
- `ENV.LOGIN_REBIND_BACKEND` + `ENV.OLD_APP_BASE_URL` = **`https://api.stuffrspay.com/apigateway/` — production
  Samilgo**, the user's "live" (*"asal main humain live login and rebind + send otp verify otp yeh flow chalane
  hain semalgo per"*). `OLD_APP_BASE_URL_UAT` (`https://api.appopay.com/`) keeps the UAT twin for reference.
  **These are real customers: a rebind unbinds their old phone and `send_otp` texts their real number.**
- `authBackend`: `OLD_APP_LOGIN`, `USE_BAAS_LOGIN`, `viaSamilgo(purpose)`; with BaaS auth, **only rebind**
  (`isRegistered` / `sendOtp` / `verifyOtp` / `rebindDevice`) goes to the gateway; `GATEWAY` is now
  `{baseURL: OLD_APP_BASE_URL}` in that case, i.e. exactly the old URL shape. `rebindDevice` returns
  `resp_data.status` like the old toast.
- `LoginScreen`: phone + PIN → `signInWithMpin` (`mobile_app_cust_login`) while `LOGIN_REBIND_BACKEND` is
  `'old-app'`; the last number is prefilled and saved on success. The "Using a new phone? Rebind this
  device" link and the "rebind it to this phone?" offer after a binding error stay.
- **The v7 "Flow 2" UI wiring was reverted** (existing number in signup → OTP → Login with the number
  prefilled): the old app sends that number to Login with "Account Already Exists" instead, so
  `PhoneEntryScreen` is back to that, and `Otp {flow:'login'}` / `Login` route params are gone.
  Consequence: an existing customer no longer needs the signup `send-otp`, so the `x-api-key` blocker
  does not touch login or rebind at all.

**Customer enquiry after login (2026-10-04, user: *"now after hit the customer enquiry"*).** The old app's
Home (`HomeLandingActivity1.getCustRequest()`) calls `mobile_app_cust_enq` with **`{inst_id, mobile}` only**
(its `device_no` line is commented out) and the login's Bearer — that is where its cards and wallet
balances come from. Now the same here:
- `authService.custEnq(mobile, opts)` sends exactly `{inst_id, mobile}` (it used to add `device_no`) to the
  same host as the login (`gatewayTarget()`); httpClient adds the Bearer from `ingestSession`.
- `signInWithMpin` runs it straight after a successful login and merges it into `auth.profile`; a failed
  enquiry never blocks the sign-in — it lands in `auth.semEnqError`, Home toasts it. `loadSemProfile`
  re-runs it (Home and My Cards pull-to-refresh), like the old app's `updateBalance()`.
- **Home** (Samilgo session): Wallet Balance = sum of every card's `wallet_info.avail_bal` (a string),
  currency from `wallet_currency` (ISO numeric, `840` → USD); the AppO Card strip shows the first card's
  last 4 and opens My Cards (a Samilgo card has no BaaS id for CardDetail).
- **My Cards** (Samilgo session): one row per `card_list` entry — product name, `mask_card_num`, the
  switch's own status word (`InActive` → "Inactive"; no "active" code is documented), and that card's
  wallet balance. Tapping a row does nothing and Block says it is not available yet — card status lives on
  `mobile_app_set_card_status`, which nothing calls.
- Verified on the wire (UAT, the SEMAlgo doc's sample, token taken from `mobile_superapp_cust_login`
  because the old login refuses that superapp-made customer): `mobile_app_cust_enq {inst_id, mobile}` with
  the app's own envelope → `200 rc 0`, Kishore, 4 cards, `avail_bal "0"`, `wallet_currency "840"`. Not yet
  seen end to end on a device, because that needs a real prod PIN.

**Cards, balances and the Home "UnionPay Wallet" tile (2026-10-05, from Moe's own prod account the user
pasted).** Real `mobile_app_cust_login` + `mobile_app_cust_enq` responses for `+507 63516303` (`cust_id
000000000000123`, 9 cards) settled several things:
- **`card_status "007"` = Active** (until now only `005 = InActive` was known) → `superapp.isActive()`.
- **The enquiry answers `default_card_data.card_ref_num`**, the login does not. On Moe's account it is
  `…0357` = `622964******1303`. `superapp.defaultCard(profile)` reads it (`"NA"` = none, then the first card).
- **`preauth_bal` comes only from the enquiry** (e.g. `-28.130000` — it can be negative); the login has none.
- Virtual wallet cards: `card_issuance_type VIRTUAL`, `subproduct_name "UPI WALLET"`, bin 62296496; physical
  ones: `PHYSICAL`, `"BANK CARD"` / `"APPOPAY"`, bin 62630980, `card_token_info "CARD TOKEN NOT FOUND"`.
- **Both responses carry every card's `cvv1` / `cvv2` / `icvv` in `wallet_info`.** They are stripped by
  `superapp.stripCardSecrets()` before the profile reaches Redux (the profile is not persisted to disk
  anyway). Never display or log them. `httpClient.logSem` (debug logcat + the shareable on-device console)
  scrubs them recursively too, along with tokens, `dek`/`dmk`, `*_kcv`, `hash_card_num`; `mask_card_num` stays.
- The user's own `+92 3002522885` (`cust_id 000000000000451`, prod) has **`card_list: []`** and
  `default_card_data.card_ref_num "NA"` — so no Home tile and "No cards yet" is the correct result for
  that account, not a bug. The 9-card data above is **Moe's** account (`63516303`).
- The Samilgo token is **15 minutes** (`access_token_exp "15" MINS`); `mobile_app_renew_token` is not wired,
  so a pull-to-refresh after that fails until the customer signs in again.

UI (`components/WalletCard.tsx`, the client's screenshot restyled in app tokens): UnionPay logo · title
(`UnionPay Wallet` for virtual wallets, `UnionPay <sub-product>` for physical cards) · `•••• •••• •••• 1303`
· status · "View 👁" · balance · "PreAuth Bal" · chevron. **Moe 2026-10-05 on the Home tile:** the left side
is **always the UnionPay logo** ("because that's a card" — the AppoPay emblem is gone from the tile; the family
only names it), and the right side **shows the balance by default**, masked to `$ ***` again after **5 minutes
without a touch** anywhere (`security/idle.ts` — SessionGuard's capture responder reports every touch to it,
`useIdle(ms)` polls every 5 s; View / Hide still toggles by hand).
- **Home:** the default card's tile sits directly **above the Bank Account banner**; it opens the unmask
  sheet. **"Wallet Balance" at the top is the BANK ACCOUNT balance** (BaaS `/accounts`, `balanceSummary`) —
  Moe 2026-10-05: "here you have the balance of the bank account if he has a bank account"; it is **never**
  the card wallets (an earlier cut summed every card's `avail_bal` there). The card's own balance is on the
  tile. A Samilgo-only session has no BaaS accounts, so the top reads $ 0.00 until the sessions are bridged.
- **⚠️ SUPERSEDED 2026-10-10 — every Samilgo card is UnionPay** (Moe on My Account: "all the accounts what we have now is
  UnionPay"): `cardBrand()` always answers `'unionpay'`, `walletTitle` turns "UPI APPOPAY" into "UnionPay Wallet", My Account and
  My Cards draw the UnionPay logo + "UnionPay Card" on every card, the "N AppoPay · M UnionPay" line is "N UnionPay", and the
  Cards `brand` param is ignored. The AppoPay robot stays only on Home's "Get a Card" strip (a card network to order, not a card).
- **Card family = `superapp.cardBrand()`** (2026-10-05, user: *"union per click per unionpay aur appopay per
  click per appopay dikhao … card per logo change kardo"*): `bin_name`/`product_name` **"UPI APPOPAY"** → AppoPay
  (robot emblem, title "AppoPay Wallet"), **"UPI SIGNATURE"** → UnionPay (UnionPay logo, "UnionPay Signature"),
  sub-product + status underneath ("Bank Card · Active"). On Moe's account: 5 AppoPay, 4 UnionPay. The Home
  card strip's robot opens `Cards {brand:'appopay'}`, its UnionPay logo `Cards {brand:'unionpay'}` — and
  **since 2026-10-05 (user: "navigate ghalat … jaisy purana tha waisy karo") `brand` does NOT filter the
  list**: both open every allowed card; it only picks the icon drawn on each card's header there (the AppoPay
  circle emblem when opened from the robot, the UnionPay logo otherwise). Visa logo unchanged (no Visa on the
  switch). **BaaS session with no card (2026-10-05, user: "jaisy Visa per click → Get a Card per Visa ka card,
  waisy AppoPay aur UnionPay"):** the robot opens `GetCard {network:'appo'}` — a third segment "AppO Pay" on
  that screen, the preview `BankCard` with the AppO emblem, title "Get an AppO Card", issued through the same
  UnionPay `requestCard`; the UnionPay logo opens `GetCard {network:'unionpay'}`. **Then (same day, user: "union
  pay aur appopay bhi get a card wali screen per navigate hogi") both logos open Get a Card ALWAYS** — any
  session, card or no card; the strip's body / chevron is what opens an existing card (BaaS `CardDetail`) or
  My Cards (Samilgo). The Visa logo keeps its latest-Visa-else-GetCard rule.
- **My Cards:** every card as a tile, the server's default first with a "Default" pill. No Block / Set
  Default for Samilgo cards yet (`mobile_app_set_card_status` / `mobile_app_set_default_card` not wired).

**Deliberate small differences from the old app (say so if "as-is" must be literal):**
1. The old app's `CommonPhoneFragment` sends the rebind OTP **even when `cust_validation` answers 500 "not
   found"** (a copy-paste of the signup branch). Ours stops with "No AppO wallet is registered on this
   number" — same result for every real customer, an earlier and cleaner error for an unknown one.
2. The old app does not offer a rebind after a binding error (the user must tap "Tap to Rebind" himself);
   ours also offers it in the error dialog. Its hard-coded test numbers and test device ids are not copied.

**Checked live 2026-10-04 on UAT (read-only, no OTP sent), `https://api.appopay.com/<request_type>`:**

| call | answer |
|---|---|
| `mobile_app_cust_validation` for `7358325092` (the SEMAlgo doc's sample customer) | `200 rc 0 Approved` |
| `mobile_app_cust_login`, a device that is not the bound one | `500 "mobileNumber which is already binded to other deviceId. Please perform the device binding"` — exactly the rebind trigger |
| `mobile_app_cust_login`, the bound device, **same customer** | **`500 "Customer verification status table error"`** |
| `mobile_superapp_cust_login`, the bound device, same customer | `200`, 4 cards |

**Where the customers live — `mobile_app_cust_validation`, read-only, 2026-10-04:**

| number | UAT `api.appopay.com/` | PROD `api.stuffrspay.com/apigateway/` |
|---|---|---|
| `3002522885` (the user's own, +92) | not found | **found** |
| `63516303` (Moe's old number, +507) | not found | **found** |
| `7782801780` (the migration doc's sample, +91) | found | found |
| `7358325092` (the SEMAlgo doc's sample "Kishore", +91) | found | not found |

So the real customers are on **prod**, which is why `OLD_APP_BASE_URL` is prod. All five old-app request
types answer real field validation on prod with an empty body (`cust_validation`, `send_otp`, `verify_otp`,
`change_device_id`, `cust_login`), while a made-up type dies at `MsgBroker.3`. **Not tried on prod, on
purpose:** a login with a wrong PIN (it can lock a real customer's PIN), `send_otp` and
`change_device_id` (they text / rebind real people) — those need the user's go-ahead and number.

**What still runs on BaaS, not Samilgo:** signup's OTP (`/signup/send-otp` + `verify-otp`, WhatsApp, needs
the `x-api-key`) and forgot PIN (`/signup/forgot-pin/*`). Moving them to `mobile_app_send_otp` /
`mobile_app_verify_otp` is one more change **but** BaaS `create-pin` may insist that *BaaS itself* verified
the phone (its `migrate/execute` did: "OTP not verified") — an OTP verified only at Samilgo could then
stop signup at the PIN screen. Untested; it needs a real signup, which is the user's to run.

**⚠️ Read this before promising that login works for everyone.** (The probe below was on **UAT** with a
superapp-registered customer; it has not been repeated on prod.) The old `mobile_app_cust_login` fails for
a customer that was created through the Super App family (`mobile_superapp_cust_register` — which is what
BaaS `create-pin` calls) with `Customer verification status table error`, while the same customer logs in
fine through `mobile_superapp_cust_login`. The most likely reason is that the old register
(`mobile_app_cust_register`) carries `didit_session_info` and fills a KYC-status table that the superapp
register leaves empty — **unconfirmed, ask SEMAlgo**. So the old login serves **old-app customers**
(the migration target), but **a customer who signs up in this app through BaaS will probably not be able to
sign back in with it** (after signup the session comes from the BaaS token, so the first session works).
Which login a given customer needs is not something the app can tell; nobody has said how to route it.
Also: this sign-in yields a SEM token only → `authState.semOnly`, BaaS-backed screens stay empty.

## Signup + KYC = the old Kotlin app's flow too (2026-10-09) — a second exception to v7

User: *"signup aur kyc bhi old app jaisa karo"*. `ENV.SIGNUP_BACKEND: 'old-app'` (`'baas'` = v7 `/signup/*` again,
one line). `authBackend.OLD_APP_SIGNUP` / `USE_BAAS_SIGNUP`; `KYC_BEFORE_PIN` is true for it; signup OTP + both
Didit calls go to `OLD_APP_BASE_URL` (prod Samilgo) through `GATEWAY`. Forgot PIN stays on BaaS.
Flow: PhoneEntry `mobile_app_cust_validation` (found → "Account Already Exists" → Login) → `mobile_app_send_otp`
(**SMS**) → Otp `mobile_app_verify_otp` → **CreatePin** (6 + 6, collect only; old rule "must not consist entirely of
zeros or ones") → KycReady {face} (camera) → `mobile_app_get_didit_session` → KycWebView (callback prefix =
the session's `resp_data.callback`, `signup.kycCallback`) → KycVerifying (`doKycVerification` =
`mobile_app_get_didit_verification_status`, retried ≤ 30 s; anything but declined/unreadable goes on, like the old
app) → SignupDetails prefilled from Didit (name, ID no. = personal_number else document_number, DOB, gender,
address, identity type, **name on card** = full_name) + **Virtual Card Type** (`linkCard.walletProducts()`, bin
62296496) + PEP required → `mobile_app_cust_register` in the old app's key order (`didit_session_info` after
identity_type with the verification's workflow_id/session_number, `name_on_card` after mobile, `bin` /
`subproduct_id` / `product_id` before device_no, address via `profileSem.cleanAddress`) → "SUCCESS" → Login, number
saved to `appo_last_login_v1` (no auto sign-in, like the old app). Consequences: the BaaS `x-api-key` blocker no
longer touches signup; a customer made this way exists on Samilgo only (no BaaS account → `semOnly` session), and
the old login should accept them (it was the superapp-made customers that failed). `tsc` clean; **not run** — a
real signup on prod is the user's to drive.
**No card at signup since 2026-11-01 (user: "request card hatao, bss sign up and kyc").** SignupDetails lost the
"Do you have an AppO Card?" step, the card fields, Virtual Card Type and Name on Card. Signup is now PIN → KYC →
details (+ PEP) → `mobile_app_cust_register` → Login, and the register goes out **without** `bin` / `subproduct_id` /
`product_id` (`name_on_card` falls back to the customer's name) — the shape of Waseem's 2026-09-28 payload. The card
is requested later: Profile → Request a card (`SamilgoRequestCardScreen`). `registerWithInstCard` stays in
`signupSlice`, dormant (`hasCard` is always false). Unproven: whether prod register accepts a body with no product.

## Card flow + payment = the old Kotlin app's, as-is (2026-10-05)

User: *"old app main jao wahan sy card flow daikho kaisa bana hua hai — home screen per card section main card
change hoga phir payment kaisy hogi, jaisi sy old sy uthao … even card kaisy dikhy ga wo bhi"*. Read in full
(`HomeLandingActivity1`, `CardListActivity` → `AllCardsHostFragment` / `ListCardAdapter`, `PayActivity` →
`AppoCodeFragment` / `AppoNfcFragment`, `ClearCardManager`, `AdditionalProcessingSocket`, `PinEncryptionProcess`);
this is the record, and the app now does the same for a Samilgo (Mobile PIN) session.

**How the old app's card section works — none of it was guessable from a doc:**
- **Home shows ONE card**, a compact "UnioPay Wallet" tile (logo · masked PAN · View 👁 · `$***` · PreAuth Bal · ›)
  with "Status(Active)" above it. The card = `default_card_data.card_ref_num` among the **allowed BINs**
  (`BINConstants.ALLOWED_BINS` = 62296496 UnionPay / 62630984 GMoney / 62630980 bank-card instants, exact match),
  else the first allowed card (`isZeroIndexCard`). **Tapping the tile does not open My Cards — it opens "View Card
  Details"** (PIN-gated unmask). An Inactive card is drawn at 45 % alpha, not tappable, with an **"Activate"** pill;
  if it is also the API default (`default_card_status "1"`) a non-cancelable **"Card Inactive"** dialog opens first.
  "Recent" = `mapp_card_ministmt {inst_id, device_no, card_ref_num, mobile}` for that card (skipped while Inactive).
- **"Activate" = set the transaction PIN**, nothing else: "Setup Transaction Pin" (4 + 4 digits, eye) →
  `decrypt_cms_card_num` (clear PAN) → `mapp_setpin` with `iso_req_data {mti 0100, fld3 940001, fld2 PAN, fld11 trace,
  fld12 HHmmss, fld13 MMdd, fld14 YYMM of exp_date, fld18 0601, fld19 356, fld22 510, fld37 12 random, fld41 8 random,
  fld43 name padded to 40, fld44 mobile, fld49/fld51 wallet_currency, fld52 PIN block}` → toast " PIN created
  successfully…" → if Home used the zero-index fallback, `mobile_app_set_default_card {inst_id, cust_id, card_ref_num,
  card_status:"1"}` → `mobile_app_cust_enq` again.
- **"View" = unmask**: masked card back + "Transaction Pin" (4) → `decrypt_cms_card_num` → **`mapp_pin_verify`**
  (`iso_req_data` with the old app's hardcoded fld11 "001118", fld12 "163756", fld13 "0817", fld14 "3009", fld19 "590",
  fld41 "T0V0S101", fld42 "921059180210006", fld49 "840", fld52 PIN block) → `resp_desc == "Approved"` → full PAN in
  groups of 4, MM/yy, **CVV = `wallet_info.cvv2` from the enquiry** (no extra call). Refusal words:
  app_corrective_action → app_err_desc → resp_desc → "Invalid PIN".
- **My Cards** (`item_all_list_card`): per card "UnionPay Card" + red "(Primary)" on the API default + "View";
  "Card Status : Active"; a **radio** + the card's **BACK art** with mask number / "***" CVV / MM/yy drawn over it
  (`bank_626309` black back for 62630980/62630984, `back_copy_union` white back for the rest); Available Balance /
  Pre Auth Balance; Inactive → dark overlay + "Activate". One bottom **"Confirm"** = `mobile_app_set_default_card`
  → "Default card updated successfully" → back to Home → enquiry. No block / delete / limits there. (The HCE device
  branch of Confirm — `umps_token_state_update DELETE` → `umps_token_request` → SDK provision — is **not** mirrored;
  HCE is on hold.)
- **Payment ("Pay" → `PayActivity`, tabs "Appo Code" · "Appo NFC"): the app never sends a payment.** It shows a
  **customer-presented UnionPay QR**: `decrypt_cms_card_num` → **`umps_cpqrc_generation`** `{device_id, card_num (clear
  PAN), cpqrc_no "1", gps "+37.12/-121.23", sim_card, app_user_id (cust_id), usr_enrol_date "161230", capture_method
  "MANUAL", ip_address, reserved_mobile_no, device_type "MOBILE", device_score "5"}` (header-carrying envelope) →
  `trxInfo.emvCpqrcPayload[0]` (QR) + `barcodeCpqrcPayload[0]` (CODE-128). No amount, no PIN, no refresh timer. The
  merchant scans it; the switch pushes `{request_type:"push_additional_processing_data", device_id, token,
  qr_code_type, qr_code_payload, txn_amount, txn_currency, merchant_name}` over a **WebSocket** (`wss://…/ws`, Bearer =
  Samilgo token; prod `wss://upi.stuffrspay.com/ws`, UAT `wss://upitest.appopay.com/ws`); the customer sees merchant ·
  Amount · Currency with Reject / Accept → `umps_additional_processing_result` (`payment_status` `CONTINUING` /
  `REJECTED`, UMPS envelope with real device_info) → receipt approved **only** on `msgResponse.responseCode == "00"`
  (`msgInfo.timeStamp` = txn no / date / time). The NFC tab is the same plus the HCE token's LUK check.
- **`key_info.dek` is ENCRYPTED under the DMK.** `PinEncryptionProcess.processPinBlock` does
  `clearDek = decrypt3DES(dmk, dek)` before every ISO-0 PIN block; `ingestSession` used `setClearKeys` and would have
  produced wrong fld52 on every setpin / pin_verify. Fixed: `keyStore.setDmk` + `setEncryptedDek` (clear fallback).

**App side (all `tsc` clean; NOT device-tested — needs a real prod Samilgo PIN with cards, which only Moe's account
has):** `services/cards.ts` (clearPan, verifyCardPin, setCardPin, setDefaultCard, miniStatement, generateCustomerQr,
answerPayment — bodies above, all on `gatewayTarget()` = prod with the login's Bearer), `services/upiSocket.ts`
(`ENV.UPI_WS_URL`), `superapp.ts` (`ALLOWED_BINS`, `allowedCards`, `homeCard` with `zeroIndex`, `cardCvv` memory-only
side map filled by `stripCardSecrets`, `expiryMMYY`/`expiryYYMM` (exp_date is ddMMyyyy), `cardArt`, `groups4`),
`components/CardArt.tsx` (the two card backs from the old app → `assets/images/cards/{union,bank}_back.webp`),
`CardUnmaskSheet.tsx`, `TransactionPinSheet.tsx`, Home (tile tap → unmask, Inactive → dim + Activate + "Card Inactive"
dialog, Recent = mini statement via `MiniRow`), `CardsScreen` (the old list + Confirm; the Home strip's `brand`
param only sets the header icon, never filters), `SamilgoPayScreen.tsx` reached through the **`PayCode` route** (`PayCodeScreen` switches on
`semOnly`, so Home's "My QR" and the `my-qr` deep link land on it). `mobile_app_set_default_card` rides the header-less
no-checksum envelope (`SUPERAPP_TYPES`), exactly as the old app posts it.

**Send Money = the old app's, as-is (2026-10-06, user: "i want to send money flow from old app").** Read
`SendMoneyActivity` → `SendMoneyFragment` → `EnterMoneyFragment` → `CommonPinDialogFragment` → `layout_payment`.
Only two live screens — `SearchSendFragment`, `AddNewRecipientFragment`, `SendConfirmationFragment` and
`TransactionPinFragment` are dead/dummy code (hardcoded lists), and "New Recipient" only toasts "Coming Soon".
- **Step 1** (`SamilgoSendScreen`, under the `SendMoney` route): "Receiver Mobile Number" (dial code display only —
  the old CCP's value is never sent) → `mobile_app_cust_enq {inst_id, mobile}` **for the receiver's number** with the
  sender's Bearer → "Recipient <cust_name>" + the receiver's `card_list` as a radio list grouped by BIN
  (`superapp.cardGroup`: 62630984 GMoney · 622964 UnionPay · 626309 Bank · 623305 Gift · 636782 Loyalty · else
  Other, in that order) → Continue. Words: "Enter mobile number", "Please enter valid mobile number" (< 8),
  "Please select card".
- **Step 2** (`SamilgoTransferScreen`, under `TransferAmount`): "Transfer Money" · "Balance : $…" · Sender Details ·
  Receiver Details · ATM-style amount · "Send Money" → **"Paid to {name}" 4-digit transaction PIN**
  (`TransactionPinPrompt`, no verify call — the switch checks fld52) → **`mapp_card_cardtocard`**
  `iso_req_data {mti 0100, fld3 400000, fld2 sender clear PAN, fld56 receiver clear PAN, fld4 12-digit cents,
  fld11 trace, fld12 HHmmss, fld13 MMdd, fld14 YYMM, fld18 1001, fld19/49/51 840, fld22 510, fld37 12 random,
  fld41 00000000, fld42 cust_id, fld43 name padded 40, fld44 mobile, fld52 PIN block}` → receipt
  (`txn_info.req_id/local_date/local_time/txn_type/rrn/stan`, `card_info.m_card_num` + its CODE-128). Money goes
  FROM the server's default card (no selector in the old app). Both PANs via `decrypt_cms_card_num` — the
  receiver's with **the sender's** `mobile_num` and the receiver's `cust_id` (`cards.clearPanFor`), exactly as the
  old EnterMoneyFragment. The old app calls any HTTP 2xx a success; ours also refuses a non-zero `resp_code`.
  "Back to Home" re-runs the enquiry (old `result_message` → `updateBalance()`). Not device-tested — real money
  on prod Samilgo; the user drives it.
- **Matched against SEMAlgo's TSD v1.10 (2026-10-06, the doc now has a "Mobile app card to card" section with
  the full flow + bodies):** `mobile_app_cust_enq {inst_id, mobile}` ✓, every `mapp_card_cardtocard` ISO field ✓
  (its sample: $1.00 → `fld4 "000000000100"`, `exp_date 18042031` → `fld14 "3104"`), header-carrying envelope ✓,
  PIN block ✓ (ISO-0, 12 rightmost digits without the check digit, 3DES under the DEK decrypted with the DMK).
  Three alignments made: `decrypt_cms_card_num` is now the doc's exact `{inst_id, mobile_num, cust_id,
  card_ref_num}` (the old app's `device_no`/`device_id` extras dropped); `ingestSession` verifies the KCVs as the
  doc's steps 1–2 say (`dmk_kcv` is the full 16-hex block, `dek_kcv` the first 6 hex → prefix match in
  `keyStore.kcvMatches`; a mismatch is logged, never blocks); the receipt reads the doc's `acct_info.avail_bal`
  (New Balance), `cust_info.to_cust_name` and `txn_info.auth_code`.
- **"Card to card payment" = the same transaction (2026-10-06, user: "card to card payment ka flow bhi karo old app
  sy").** The old repo also has a legacy, pre-zaku `ui/activity/CardToCardActivity.java` (launched only from the old
  `HomeActivity`, not from the shipped zaku Home): one screen — Sender Details (tap → `CardsActivity` with
  `ENABLE_TAP` to pick one of your own cards, else the first card), Receiver (country code + mobile + Search →
  `mobile_app_cust_enq` → the receiver's cards), "Amount to be transferred", Submit → PIN → the identical
  `mapp_card_cardtocard` body (fld49/51 = `Helper.getCurrencyCode()` = "840") → the same receipt. So nothing new on
  the wire; the one user-visible difference — **the sender picks the FROM card** — was added to
  `SamilgoTransferScreen` ("Change card" → the customer's own allowed cards, Inactive ones greyed; a new pick
  re-fetches that card's clear PAN and clears the amount).
- **UAT or prod? Verified 2026-10-06 (read-only probes, `scratchpad/c2c_probe.py`), user: "yeh doc shayd UAT ka
  hai verify karlo".** The doc's header endpoint (`api.appopay.com/superapp`) and its superapp samples are UAT, and the
  old app's last build was UAT too (`gradle.properties`: `APPOSEM_BASE_URL="https://api.appopay.com/"` active, prod
  commented out). **But the card-to-card family is mounted on BOTH hosts** — `mobile_app_cust_enq`,
  `decrypt_cms_card_num`, `mapp_card_cardtocard` answer the same field validation on UAT and prod
  (`CMS_Admin_Service.33 Institution_id not found` / `.8 Pattern validation` / `ETC.112 AuthToken is NULL`), while a
  fabricated type dies at `MsgBroker.3`. Customers (`mobile_app_cust_validation`): Mukesh `8501801808` and the doc's
  receiver shivu `7339049903` exist on **UAT and prod**; Kishore `7358325092` UAT only; the user's `3002522885` and
  Moe's `63516303` prod only. So the app stays on **prod** (`OLD_APP_BASE_URL`) — the doc's bodies are host-independent
  and a test with Mukesh can run there too; flip `OLD_APP_BASE_URL` to `OLD_APP_BASE_URL_UAT` only if Mukesh says his
  test balances are on UAT. **Also found:** the PC's ISP resolver (`58.65.199.242`) intermittently fails to resolve
  `api.stuffrspay.com` (Google/Cloudflare resolve it to `46.250.173.154` every time) — that is what the app's instant
  "Network Error" on login was; the emulator inherits the host's DNS. `ipconfig /flushdns` or a public DNS fixes it.

**Scan merchant QR & pay = the old app's PurchaseActivity, as-is (2026-10-06, user: "Scan merchant QR & pay … yeh
wala point karo").** Read `ScanQrFragment` → `PurchaseFragment` / `QRUrlFragment` + `TipsFragmentBottom` in full.
`services/merchantPay.ts` has every body; `ScanQrScreen` takes this path only when `semOnly` (BaaS sessions keep
`PayMerchant`). Scan → **`analyze_qrc_data {qrc_data, mobile_num}`** (an `https://` code is sent as scheme+host only,
like the old `getDomainName`) → `qr_code_info {channel_name, qrc_mode, qrc_type}` picks the path:
- **UPI · EMV · Dynamic/Static** → `MerchantPay` → **`umps_mpqrc_payment_emv`** `{device_id, card_num, trx_amt,
  mpqrc_payload, app_user_id, usr_enrol_date "161230", capture_method "MANUAL", ip_address, reserved_mobile_no,
  device_type "MOBILE", device_score "5", gps "+37.12/-121.23", sim_card, fld52, pin_block}`.
- **URL · NONUPI_STANDARD** → first **`umps_qrc_info_inquiry {device_id, mpqrc_payload, mobile_num}`** (`trxInfo`
  overrides merchant name / currency / MCC) → `MerchantPay` → **`umps_mpqrc_payment_url`** (+ `txn_id`, `trx_currency`,
  `mcc`, `merchant_name`, `qrc_use_case`, `terminal_id`, `acquirer_iin`, `merchant_id`).
- **AP · EMV · STATIC** (AppO's own merchant QR) → `MerchantPay` → **`mapp_card_purchase`** ISO 0100 / fld3 000000,
  fld18 = MCC, fld41 = TID, fld42 = MID, fld4 12-digit cents, fld52 PIN block.
- **URL · UPI_STANDARD** → `MerchantPayWeb`: UnionPay's H5 page in a WebView with UA `UnionPay/1.0 39990296`;
  "redirectUrl" → **`mobile_app_gen_cust_auth_code {inst_id, cust_id}`** (header-less, in `SUPERAPP_TYPES`) → load
  redirect + `respCode=00&userAuthCode=`; "pushOrder" → GET, body = next URL; "pay?" → **`umps_order_verify {inst_id,
  device_id, card_num, pay_order_info (text after "pay?"), app_user_id, product_type "01"}`** → PIN →
  `umps_mpqrc_payment_url` with the order's trxInfo, `mpqrc_payload` = the pay URL, `ip_address "192.168.1.1"`.
Merchant screen: name · city · MID · TID (tag 07 of the additional data) · amount locked when the QR carries one ·
"Pay Now" (min USD 1.00) → tip sheet 10/15/20 % (old TipsFragmentBottom; `trx_amt` = base + tip) → "Paid to
<merchant>" 4-digit PIN → default card's `decrypt_cms_card_num` → pay → `MerchantReceipt` (old layout_payment rows:
Transaction No/Date/Time from `txn_info` or `msgInfo.msgID/timeStamp`, Voucher / Trade Ref / Trace No, Billing Amount
when trxCurrency ≠ 840). Paid **only** on `msgResponse.responseCode "00"` (UMPS) or zero `resp_code` (purchase).
Money from the server's default card (no selector, like the old app). `tsc` clean; **not device-tested** — needs a
real merchant QR + a prod Samilgo account with a funded card; every call is a real payment.

**Receipt design (2026-10-06, the client's screenshot, user: "after transaction reciept design should be like
this"):** both Send Money and merchant payments end on `components/PaymentReceipt.tsx` — status line on top, a grey
panel with the counter-party's name in blue, then Transaction No · Transaction Time · Transaction Date
("05-Oct-2026") · Currency · Sender Name · Transaction Type · Card No (UnionPay mark) · Voucher No · Trade Reference
No · Tracing No · Amount (merchant receipts add Merchant ID / Terminal ID / Billing Amount / Tip), then a big
CODE-128 of the masked card with the number under it, Share / Back to Home. `MerchantReceipt` is a thin wrapper.
Card-to-card no longer shows Auth Code / New Balance (not in the design). Not in 1.10.15 — needs the next build.

**Samilgo token renew (2026-10-07, user: "renew token lagao").** The access token lives 15 min. `api/httpClient`
now renews it the old app's way (`LukRequestWorker.refreshToken`): **`mobile_app_renew_token {auth_token: <current
access token>}`**, header-less plain body (in `SUPERAPP_TYPES`), **no Bearer** (in `NO_AUTH_TYPES`), same host as the
failing call → `resp_data.access_token` (+ `refresh_token`, kept). It runs (a) when the JWT `exp` is < 60 s away, and
(b) once after a call is refused for its token (HTTP 401, `ETC.112`, or "token" + invalid/expired/decode/null in the
words), then that call is replayed. Single-flight. `renewSamilgoToken()` is exported. Not device-tested.

**Appo NFC tab = old AppoNfcFragment (2026-10-07, user: "scan qr, barcode main nfc ka button hai wahan sy bhi banda
transaction kar sakta hai").** Scan QR's "Enter NFC" → `PayCode {tab:'nfc'}` → `SamilgoPayScreen`'s NFC tab now shows the
same CPQRC QR + barcode + WebSocket Accept/Reject (for the card of the phone's default HCE token, else the default card),
and the tap: `hce.status()` → no NFC / NFC off / SDK not ready are said honestly; a provisioned token → LUK top-up
(`hce.syncKeysForCard` → `umps_replenish_token_luk`, toast "Successfully Updated") + "Hold your phone near the card
terminal · N taps left" + a warning when the app is not the default Tap-and-pay app; no token → **"Set up Tap to Pay"**
→ `hce.provisionFromCard` (`decrypt_cms_card_num` → `umps_token_request` → SDK `cardProvision`, a real token on prod).
**HCE is therefore no longer fully on hold** — still blocked in practice by the wallet-id / expired-cert questions and
needs an NFC phone + a UnionPay terminal. The Pay receipt now uses `PaymentReceipt` too.
**Samilgo's "HCE SDK API for NFC" doc + UnionPay's "HCE SDK API Guide v2.0" (Moe, 2026-10-08)** confirmed the bodies above
(prod `umps_token_request` Approved on wallet 39990296, 2026-10-06) and added three rules, now in code: (1) a card that already
has a switch HCE token gets `umps_token_state_update DELETE` before `umps_token_request` (an uninstall wipes the SDK's tokens —
`provisionCard({staleCardToken})`); (2) keys are replenished when the SDK asks **or** at least every 24 h (`ttl 1440`;
`appo_hce_keys_at_v1` keeps only a timestamp per token id); (3) manifest gains `SET_ALARM`. The guide also says CDCVM "must be
executed by the wallet" — supports keeping `OLD_APP_CDCVM = false`. That doc PDF carries a real clear PAN — don't redistribute.
PCI's only open finding (Low) is `AES/CBC/PKCS7Padding` inside the UnionPay SDK's biometric Keystore code — not fixable in the app.
**Default tap-to-pay app popup (2026-10-09, Moe's terminal showed `err(99)` on an NFC tap).** A tap only reaches our
`ApduService` when SuperApp is the phone's default payment app; otherwise the terminal talks to another wallet (or nobody)
and errors. Like the old app's `NFCTapFragment.isDefaultHCEApp()`, the NFC tab now asks once per visit ("Default NFC App" →
OK) and shows a "Make SuperApp default" button: `HceModule.openDefaultPaymentSettings()` = `Settings.ACTION_NFC_PAYMENT_SETTINGS`
on Android 14+, `CardEmulation.ACTION_CHANGE_DEFAULT` + our component below (fallback `ACTION_NFC_SETTINGS`); the status is
re-read when the app comes back to the foreground. Not in 1.10.16 — native change, needs the next build.
**CDCVM = always verified since 2026-10-09 (user: "kardeo always verified"), `Hce.OLD_APP_CDCVM = true`** — the old app's
behaviour, to test whether it clears Moe's `err(99)`. Known risk: a lost phone can tap above the floor limit, even locked. Plan
before a customer release: a 4-digit card PIN on the NFC tab → `markCardholderVerified()` → the same PASSCODE/MOBILE_APPLICATION
signal for 5 min.
**UMPS envelope aligned to the live old app (2026-10-09, "Set up Tap to Pay" answered `99`).** Until then every UMPS call carried the
phone's real `device_info` and a `check_sum`; the old app (zaku AllCardsHostFragment / AppoNfcFragment / TokenWorker) and Moe's doc
send `umps_token_request`, `umps_replenish_token_luk`, `umps_cardface_downloading` with `device_info` all "NA" and **no** check_sum,
`umps_token_state_update` + `fetch_umps_hce_card_info` with "NA" + check_sum, and `umps_additional_processing_result` with the real
device_info and no check_sum — `api/envelope.ts` now does exactly that. `99` = UMPS `msgResponse.responseCode` (our toast prints
`responseMsg (responseCode)`); whether this was its cause is unproven until a device run. Avatar order now = old Home's
`currentSelfie` (`face_match.target_image` → `liveness.reference_image` → `id_verification.portrait_image`); failed calls are not cached.
**"Set up Tap to Pay" now exactly the live old app's Confirm (2026-10-09, Moe's video: "Error (99)").** `provisionCard`: if the card has
any token (`firstCardToken` = `card_token_info[0].card_token`, any use case) → `umps_token_state_update DELETE` and **stop unless
`msgResponse.responseCode == "00"`** (it used to be silently ignored, and `tokenStateUpdate` never checked the answer) → SDK properties →
`decrypt_cms_card_num` → `umps_token_request` → SDK `cardProvision`. Every step names itself in the error and the NFC tab shows it in a
dialog ("Tap to Pay setup failed"), so the next `99` says whether the switch or the phone's SDK refused. The clear PAN is required: the
doc's own `umps_token_request` sample sends `card_num` in clear. Customer QR (CPQRC) works on the same account → the switch accepts this
app's UMPS calls with wallet 39990296.

**Tap to Pay on a phone whose SDK lost the token (2026-10-10, 1.10.25).** NFC code did not change in 1.10.24; Moe hit
"Card Already Provisoned! (88)" (switch has a token for card ••1303, the phone's SDK has none, and the app's stale `card_token_info`
had no token → no DELETE), then "[UMPSTokenStateUpdate] req failed" (the switch refused the DELETE). Now "Set up Tap to Pay"
(1) re-runs `mobile_app_cust_enq` for fresh `card_token_info`; (2) if the card has a switch token → first **reinstall it** like old
`HceVirtualToken.getCardInfo`: `fetch_umps_hce_card_info {inst_id, card_ref_num}` → `resp_data.card_info` → SDK `cardProvision`;
only if that fails → DELETE → new token request; (3) a token request answering 88 also falls back to the reinstall. Both failures
are named in one dialog. Not device-tested; whether an old `card_info` still provisions on a reinstalled SDK is unproven.

**Pay QR (CPQRC) "Internal Panic Recovered (96)" — checked against Moe's "QR and Bar Code" doc + the live AppoCodeFragment
(2026-10-14).** The request_data was already identical to both. Two changes: (1) `umps_cpqrc_generation` is now built exactly as the
doc / old app do — `digest_info` first, `device_info` all "NA", check_sum in `req_header_info` (we used to send the phone's real
device_info; `utils/device.ts`' comment claiming AppoCodeFragment sends real values was wrong for this call). (2) The prod UMPS engine
answers this call with the bare 500 `…"Empty Response"}{…"Internal Panic Recovered"}` for an empty body, a fake card, with no Bearer
AND with a bad Bearer — so an expired 15-min Samilgo token looks like a crash and `httpClient`'s renew (which waits for a token word)
never fires. `cards.generateCustomerQr` now renews the token once on that answer and asks again (and says "session expired,
sign in again" if the renew fails). **PROVED 2026-10-15** (`scratchpad/cpqrc_token_probe.py`, the user's own login, emulator's
device_no, FAKE card): valid token → `500 UmpsEng.8 "[UmpsCpqrcGeneration] req failed"` (a real answer, both envelope shapes);
broken token → the `Internal Panic Recovered` pair. So Moe's 2026-10-10 failure was an expired/invalid Samilgo token, not the service. `umps_additional_processing_result`
left as is: the live old app sends the real device_info + no check_sum (the doc's sample shows "NA"; old app wins).

**Samilgo token keep-alive (2026-10-15, user: "token renew pehle ho raha hai to invalid kyun … renew fail ho to dobara kyun nahi").**
Proved live with the user's own login (`scratchpad/renew_probe.py`): `access_token` and `refresh_token` are **the same string**;
`mobile_app_renew_token {auth_token}` works with a still-valid token and chains; **every renew and every new sign-in (any device)
kills the previous token** ("Invalid Token"); an **expired** token (16.5 min) cannot be renewed ("Token Validation failed!. Invalid
access token.") — so retrying a failed renew is pointless, only a new sign-in helps. The old lazy renew (only on the next call, <60 s
before `exp`) let the token die whenever no call landed in that minute. Now: `httpClient.setAuthToken` schedules a renew **2 min before
`exp`** (`scheduleKeepAlive`), `keepSessionAlive()` runs again on app foreground (RootNavigator `AppState`), `setKeepAliveTarget(opts)`
is set by `switchLogin`; when renewing is impossible (timer, foreground, or a call refused for its token) `onSessionExpired` → RootNavigator
logs out + "Session ended — You may have signed in on another device". Verified on the emulator 2026-10-15: app login → second login
from a script → Home refresh → `cust_enq` 500 → one renew 500 → "Session ended" dialog → signed out. The 13-min timer itself is not yet
watched live.

**NFC setup "keeps failing" (Moe, 2026-11-22) — 1.10.39.** No NFC code changed since 1.10.28 and the APK carries the
`-release` SDK, so the cause is not known without Moe's dialog text (the "Tap to Pay setup failed" dialog names the step +
the switch's words). One real gap fixed: the HCE UMPS calls (`UMPS_TYPES` — token_request, token_state_update,
fetch_umps_hce_card_info, replenish LUK…) never renewed a dead/replaced Samilgo token, because UMPS answers that with a bare
"Internal Panic Recovered", not a token error. `httpClient.callApiRaw` now treats that panic on a UMPS type as a token refusal
→ renew once → replay (else "Session ended"). Pay QR already did this in `cards.generateCustomerQr`.

**"All payment flows same as the old app" (user, 2026-10-07)** — standing rule. Known, user-requested departures only:
Send Money's sender "Change card" (from the old legacy CardToCardActivity), the receiver country picker, the receipt
design from the client's screenshot, and the shared BackButton.

**Add Card + Request a card (wallet) = the live old app's, on Samilgo (2026-10-07, user: "baas ko choro live semalgo
waly endpoint use karo Add card / link card, add bank account, add wallet").** `services/linkCard.ts`. A Samilgo session's
`AddCard` route renders `SamilgoLinkCardScreen` (BaaS sessions keep the `/wa-pay` screen). Live source: Home
`linearAddCard` → `ui/activity/LinkCardActivity` → `ui/fragment/link_card/*` (NOT the `zaku/…/link_card/*1` copies,
whose launcher is commented out). Menu Bank cards (BIN 626309) · Gift (623305) · Discounts · Loyalty (636782) · Coupons,
"Added(n)" → list (WalletCard; tap = unmask, Inactive = Activate) → "+" → card number (16) → CONFIRM → expiry MMYY + CVV →
SUBMIT. **Bank:** `mobile_app_addon_card_validation {inst_id, device_no, mobile_num, card_num, expiry_date, cvv,
card_type "BANK_CARD", phn_no_cc "+cc"}` → OTP (6, 116 s) → `mobile_app_exist_cust_instcard_register` (same + `otp`)
→ resp_code 0 "Success". **Gift/Loyalty/Coupon/Discount:** straight to `exist_cust_instcard_register` with card_type
`GIFT_CARD` / `LOYALTY_CARD` / `COUPON_CARD` (old Discounts also sends `LOYALTY_CARD`) → "Card Saved". These link
**AppO-issued** cards only. **Request a card** = zaku `AddOnCardFragment` (Profile → REQUEST_CARD), route
`RequestWallet` → `SamilgoRequestCardScreen`: `mobile_app_card_product_type` (bin 62296496… only) → fee dialog
(`addon_card_fee_amount`) → default card's `decrypt_cms_card_num` → PIN → `mobile_app_handle_cms_card_data_addon
{inst_id, cust_id, product_id, subproduct_id, card_num, pin_block}` → My Cards. Entry: My Cards "Get more" + Profile
(Samilgo only). **There is NO Samilgo "add bank account" in the old app** — only BaaS `/wa-pay/bank-accounts/link`;
ask Moe/Mukesh for an endpoint. The old `authService.validateAddonCard/registerExistingCustCard` are superseded (they
lacked device_no, phn_no_cc on non-bank kinds, and the gateway host). `tsc` clean; not device-tested (real writes).

**Profile package = the live old app's (2026-10-09, user: "Profile wala package").** `services/profileSem.ts` +
`screens/app/SamilgoProfileScreens.tsx`, Samilgo sessions only:
- **ProfileDetails** (old ProfileDetailsActivity): cust_enq refresh on open; fields Customer Name · Mobile · Email · ID Number · DOB
  ("dd MMMM yyyy") · Gender (M/F/O) · Marital (M/S/D/W) · Address; edit mode (Profile → "Edit profile") → `mobile_app_edit_cms_customer_data`
  `{address (old clean-up), inst_id, marital_status, gender, cust_id, cust_name, dob ddMMyyyy, national_id, profile_image:"abcdefg"}` —
  email/mobile not editable, email not sent; old validation words; "Updated Successfully" → re-enquiry.
- **CardStatus** (zaku CardStatusFragment): the default card; Active/Block → `mobile_app_set_card_status {card_ref_num, inst_id,
  card_status 007|008, mobile_no}`; old validation dialogs; toast `resp_data.status` → re-enquiry → back. (The old app is silent on
  failure; ours shows the switch's words.)
- **TransactionLimit** (zaku TransactionLimitFragment): `mobile_app_cms_get_entity_limit_info {inst_id, card_ref_num}` →
  `entity_limit_info[0]`; −/+ $100 stepper (old seekbar) within subproduct min/max, Domestic/International, Activate/DeActivate →
  `mobile_app_cms_edit_entity_limit_data` with every old field + fallback; "Successfully Limit has been added."
- **Transactions** route → `SamilgoTransactionsScreen` when `semOnly`: period chips (Today/This week/This month/Previous month/This year)
  + yyyy-MM-dd dates + status (All/Confirmed 0/Canceled 1/Pending −1) → `mobile_app_cust_txn_report` posted to the PATH
  `transaction_report` (`CallOptions.path`) **without check_sum** (`NO_CHECKSUM_TYPES`), rows sorted by req_num desc.
- Profile tab (Samilgo): header + details from cust_enq (name, secondary/primary mail, mobile, cust_id), avatar → ProfileDetails,
  "Edit profile", menu adds Card Status + Transaction Limit.
- **Photo upload NOT built:** dead in the old app (UI hidden; multipart to `system.appopay.com:9047`). `tsc` + eslint clean; not
  device-tested (edit/status/limit are writes on prod).

**Loyalty programme = the live old app's (2026-10-09, user: "old app ka loyality program … coupans, offer, cashback,
discount").** The old app has **no** points balance, redeem, claim or promo-code step and nothing in its payment flows — only
(A) Home "Offers Near You": tab banner (API `banners[i].imageUrl`, else bundled `tabBanners[i]`) + tabs Cashback · Discount ·
Offers · Coupons · Loyalty → "<Tab> Near You" → rows (image/merchant logo · merchant · distance km · title · description ·
"Pay with" logos · **Pay Now → Pay screen**, nothing passed or applied), from public GETs `promotions.appopay.com/api/
{cashback|discount|offers|coupons|loyalty}?radius=10&page=1&limit=20` + `api/banners?page=1&limit=20` (no auth); and (B) Coupon /
Loyalty cards as card types in Add Card (already in `SamilgoLinkCardScreen`; the old Discounts screen crashes, not copied).
**Promotions dropped (user 2026-10-10: "promotion wala rehny do")** — no live host needed, not pursued. **UI removed (user 2026-10-09: "dont follow the old app design i want my design")** — the old-design feed
(`PromotionsFeed`, banner + 5 icon tabs) was taken off Home and the VAS screens and deleted; Home keeps `HomeDiscovery`, VAS keeps
`RewardsScreen`. Only `services/promotions.ts` (the old data client) remains, unused. Rule: port old-app FLOWS/APIs, never its look.
**⚠️ `promotions.appopay.com` does not resolve (checked 2026-10-09, also on 8.8.8.8)** and BaaS has no `/api/cashback`-style
route (BaaS `/api/v1/marketing/*` needs a BaaS token a Samilgo session lacks) — the feed shows "not reachable" + Try again until
Moe gives the live host (`ENV.PROMOTION_BASE_URL`). `tsc` clean, not device-tested.

**Gap pass vs the old app — six items ported (2026-10-09, user: "yeh karo"), our design, old flows/APIs:**
- **Forgot Card PIN** — Profile tile → `ForgotCardPin` route: default card + new 4-digit PIN + confirm → `decrypt_cms_card_num` →
  `cards.forgotCardPin` = `mapp_forgotpin` (setpin body with fld3 `940002`, fld42 cust_id, fld49/51 "840"); success only when
  `resp_data.card_info.card_seq_num == "001"` (old ForgotCardPinFragment).
- **Forgot Mobile PIN on Samilgo** — `authBackend.viaSamilgo('reset')` is true with the old-app login, so ForgotPin runs
  `cust_validation` → `send_otp` (SMS) → `verify_otp` → `mobile_app_forgot_mpin` (`resetPin`). BaaS `/signup/forgot-pin/*` is dormant.
- **Pre-Auth** — Home tile "PreAuth Bal ›" (`WalletCard.onPreAuth`) → `PreAuth {cardRef}` → `cards.preAuthReport` =
  `mapp_card_preauth_txn_reports {inst_id, card_ref_num}` in the header-less digest envelope (added to `DIGEST_ONLY_TYPES`, like old
  PreAuthFragment); rows (to_cust_name ≤ 20 chars, txn_name, date · time, rrn, red "USD amount") → receipt.
- **Statement receipt** — `components/StatementReceipt.tsx` on `PaymentReceipt` (new `doneLabel`, "Close"): Home Recent rows and
  Pre-Auth rows open it; rows = old `PaymentReceiptDialog.bindMiniStatementData` (req_num, local_time/date, acq_curr_code, cust_name,
  txn_type, acceptor_id/term_id unless CARDTOCARD, card_num, QRVoucherNo from qr_data, rrn, stan, txn_amount).
- **Add Fund / Cash** — `semOnly` sees an honest "Coming soon" (old AddMoneyActivity has no API; this screen is BaaS).
- **Signup "Do you have an AppO Card? Yes"** — SignupDetails (old-app signup) radio, default No; Yes adds card number (16) · expiry
  MM/YY (sent MMYY — format unconfirmed) · CVV → `authService.registerWithInstCard` = `mobile_app_new_cust_instcard_register`
  `{inst_id, cust_name, mobile, name_on_card, email, address, dob, national_id, gender, marital_status, country, card_num, cvv,
  expiry_date, device_no, mpin, confirm_mpin}` (old CustSignUp.makeNewRequest; no phn_no_cc / didit / product).
All `tsc` clean; none run on a device (all real writes on prod Samilgo except the two reads).

**Honest limits:** every one of these calls is a write on **production Samilgo** against real cards
(`umps_cpqrc_generation` creates a real payable code, `mapp_setpin` sets a real PIN) — do not execute them in a
script; the user drives them on the phone. The Appo NFC tab says tap-to-pay is not available (HCE on hold). The
WebSocket has no ping (RN exposes none); it reopens on drop. Receipt date/time assume a 14-digit `timeStamp` — unverified.

## Fingerprint login · English/Spanish · Home country chip · NFC "Verify to pay" (2026-10-26)

User: *"yeh karo"* on the list "fingerprint login, language, country chip, NFC PIN/fingerprint". `tsc` clean; native change
(needs a build); **not device-tested yet**.
- **Native `AppoDevice`** (`android/.../device/DeviceModule.kt`, registered in `AppoNativePackage`, `androidx.biometric:1.1.0`):
  `biometricStatus`, `enroll(secret)` / `unlock()` (AES-GCM Keystore key `appo_bio_login_v1`, `setUserAuthenticationRequired`,
  BIOMETRIC_STRONG, `setInvalidatedByBiometricEnrollment` → `INVALIDATED` drops it), `clear`, `verifyUser` (fingerprint OR the
  phone's screen lock — STRONG|CREDENTIAL on API 30+, WEAK|CREDENTIAL below), `networkCountry` (TelephonyManager network ISO →
  SIM ISO, no permission).
- **Fingerprint login** (`services/biometric.ts`): the Samilgo login always needs the MPIN and its token can't be kept (15 min,
  killed by renew/new login), so the **MPIN is stored encrypted under the fingerprint key**; a scan returns it and the normal
  `mobile_app_cust_login` runs. Only `{cc, phone}` in plain storage (`appo_bio_login_meta_v1`). Offered after a typed-PIN sign-in
  (a "Not now" is remembered per number, `appo_bio_declined_v1`); Login auto-prompts once when it is on for the prefilled number,
  and the fingerprint box signs in (else it still toggles PIN visibility). Turned off on: new fingerprint enrolled, Forgot PIN
  (`authBackend.resetPin`), a fingerprint sign-in refused for its PIN, Profile → Fingerprint → Turn off. Profile → Fingerprint (off)
  asks the 6-digit MPIN then scans — the PIN is **not** verified there (a second login would kill the session token); a wrong one
  fails once at the next fingerprint sign-in and switches itself off.
- **Language** (`src/i18n`): `t('English text')` / `useT()`; the English text is the key, `es.ts` holds Spanish; missing key = English.
  Saved in `appo_lang_v1`, `loadLang()` in RootNavigator. Chip: `LangChip` (Onboarding, AuthHub, every `SignupHeader`) and Profile →
  Change Language → `LocaleSheet`. **Translated so far:** Onboarding, AuthHub, Login, TermsFooter, bottom tabs, Home (header, wallet
  actions, services, quick actions, section titles, coming-soon texts), Samilgo Profile tab, NFC verify. Everything else is still
  English — extend screen by screen (wrap with `t()`, add the key to `es.ts`). Server messages stay as the server sends them.
- **Home country chip** (top bar, between search and bell: flag + "EN"/"ES") → `LocaleSheet withCountry`: country from the mobile
  network, else the SIM, else the number's dial code (`i18n/country.ts`); a hand pick is kept (`appo_country_v1`), "Use my location"
  drops it. Picking an AppO operating country also moves AppO Social (`discoverSlice.setCountry`). The old app had no real GPS.
- **NFC:** `Hce.OLD_APP_CDCVM = false` again. The NFC tab shows **"Verify to pay"** (fingerprint / screen lock) → `hce.setCardholderVerified(true)`
  → "Verified · 4:59" countdown (native window 5 min) → a tap answers PASSCODE / MOBILE_APPLICATION exactly like the old app; without
  it the native rule applies (unlocked secure phone → SCREEN_UNLOCK, else not verified → terminal's own CVM above the floor limit).
  Logout clears it. **Moe must re-test a real tap with "Verify to pay" first.**

## Home badge · Link Card · AppO Travel (2026-11-01) — in 1.10.31+

- **Home top-right chip = the customer's badge**, not loyalty (user: "wahan badge ana chaiye"): best tier from BaaS
  `/gamification/profile` badges + XP, tap → `Achievements`. No profile/badge (always so on a Samilgo session — no BaaS
  user id) → grey medal "My Badge · Start earning". Never an invented tier.
- **My Cards = cards only** (user: "my card main sirf cards"): "Get more" menus and the header "+" removed. Everything that
  adds a card moved to **Pay → Cards & More → Link Card** (`LinkCard` route, `screens/app/LinkCardScreen.tsx`, icon
  `linkFill`): Add Card (Samilgo LinkCardActivity flow / BaaS link) · Add Bank Account (BaaS form; Samilgo session → "coming
  soon", no Samilgo API) · Request a card (Samilgo `RequestWallet`; BaaS Apply + Virtual Card).
- **Home services grid = the travel supplier's APIs** (user's list: Hotel, Car, Package, Flight, Cruise, Insurance,
  Transfer, Ticket, Visa API; Hotel Inventory / PUSH / Payment Process are back-office, no tile): Flights · Hotels · Car
  Rental · Tour Packages · Cruises · Insurance · Transfers · Tickets · Visa (new icons carFill, suitcaseFill, shipFill,
  shuttleFill, passportFill). eSIM / Remittance / Games / Lounges / Loyalty / Marketplace / Taxi left the grid.
- **AppO Travel** — Moe's travel slide's four steps, in the app's design (user 2026-11-01: "jaisa picture main hai … search
  wali cheez nahi … tab category, select and pay and bill"; an earlier search-form cut was dropped the same day):
  `Travel {tab}` (ONE service per screen — Moe 2026-11-01 "every service has its own flow", the top tabs and the Explore
  cards are gone; title = the Home tile's words, hero, that service's items) → `TravelSelect {id}` (photo, "Choose your stay",
  option radios with price, cancellation policy, Total + Continue) → `TravelPay {id, option}` (Bank card Visa/UnionPay ·
  AppO account · Other, Confirm payment) → `TravelDone` (check + bill: reference, date, service, option, method, price,
  total; Share bill = picture via `shareReceiptImage`, Service updates, WhatsApp). All in `screens/app/TravelScreen.tsx`,
  deep link `appopay://travel/<tab>`. **The catalogue is `data/travel.ts` SAMPLE data** (no supplier API yet): every item
  shows a "Sample" chip, Confirm payment calls NOTHING, and the bill says "Sample booking complete — no payment was taken"
  with a "Sample · not charged" pill. Never drop those labels while the data is sample; swap `data/travel.ts` for the
  supplier's results and wire TravelPay's confirm when the API lands.

## AppO Travel · Hotels on the live booking API (2026-12-02) — in the Hotels module, app's own login

Moon's "Travel Booking API — Frontend Handover" (2026-12-01). Built, undone, then rebuilt the same day on the user's call:
*"login ap ka apna rahyga … flight and hotel modal … wohi booking bhi chalani hogi"*. The doc is **hotels only** (provider 2),
so the API lives in the existing **Hotels** tile (`Travel {tab:'hotels'}` renders `HotelSearchScreen`); Flights is wired too (see
below), the other travel tiles stay sample (`data/travel.ts`). No separate Travel tile, **no separate UAT sign-in**.
- `services/travel.ts` (all 11 endpoints) + `screens/app/HotelScreens.tsx`: **HotelSearch** (country → city from `/countries`,
  `/cities/:cc`; check-in chips + nights; rooms / adults / children + ages; calendar button → My bookings) → **HotelResults**
  (`/hotel-codes/:city` names/stars/address + `/search` in chunks of 100 codes, max 400, cheapest first; photos from
  `/hotel-details`, 20 codes per call) → **HotelRooms** (gallery, about, facilities, rooms kept in memory —
  `travel.searchResult`) → **HotelReview** (**prebook** price + policy + rate conditions, one Adult guest per room, email/phone
  prefilled, "Pay USD X & book" → confirm dialog → `book` `paymentMode:"Wallet"`, `totalFare` = prebook's exactly,
  `clientReferenceId` APPO-<user>-<ms>) → **HotelBooking** (`booking-detail`, Share as picture, Cancel with the policy) ·
  **HotelBookings** (`appopay://hotel-bookings`; the phone's own confirmation numbers in `appo_hotel_bookings_v1`, because
  `bookings-by-date` lists the WHOLE agency's bookings).
- **Auth = the app's BaaS token** (`baasToken`, from the BAAS_BRIDGE login-sync); `ENV.TRAVEL_BASE_URL: ''` = same host as that
  login (prod). **⚠️ The module is on UAT only** (prod `Cannot GET /api/v1/travel/providers`, 2026-12-02) → today the screens
  say "Hotel booking is not available yet" (prod 404) / "not connected to your sign-in" (401, or no BaaS token — a
  Samilgo-only session). Works the moment Moon deploys `/api/v1/travel` to prod. `Wallet` charges the customer's BaaS AppO
  USD account.
- **Read on UAT 2026-12-02 with the doc's test account (search / details / prebook / booking-detail only, NO booking):** every
  answer is HTTP 200 and the real result is `Status.Code` (200 · 201 no rooms · 400 · 500) — `req()` throws on anything but
  200; routes are hyphenated (`hotel-codes`, `hotel-details`, `booking-detail`, `bookings-by-date`); `search` has no hotel
  name; `hotel-details` HotelRating is a number, hotel-codes' "FourStar"; Panama City 345 hotels, 100-code search ~6 s.
- Unproven: `book`'s success shape (read leniently: `ConfirmationNumber` | `BookResult.ConfirmationNumber`, `wallet`) and
  children bookings (doc's certification cases 2–7 in progress). `tsc` + eslint clean. A copy of the UAT-sign-in variant is
  in `docs/archive/travel-hotels-2026-12-02/`.
- **Flights (same day, user: "what about flight we have already work one flight on appopay-travel").** Not in Moon's handover;
  read off the travel **web portal** `D:pppay-travel` (React + Vite, hotels live there too; its `api/client.ts` +
  `pages/travel/TravelService.tsx`) and UAT (GET only): `GET /travel/services` lists 8 services; `GET /travel/flights?from=&to=`
  (public) → `{success, count, flights:[{id, airline, flight_num, from, to, dep, arr, duration, price, currency, stops}]}` (the
  server's own inventory — 6 sample flights, PTY↔LIM/MEX/MIA…); `POST /travel/book {service_type, item_id, amount, currency,
  payment_method:"wallet", traveler_name, traveler_email, traveler_phone, travelers, quantity, travel_date}` **charges the wallet
  and awards XP server-side** (so the app does NOT call `awardXp` after it); `GET /travel/bookings?service_type=flights`;
  `POST /travel/bookings/:id/cancel`. Prod: all `Cannot GET`. App: `screens/app/FlightScreens.tsx` — `Travel {tab:'flights'}`
  → **FlightSearch** (from/to IATA optional, date chips, travelers 1–9) → **FlightResults** (cheapest first) → **FlightReview**
  (fare × travelers, lead traveler + contact, confirm dialog → book) → **FlightDone** (reference, status, XP, Share); My bookings
  got **Hotels | Flights** tabs (`HotelBookings {tab}`), flights with Cancel. Shared UI is exported from `HotelScreens.tsx`
  (`TravelBar`, `travelStyles`, …). The web portal's other 5 services (cars, transfers, cruises, packages, insurance, visa) use the
  same `/travel/:service` + `/travel/book` and can follow the same pattern; they are still the app's sample flow.

## BaaS + Samilgo side by side at login — `ENV.BAAS_BRIDGE` (2026-11-03) — in 1.10.34

User: *"kya hum baas aur samelgo dono ki login api sath send kar sakhty hain taky do token main phir dono system alag alag use
kar paye"*. A stopgap until Moe's `/auth/samilgo-exchange` (404 on prod 2026-11-03) exists.
- `authSlice.signInWithMpin({mobile, mpin, cc})`: with `BAAS_BRIDGE` it first runs `portalAuth.signInWithPin` = BaaS
  `/signup/login-sync {phone, country_code, pin}` (12 s cap), **then** `mobile_app_cust_login` — BaaS first because Samilgo
  kills older tokens on every sign-in, in case login-sync logs in to Samilgo behind the scenes. A BaaS token is stored by
  `finishLogin` (`baasToken.set`), then `loadSession({user})` fills /me, /accounts, loyalty. A BaaS refusal, 2FA or timeout
  never blocks the sign-in (`auth.baasError`); a failed Samilgo login signs BaaS out again (no half session).
- State: `auth.semOnly` stays true (cards / payments / Samilgo screens unchanged); new `auth.baasLinked` turns the BaaS parts
  back on: Account (Your Accounts + Linked Wallets + refresh), Home refresh (`loadSession`), Link Card → Add Bank Account
  (BaaS form). Open Account checks `baasToken.get()` directly. Logout clears both.
- **Works only for a customer who is on BaaS with the SAME PIN** (check-phone 2026-11-03: the user's `+92 3002522885` and
  Moe's `+507 63516303` both exist on BaaS). Old-app signups have no BaaS user → login-sync 404 → Samilgo-only as before.
  A wrong BaaS PIN counts as a failed BaaS attempt. Not device-tested. `scratchpad/baas_pin_check.py` tests login-sync alone.
- Known gap: if the 12 s cap fires and login-sync answers later, the token is still stored but `baasLinked` stays false.

## Onboarding + Welcome redesigned (2026-11-14) — not in any release yet

User sent two client mocks ("redesign the old screen in to new", then "font bhi wohi use kar", then "advance and acha bana k
dikhao isi screen per"). Followed closely (they are the app's own new look, not a third-party replica):
- **Onboarding** (`OnboardingScreen`): Super App emblem + language · "CONNECTED QR PAYMENTS" · the map / payment-network art with
  the robot holding a QR (`assets/images/onboarding_qr_networks.webp`, cut from the mock, edges faded to white) · "One app. More
  ways to pay." · pitch · scan/network/wallet strip · availability note · dots · Next. Art sized from the screen height.
- **Welcome** (`AuthHubScreen`): blue radial-gradient top (white status-bar icons while focused) · back | emblem "Super App" ·
  language · "Your money. More possibilities." · pitch · "Bank. Pay. QR. Grow." pill · globe/robot/Visa+UnionPay art
  (`welcome_cards_robot.webp`, edges feathered to transparent) · white sheet: title, pitch, Create new wallet (filled, wallet
  icon), I already have a wallet (outline), secure note, Privacy | Terms.
- **Font = Montserrat** on these two screens only (`theme.montserrat.*`; static TTFs in `android/app/src/main/assets/fonts`;
  family per weight, no `fontWeight`). The rest of the app is still the system font. iOS needs the fonts in Info.plist later.
- **Motion** (`components/motion.tsx`, native driver, off under the OS "remove animations" setting): staggered `FadeUp`
  entrance, `Float` hover on both arts, `PulseRing` pings on the onboarding map pins + the QR, `Twinkle` lights on the welcome
  globe, the sheet rises last, `PressableScale` on the welcome buttons.

## iOS build-ready + clean copy for Moe (2026-11-14)

User: Moe will have someone build iOS — "phely ios build k liye ready kardo … project copy karo wahan AI k cheezain hatana".
Done in THIS repo (not built — there is no Mac here; nothing proves it compiles until someone runs it on Xcode):
- `ios/AppoPay.xcodeproj`: bundle id `com.stuffrs.superapp`, 1.10.36 / 77, iOS **15.5** (ML Kit barcode 8.0 needs it), iPhone
  only (`TARGETED_DEVICE_FAMILY = 1`), Montserrat TTFs in `ios/AppoPay/Fonts` + `UIAppFonts` (PostScript names = file names, so
  `montserrat.*` works unchanged), repo `web/` as a folder reference (bundled H5 pages), 1024 AppIcon cut from the Android
  adaptive icon, LaunchScreen text "SuperApp".
- `Info.plist`: display name SuperApp, `appopay://` URL type, camera / mic / photos / Face ID strings, `ITSAppUsesNonExemptEncryption
  false`, light mode only. No push background mode / entitlement (a personal team cannot sign push; README says how to add it).
- `Podfile`: `platform :ios, '15.5'`, `use_frameworks! :linkage => :static` + `$RNFirebaseAsStaticFramework = true`, pods forced to 15.5.
- `AppDelegate.swift`: `FirebaseApp.configure()` only when `GoogleService-Info.plist` exists; `RCTLinkingManager` for deep links.
- JS: `WebAppScreen` loads `file://<MainBundleDir>/web/…` on iOS (`allowingReadAccessToURL`, `.app/web/` allowed inside);
  `qrExport.downloadQr` on iOS → share sheet. HCE / AppoDevice / QrPrint are already null-safe on iOS (unavailable / text fallback).
- **Clean copy: `D:\AppoPay-SuperApp` + `D:\AppoPay-SuperApp.zip` (15 MB)** — no `.git`, CLAUDE.md, docs, logs, APKs, release
  keystore / keystore.properties, node_modules; **every code comment stripped** (TS via the TS AST, proven token-identical to this
  repo for all 191 TS/JS files + both H5 pages' scripts; Kotlin/gradle/xml diffs are deletions only), new README with iOS steps.
  Scripts: `scratchpad/strip_comments.js`, `same_code.js`. Re-make the copy the same way after future changes.

## Loyalty XP after every payment — Moe's "Loyalty Integration (Mobile App) Option 2" (2026-11-20) — not in a release yet

User: *"moe just saying to integrate that apis so implement that"* (questions to Moe parked). `services/loyalty.ts`:
`awardXp({transactionId, amount, currency, paymentType, merchantName})` → **`POST /api/v1/loyalty/award`** (BaaS Bearer) —
fire-and-forget, never blocks a payment, one retry after 5 s on network/5xx only, skipped with no BaaS token or no transaction id;
success → toast "+N XP earned! Total: …", `tier_changed` → "🎉 Tier upgrade!" dialog, then `refreshLoyalty()` = **`GET
/api/v1/loyalty/balance`** → `session.setLoyalty` (new reducer). `portal.marketing.userLoyalty` (session load) now reads
`/loyalty/balance` first, the old `/marketing/loyalty/user/{id}` as fallback. Wired (success only):
- Send Money / card-to-card (`SamilgoTransferScreen`) → `transfer`, id = `txn_info.req_id` else `rrn`.
- Scan merchant QR (`SamilgoMerchantPayScreen`, all three paths) → `qr_payment`, id = `msgInfo.msgID` else `txn_info.req_id` else RRN.
- UnionPay H5 (`SamilgoMerchantWebScreen`) → `qr_payment`, id = `msgInfo.msgID` else RRN, amount = `trxInfo.trxAmt` (as the receipt).
- Pay QR/NFC accept approved (`SamilgoPayScreen`) → `card_payment`, id = `msgInfo.msgID` else RRN else timeStamp.
- BaaS QR pay (`PayMerchantScreen`) → `qr_payment`, BaaS transfer (`TransferAmountScreen`) → `transfer`; id = the response's
  transaction_id / transaction.id / reference / id. These **replace** the old `/gamification/track` calls there (no double XP).
- Marketplace paid order (`OrderPlaced`, `TrackOrder` with a per-screen guard) → `marketplace_purchase`, id `MKT-<order_number>`.
Daily login + KYC still go to `/gamification/track` (xpTracker). **Works only with a BaaS token** (BAAS_BRIDGE login-sync);
a Samilgo-only session awards nothing. Untested live (prod writes); not confirmed deployed on prod. Open for Moe: which Samilgo id
is the `transaction_id`, topup (no screen), referral/KYC/daily via award?, and that BaaS cannot verify a reported payment.

## Receipt Share = the picture of the receipt (2026-10-30)

Moe: *"change the receipt to the same receipt you see when you generate the transaction"* — he had received the Send Money
Share text ("Sent · USD 3,000.00 to … · Txn … · Ref …"). `PaymentReceipt` now takes `shareText` (not `onShare`) and its Share
sends a **PNG of the receipt block** (status, panel, barcode — the `shotRef` view, `collapsable={false}`) via
`utils/shareReceipt.ts` → native `QrPrint.shareView(tag, title, text)` (draws the view on white into `cache/receipts/`, shares
it through `ReceiptFileProvider` / `${applicationId}.receipts`, `res/xml/receipt_paths.xml`), **no caption** (Moe asked why text sat under the receipt — removed same day); falls back to
the text alone. All four receipts use it: Send Money, merchant QR pay, Pay (CPQRC/NFC), statement/Pre-Auth. Kotlin compiles;
not device-tested; native change → next build.

## Environments / backends (`src/config/env.ts`)

> **Auth backends: see "Moe's v7 instructions" above — `AUTH_BACKEND` is `'baas'`.** The `API_BASE_URL` /
> `SUPERAPP_BASE_URL` bullets below describe the **dormant** SEM-gateway path (still used by Add Card,
> step-up OTP, Visa Direct and UMPS/HCE, which v7 does not cover).

- `BAAS_BASE_URL` = `https://baas.appofinancial.com` (**PROD**, since 2026-09-23 — "ab sirf hum
  production use karengy for testing") — primary backend. `USE_BAAS: true` routes
  login/register/accounts/money/QR/cards/marketing/social through BaaS. **Signup here is a REAL
  customer registration + real card + real WhatsApp OTP — never create a customer yourself, hand
  number/OTP/PIN entry to the user.** UAT was `https://baas.appopay.com` (kept in
  `BAAS_BASE_URL_UAT`; prod in `BAAS_BASE_URL_PROD`).
- `API_BASE_URL` = **`''` (SEM removed, 2026-09-23 — "sirf url hatao uska")**. The legacy SEM
  gateway is no longer wired; every SEM-holding screen (device rebind, Add Card's SEM card types,
  Visa Direct step-up OTP, forgot MPIN) is left in code but falls back to its preview/error path.
  Old values: UAT `https://api.appopay.com/`, PROD `https://api.stuffrspay.com/apigateway/`.
- `PROMOTION_BASE_URL` = `https://promotions.appopay.com/` — home banners + offer tabs.
- `KYC_HOST` = `https://kyc.appopay.com` (Didit).
- **`PREVIEW_MODE: false` since 2026-09-26** (user: "preview hatado", after the Forgot PIN v2.0 build) —
  `ALLOW_PREVIEW = __DEV__ || PREVIEW_MODE`, so release builds have **no** preview paths any more:
  no test OTP `123456`, no KYC skip, no "continuing with the test code" alerts; every backend
  failure now shows the server's error and stops. Debug builds (`__DEV__`) keep the preview paths.
  Flip it back to `true` only if the user asks for a walkable demo build again.
- No test creds for BaaS are on file — don't assume any exist.

**UAT is known-incomplete** — don't spend time re-diagnosing these, they're already documented:
payment-link page → "Invoice not found or expired"; `/mobile/qr/pay` → 500 (`column "currency"
of relation transactions does not exist`); `/mobile/marketplace/categories` → 500;
`/appo-qr/parse|pay` → 404; no merchants/stores endpoint beyond merchant 1 ("Marhaba"); products
have no images; VAS lists return 0 offers; offer pause/delete not deployed. The app must degrade
honestly (pending-payment wording, bundled fallback photos/profiles) rather than fake success.

**Rule with teeth:** any checkout/payment path that only *prepares* a server-side pending context
(e.g. AppO Social's QR checkout, `prepareCheckout`) must never be presented to the user as a paid
success — only as pending/awaiting confirmation.

## Data-safety rule

Never run write/delete/redeem calls against shared UAT data without the user's explicit OK first
(read-only exploration is fine). The one exception already granted: creating marketplace test
orders (`MKT-MU4X2U71U0J6`, `MKT-MU4ZIU2Z4IDH`) — that approval does not extend to new write ops.

Never send the user's email (`a.rehman.mblk@gmail.com`) to any unrelated service — header, URL,
or payload — unless explicitly asked. It's only for authorship/attribution inside this session.

## Design tokens (`src/theme/`)

- Screen background: `#F6F7FB`. White cards at `radii.xxl`/`radii.xl` with `shadow.card`.
- `colors.primary` = `#0062FF` for active items. NAVY = `#0A1E5A`. BLUE (`#1E6BFF`) is used on
  Home/AppO Social specifically.
- **Back = `components/BackButton.tsx`, everywhere** (2026-10-06, user: "sary screen per back jane ka arrow laga achaa
  sa"): 42 dp white disc, hairline border + soft shadow, navy arrow with a shaft (`Icon 'back'` glyph redrawn);
  `onPhoto` over hero images, `dark` over camera/navy; no `onPress` = goBack, else Home. 38 screens + `SignupHeader`
  use it; receipts / Order Placed got one (→ Home / Marketplace), Scan QR's close ✕ became it. Never hand-roll a
  back button again. 60–64dp header bars.
- `spacing`: xxs 2, xs 4, sm 6, s 8, ms 10, m 12, ml 14, **base 16**, **lg 18** (there is no
  `spacing.l` — a common typo), xl 20, xxl 24, xxxl 28, huge 32, giant 40, giant2 48.
- `radii`: xs 6, sm 8, md 10, lg 12, xl 16, chip 18, xxl 20, card 22, cta 24, ctaPill 28, full 999.

## Fabric / RN 0.87 gotchas

- An `Image` with percentage width + `aspectRatio`, or absolute positioning without explicit
  pixel width/height, renders at the wrong size under Fabric. **Always give explicit pixel
  `width`/`height`** for hero/product images (see `StoreScreen.tsx`, `ProductScreen.tsx`).
- `StyleSheet.absoluteFillObject` does not exist in these RN 0.87 types — use explicit
  `{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }`.
- `ListHeaderComponent` must never return `null` — return a `View` with a zero-height style, or
  FlatList/Fabric misbehaves.
- Android image perf: `resizeMethod="resize"` + `fadeDuration: 0`.

## Performance patterns already in use

- `React.memo` per list row; narrow `useAppSelector` slices (avoid re-rendering on unrelated
  state).
- FlatList tuning: `removeClippedSubviews`, `initialNumToRender`, `maxToRenderPerBatch`,
  `windowSize`.
- Bottom-tab content is kept mounted behind `display: 'none'` rather than unmounted (AppO Social's
  internal tabs do this too — see `SocialScreen.tsx`).

## Project structure

```
src/
  api/            baas.ts, endpoints.ts, envelope.ts, httpClient.ts, types.ts — low-level BaaS client
  services/       authService, baas, catalog (live countries/banks/currencies), gamification, marketplace,
                  marketplaceData, myOrders, portalApi, portalAuth, push, social, stepUp, xpTracker
  store/          Redux Toolkit slices: auth, cart, discover, session, signup + index.ts (root store,
                  debounced AsyncStorage persistence)
  screens/
    auth/         Onboarding, AuthHub, Login, PhoneEntry, Otp, CreatePin, ForgotPin,
                   KycDocType/Ready/Verifying/WebView, SignupDetails
    app/           Home(+HomeSections), Profile, Account, Cards/CardDetail/GetCard, OpenAccount,
                   Pay/ScanQr/PayCode/PayMerchant/PayReceipt, SendMoney/TransferAmount/TransferReceipt,
                   Cash, VisaDirect, Invoices, WhatsAppBanking, B2B, TwoFactor, Notifications,
                   Transactions, Rewards (VAS), Lifestyle, OfferScreens, Terms,
                   Marketplace/Store/Product/Cart/Checkout/OrderPlaced/TrackOrder,
                   MarketCategory
    social/        SocialScreen (host + bottom bar) + DiscoverTab/MerchantsTab/CollectionTab/
                   ProfileTab/MerchantScreen + ui.tsx (shared building blocks)
  navigation/      AuthNavigator, MainTabsNavigator, RootNavigator, types.ts (param lists)
  components/      Icon, Avatar, BankCard, CountryPicker, CurrencyFlag, PrimaryButton, InputRow,
                   AmountInput, OtpBoxes, RadioRow, ResultDialog, SignupHeader, WalletLogo,
                   GradientBg, LangChip, AppIcon, market.tsx, ui.tsx
  data/            countries, currencyFlags, discover (Social catalogue/merchants/promos), services
                   (45-item catalogue), transfer
  assets/          images/ (incl. images/services/*.jpg — real per-category photos), flags, fonts,
                   wallets, banks.ts, home.ts, services.ts, vas.ts, flags.ts, index.ts
  theme/           colors, spacing, typography, index.ts
  utils/           device, emvQr, format, qrExport, validators, whatsapp
  config/          env.ts
  security/        (device/pin/session guards)
docs/              dated build logs, 01…15 — read before re-deriving flow history
```

Bottom tabs (`AppTabParamList`): **Home · Profile · Pay · VAS · Lifestyle**.
Root stack (`AppStackParamList`) carries everything opened *from* a tab: Account, Marketplace +
its shopping flow (Store→Product→Cart→Checkout→OrderPlaced→TrackOrder), **Social** (AppO Social,
param `tab?: 'discover'|'merchants'|'collection'|'profile'`) + **Merchant**, VAS detail screens
(Cashback/Discounts/Coupons/Offers/Loyalty), Cards/CardDetail/GetCard/OpenAccount, money features
(Cash, VisaDirect, Invoices, WhatsAppBanking, B2B, SendMoney/TransferAmount/TransferReceipt),
QR/Pay (ScanQr, PayCode, PayMerchant, PayReceipt), Transactions, Notifications, Terms, TwoFactor,
MarketCategory.

## AppO Social + Marketplace as H5 (WebView) — 2026-09-27, current entry point

Client decision (Moe, 2026-09-26 late: "marketplace and social should be H5 — web pages loaded from
the server, the app should only call APIs for data"; the user: "social app aur marketplace ka webview
bana k wo web per point ho"). The app now opens both as web pages in `screens/app/WebAppScreen.tsx`:

- **Which is which (2026-09-27 evening, user: "marketplace ka design app wala hi rakhna"):**
  `USE_WEB_SOCIAL: true` — AppO Social is the H5 page; **`USE_WEB_MARKETPLACE: false` — Marketplace,
  Store, Product, MarketCategory stay native.** The Social page's shop links (category tiles, the
  Travel promo, live merchant cards, Profile → "Marketplace orders") reach the native screens through
  the bridge (`goMarket()` → `navigate('MarketCategory' | 'Store' | 'Marketplace')`, the same
  `CATEGORY_SERVICE` mapping as the native Discover); standalone in a browser they fall back to the
  web marketplace page, which stays in `web/` for Moe.
- **Routing:** `RootNavigator` registers `WebAppScreen` under the existing route names — `Social`,
  `Merchant` (when `ENV.USE_WEB_SOCIAL`) and `Marketplace`, `Store`, `Product`, `MarketCategory`
  (when `ENV.USE_WEB_MARKETPLACE`) — so every `navigate()` call site, Home tile and `appopay://` deep
  link keeps working unchanged; the route params become query params (`tab`, `post`, `merchant`,
  `product`, `category`) on `ENV.SOCIAL_WEB_URL` / `ENV.MARKETPLACE_WEB_URL`
  (`https://baas.appofinancial.com/social/` and `/marketplace/`, `?embedded=1&platform=android&app=`).
  `Cart`, `Checkout`, `OrderPlaced`, `TrackOrder` stay native (TrackOrder is still the push/deep-link
  target for orders). **Both native implementations are untouched and still in the tree** — flip the
  two flags in `env.ts` to go back.
- **Session handover:** `injectedJavaScriptBeforeContentLoaded` (main frame only) writes `cp_token`,
  `appo_token`, `cp_refresh_token`, `cp_user` to the page's localStorage and defines `window.AppO`
  (token, refreshToken, user, platform, app, `post/scan/close/navigate/openUrl/share/setTitle/
  requestToken`). Only the BaaS hosts load inside the WebView (`onShouldStartLoadWithRequest`);
  anything else opens outside, so the token never reaches a third-party page.
- **Bridge (page → app, `onMessage`):** `scan` → `ScanQr`; `navigate` → whitelisted native routes
  (`NATIVE_ROUTES`); `close`; `openUrl` (https/whatsapp/tel/mailto); `share`; `title`; `token` → replies
  `window.AppO.onToken(token)`. Contract for Moe's web team: `docs/17-webview-h5-bridge-for-moe.md`.
- **UX:** app-design header (44 dp round back · title · ↻), loading overlay, hardware back = page
  history first, pull-to-refresh, no popups, camera permission granted for getUserMedia. A main-frame
  4xx/5xx or load error shows an honest card ("Couldn't load AppO Social — The server answered 404.
  This page is not available right now" + Try again / Go back) instead of a blank WebView — which is
  what customers will see **today**, because the pages do not exist yet: prod `/social/` serves raw
  Vite source (`/src/main.jsx`, cannot run in a browser) and `/marketplace` is 404. Moe owns the pages.
- **Social page = pixel replica of the client's Discover mock (2026-09-27, user: "full copy kro
  replicate karo isko").** The golden rule's exception applies — he asked for a replica, so
  `web/social/index.html` follows the mock element for element: white sticky app bar with the real
  **AppO Financial logo** (`web/img/logo.webp`, from `assets/images/financial_logo.webp`), a country
  select showing the country **name**, a bell and the customer's initial avatar; pill search +
  blue rounded-square QR button; hero banner; For You / Following / Saved / Nearby underline tabs;
  **Explore by Category** as a horizontal row of 7 pastel squares with **inline SVG line icons**
  (no emoji) + "See all ›"; the three pastel promo cards with the mock's illustrations; **Offers
  Near You** cards with a heart top-right, a coloured badge bottom-left, name, "kind · city",
  ★ rating (review count) and a pin + distance; a **white** "Local Merchants. Global Opportunities."
  banner with a blue "Join Now ›"; bottom nav **Discover · Your Merchant · Scan & Pay (raised) ·
  Wallet · Profile**. All icons are inline SVG in an `ICON` map, painted into `<i data-i="name">`
  placeholders. Because the page now draws the mock's own app bar, `WebAppScreen` **hides the native
  header for the `Social` route** (`ownChrome`), so there is one bar, not two — hardware back closes
  the screen. Honest-data notes: the bell badge is only shown from a real unread count in
  `/push/history/:user_id` (the mock's "3" is not hardcoded), and the card heart is a real follow for
  an AppO Social merchant, a device-local favourite (`appo_web_favs`) for marketplace/preview ones.
  Wallet → native `Account`, bell → `Notifications`, QR/Scan & Pay → native camera, category tiles and
  store cards → native `MarketCategory`/`Store` (Marketplace stayed native).
- Size: this does not make the APK smaller (native libs / images dominate; Social + Marketplace code
  is ≈ 0.3 MB of the bundle) — it was done as the client's product decision, not for size.
- **The pages themselves (2026-09-27, user: "html isnt working where is the design"):** built in
  `web/` — `web/social/index.html`, `web/marketplace/index.html`, `web/img/*.webp` (0.8 MB, made by
  `scratchpad/web_assets.py` from `src/assets/images`). Vanilla HTML/CSS/JS, no build step, the app's
  tokens (bg `#F6F8FC`/`#F6F7FB`, primary `#0062FF`, navy `#0A1E5A`, 20 px cards, pill CTAs).
  **Social** mirrors the native Discover: search + country chip + QR → the client's hero banner →
  underline tabs For You / Following / Saved / Nearby → category tiles → the three pastel promo cards
  with the mock's illustrations → "Offers Near You" (live marketplace stores + `/social/merchants` +
  the bundled preview merchants of the country) → Join AppO banner → feed (`/social/feed`, 2-col post
  cards, save/follow via API, like device-local and labelled so) → bottom bar Discover · Merchants ·
  Scan & Pay (bridge) · Collection · Profile; post sheet (activate offer, Scan & Pay, share, report),
  merchant sheet (posts, storefront, WhatsApp), country sheet (`/countries`). **Marketplace** mirrors
  the native flow: search, cashback wallet card, root-category chips, Featured grid, Stores list
  (`storesFrom` logic re-implemented, Marhaba profile), store view (cover, facts, Deals from
  coupons/discounts, section chips, product grid with +), product sheet, cart (localStorage, one
  store per cart), delivery/pickup + address, payment method (cash / visa / unionpay / appo_wallet →
  same `payment_method` values as native), ITBMS 7 %, `POST /marketplace/orders` then
  `orders/:id/payment-link` for non-cash, honest "Payment pending" done state, My Orders → native
  `TrackOrder` via the bridge. Both read the token from `window.AppO` / `localStorage.cp_token`
  and show an honest "session not available" card without one. `ENV.WEB_MODE: 'bundled'` →
  `file:///android_asset/web/…` (gradle `copyWebPages` task copies `web/` into assets on every
  build; `allowFileAccess*` + `allowUniversalAccessFromFileURLs` on the WebView; the API's
  `Access-Control-Allow-Origin: *` lets the file page call it); `'remote'` → Moe hosts the same
  folder on BaaS. Render-checked in the phone's Chrome via a local server (`python -m http.server
  8090` in `web/` + `adb reverse tcp:8090 tcp:8090` → `http://localhost:8090/social/index.html?embedded=1`)
  — the quickest way to iterate on the pages without a build.

## AppO Social (v2 — current)

Rebuilt from scratch as a merchant-discovery mini app (explicitly **not** an Instagram clone —
that was v1 and was rejected: "ab aisa nahi hoga ab jo hai apposocial ka design yeh image daikho
aisa hoga"). Bottom bar: **Discover · Your Merchants · Scan & Pay (raised) · Collection ·
Profile**, panes kept mounted via `display: 'none'` for instant tab switches.

Backed by `src/services/social.ts`, a real client over `GET /api/v1/social/feed?mode=for-you|
following|saved`, plus `post(id)`, `setSaved`, `setFollowing`, `activateOffer(postId, offerId)`,
`report(postId, reason)`, `capabilities()`, `prepareCheckout(postId, qty, idempotencyKey)`,
`newIdempotencyKey()`, `offerSummary`. Types: `SocialPost`, `SocialCapabilities`,
`SocialCheckout`. Shared UI in `src/screens/social/ui.tsx`: `BrandHeader` (with country-picker
modal), `SearchBar`, `SectionHead`, `CategoryTile`, `PromoCard`, `MerchantCard`, `MerchantRow`,
`PostPhoto`, `PostRow`, `Empty`, `useCardWidth`, `SOCIAL_BAR_H` (62), `SOCIAL_BG`
(`#F6F8FC`), `BLUE`, `NAVY`, `fast` — plus the feed blocks added 2026-09-23: `Segmented` (pill
tabs), `FollowPill`, `MerchantBubble`, `PostSkeleton`, `SpotlightCard`, `priceLabel`, and the
rewritten `PostCard` (styles in a second `feed` StyleSheet at the end of the file).

**Discover feed (re-laid out 2026-09-25 after the client's Discover mock, `DiscoverTab.tsx`)** — top
to bottom: `BrandHeader` → `SearchBar` (+QR) → the client's `social_hero.png` banner (**must stay
exactly as is** — "social ka banner same hona hai") → `Segmented` as **underline tabs** For You /
Following / Saved / **Nearby** → "Explore by Category" (`CategoryTile`: pastel square + label, from
`CATEGORIES` minus `more`; food/travel/supermarkets/health/entertainment open `MarketCategory` via
`CATEGORY_SERVICE`, the rest open `Marketplace`) → the three `PROMOS` as pastel `PromoCard`s, built
**same-to-same as the client's mock** at his explicit request ("same to same bana yar"): 112 dp tall,
~170 dp wide (mock size; 2 + a peek on a phone), the mock's exact pastels (`#FDE2FA` / `#DAFEF4` /
`#CFF2FD`), two-line bold upper-case title in the accent colour, a small pitch, a white pill CTA, and
the mock's **own illustrations** on the right half — `assets/images/promo/{offers,travel,cashback}.png`
were cut out of the mock (`scratchpad/promo_fix2.py`, 3× LANCZOS, the mock's stray text/pill
fragments painted over in the pastel) with an SVG pastel→transparent fade on their left edge so there
is no seam. Real photos in that slot looked heavy and were rejected twice ("ugly") — keep the
illustrations. Order Offers · Travel · Cashback → "Offers Near You"
(`MerchantCard`: badge on the photo, ★ rating + distance; data = `liveMerchants(stores)` from the
live marketplace catalogue first, then the bundled `MERCHANTS` of the country — the API has no
distance filter, so "near" means "in your country"; a live store opens `Store`, a catalogue merchant
opens the Merchants tab) → the "Join AppO" merchant banner (`${BAAS_BASE_URL}/merchant`, 200 on
prod) → the feed. **Nearby** shows the same near-you merchants as a 2-col grid instead of posts (no
feed request). The 2026-09-23 stories row (`MerchantBubble`) and its client-side merchant filter
were removed from Discover in this pass — the directory lives on the Merchants tab.
Previous (2026-09-23) order, kept for history: … → `Segmented` For You / Following / Saved → "Merchants" stories row from
`social.merchants({ country })` (hidden when empty/failed; tapping a bubble narrows the *loaded*
feed on the client by `merchant.id`, there is no server-side merchant filter) → `PROMOS` → section
head with a post count → first post as a full-width `SpotlightCard` — a classic post: merchant
header (avatar · name · flag+country · Follow pill) → photo (bookmark, offer chip) → title + price
→ caption → Like · Comment · Share (the first cut put the text over a dark scrim with a "Spotlight"
tag; the user called it ugly, so it was rebuilt this way) — the rest as a two-column `PostCard`
grid → next page auto-loads near
the bottom (`onScroll`, `moreBusy` ref guard) with "Load more" as the fallback → `PostSkeleton`
while loading. All API wiring (`feed` modes/search/page, `setSaved`, `setFollowing`, refresh) is
unchanged; follow state is mirrored into the merchants row. A page-1 load failure shows the error
state; a failed follow/save/next-page shows an amber `actionError` banner and keeps the posts.
`PromoCard` was restyled the same day for the same reason: photo full-bleed, navy `Scrim` from the
left, white Title-Case title, coloured eyebrow tag, white pill CTA (no more pastel block with a
hard-cut photo).

**Like & Comment (2026-09-23, design-first, device-only).** The user asked for like + comment on
posts ("just do design for now"). The Social API has **no** like/comment endpoints — checked live:
the post object has no such fields and `GET /social/posts/:id/{likes,comments,reactions}` are 404.
So `EngageRow` (cards) and the Like/Comment/Share row + "Comments" section on `MerchantScreen`
work off `discoverSlice` (`likes[]`, `comments{postId: PostComment[]}`, persisted in
`appo_discover_v1`), show **only the customer's own state** (Liked / their own comments, never an
invented count), and say so on screen ("stay on this phone for now"). Card Comment → `Merchant`
with `{ comments: true }`, which scrolls to the section and focuses the input. The full-width feed
post also carries an inline `CommentBox` (Facebook-style: "You liked this · N comments", the last
two own comments, "View all", a write box with the customer's initial from `session.user.full_name`).
Verified on the SM-A042F 2026-09-23: Like persists across relaunch, a comment posts and shows.
When Moe adds the endpoints, swap the reducers for API calls; nothing else should need to change. `discoverSlice.sync`
is bumped after a follow/save (Discover, post screen) so the mounted Merchants/Collection panes
refetch and Discover silently reloads page 1.

**Social's country is derived from the customer, never hardcoded.** Every Social list is filtered
server-side by `country`, so a wrong default shows a completely empty app to a real customer. The
slice used to start at `'CR'` while the test account and the only UAT merchant (Marhaba) are `'PA'`
— `/social/merchants?country=CR` returns 0 items, which is why "Your Merchants" looked broken when
the endpoint was in fact fine. `countryFromPhone()` (`data/discover.ts`) maps the signed-in
customer's dial code (`506→CR`, `507→PA`, `51→PE`) and `SocialScreen` dispatches `adoptCountry` on
mount; the fallback is `'PA'`, matching `DEFAULT_COUNTRY`. Once the customer picks a country from
the header the slice sets `chosen: true` (persisted) and `adoptCountry` stops overriding it.

Country/merchant catalogue lives in `src/data/discover.ts` (COUNTRIES: CR/PA/PE with flags,
CATEGORIES, PROMOS, `Merchant` type, `MERCHANTS` preview catalogue, `liveMerchants(stores,
country)`, `BADGE_TONES`). Follow/save state persists via `src/store/discoverSlice.ts`
(`{ country, follows[], saved[], loaded }`, AsyncStorage key `appo_discover_v1`, debounced write
like the root store).

**Never** label the Scan & Pay / QR checkout result as a completed payment — `prepareCheckout`
only stages a server-authoritative pending context; show pending/awaiting-confirmation state only.

`activateOffer` returns `{ replayed, redeemed, status }` (201 = first activation, 200 + `replayed`
= already activated, both success) and throws `SocialError` with the brief's codes
(`OFFER_COUNTRY_MISMATCH`, `OFFER_NOT_ELIGIBLE` → post is reloaded, `ACTIVATION_UNAVAILABLE`, …).
`social.storefront(merchantId)` (`GET /social/merchants/:id/storefront`, Branding CMS) feeds an
optional section on `MerchantScreen`; it is not deployed on UAT yet, so failures hide the section.

UAT status **2026-09-22** (test account `+507 6351 6303`). The whole `/api/v1/social/*` router 404'd
for a day — it was never mounted in `server.js`, only in the dev-server — and the client remounted
it, adding two new routes at the same time. Verified live:

- `GET /social/capabilities` → `stage:"discovery-pilot"`, `actorRole:"customer"`,
  **`offerActivationEnabled:true`**, **`globalQrCheckoutEnabled:true`**, `checkoutEnabled:false`,
  `paymentConfirmationEnabled:false`, `mediaHosts:["images.unsplash.com"]`. Offer activation and
  the QR checkout path are therefore now live; the result must still be shown as pending, since
  `paymentConfirmationEnabled` is false.
- `GET /social/feed` (all three modes) → 200, `items: []` — no merchant has published yet.
- **`GET /social/merchants`** (new) → Marhaba Restaurant, `postCount: 0`. `social.merchants()` wraps
  it and `MerchantsTab` is built on it, **not** on the feed, so the tab is populated and a merchant
  can be followed before it has ever posted. `GET /social/posts` (new) is 200/empty.
- `GET /social/merchants/:id/storefront` → **200 since the `cleanup-uat-v7` image**. Returns
  `{ merchant, profile, branches[], banners[], products[] }`; Marhaba has 4 real branches. The
  field names are **not** what the first implementation guessed: `storeTitle`, `storeDescription`,
  `contactWhatsapp`, `branchName`, `branchCode` — use the readers `storeTitle()`, `storeDescription()`,
  `storeWhatsapp()`, `branchName()`, `branchCode()` exported from `services/social.ts`.
  `openingHours` is an **object** (`{}` when unset), not a string — rendering it directly printed
  `Hours: [object Object]`, so `Storefront` only shows it when it is a string.
- `GET /social/merchants/:id` does **not** exist (404) — there is no single-merchant endpoint, and
  the `Merchant` route takes a **post** id, so a merchant with no posts is not pressable.
- Auth **is** enforced here: every social route answers `401 {"error":"No token"}` without a Bearer.

### Publishing a test post (done once, 2026-09-22 — the feed is no longer empty)

UAT test accounts are in `D:\AppO-Docs\Abdur_UAT_Handoff_Sept22.pdf` §7 (customer / merchant
`marhaba@appopay.com` / super admin). Don't paste the passwords into chat or files.

The loop is **merchant creates → super admin approves → merchant publishes**, and two payload
shapes are in no document — they were found by trial:

1. `POST /social/studio/posts` `{ productId: "18", caption, mediaUrl }` + **`Idempotency-Key` header**
   (required, else `IDEMPOTENCY_KEY_REQUIRED`). `productId` must be a **string** (`INVALID_PRODUCT`
   for a number). `mediaUrl` host must be in `capabilities.mediaHosts` (`images.unsplash.com`), else
   `MEDIA_HOST_NOT_APPROVED`.
2. `POST /social/admin/posts/:id/review` `{ decision: "approved", reason }` — **`"approved"`, not
   `"approve"`**; anything else is `INVALID_REVIEW`. Merchant tokens get `403 MODERATOR_REQUIRED`.
3. `PUT /social/studio/posts/:id/publication` `{ published: true }`.

Live post: `065b143a-925f-4bbe-8382-61397d184a41` (Chicken Shawarma Plate, $9.50). A stray
`a2315807-…` ("Test caption for UAT") is left **pending**, so no customer sees it.

**Known broken:** including `offerId` in the create body returns **`503 SOCIAL_UNAVAILABLE`**; the
identical request without it returns 201. So a post cannot carry an offer, and the customer-side
**offer activation flow still cannot be exercised** even though `capabilities.offerActivationEnabled`
is `true`. Reported to the client.

The feed item shape matches `SocialPost` exactly and adds a per-post `checkoutEnabled` flag.

## Live catalogue — static data shifted to the APIs (2026-09-25)

`src/services/catalog.ts` reads the platform's reference lists live and caches them (memory +
AsyncStorage `appo_catalog_{countries,banks,currencies}_v1`; bundled fallback only until the first
successful fetch). All three endpoints are public on prod. `prefetchCatalog()` runs once from
`RootNavigator` so the sync readers are warm before any picker opens.

- **Operating countries** `GET /api/v1/countries` (10: PA PE SV CR US MX CO BR AR NI, with
  `currency` + `dial_code`) → `useCountries()` / `operatingCountry()` / `operatingCountryFromPhone()`.
  Used by AddCard's "Bank country" chips, B2B Border Trade from/to (China kept as an extra corridor),
  and AppO Social's header country sheet; `data/discover.ts` `countryByCode` / `countryFromPhone`
  consult the live list first, so a +52 customer lands on MX instead of the PA fallback. **The API's
  `flag` field is ignored** — it is wrong for Panama (Palestine flag); flags are derived from the ISO
  code. Reported to Moe.
- **Partner banks** `GET /api/v1/institutions` (58, `country` on each) → `useBanks(country)`.
  AddCard's bank tab now picks the bank from chips (logo from `assets/banks.ts` when we have one)
  with an "Other bank" free-text escape; `bank_name` sent to `/wa-pay/bank-accounts/link` is
  unchanged. `OpenAccountScreen` reads the same cache via `useBanks()`; its old `code !== 'PA'`
  drop (Panama had no banks on 2026-09-18) is gone — prod lists 8 PA banks now. Bank **logos** are
  the only bundled part (`assets/banks.ts`, 7 PNGs keyed by institution code; the API has no logo).
  **Open an Account no longer shows the institution list (user 2026-10-05: "remove this list")** — Country →
  Account Type → deposit → Open Account; the country's first partner institution is picked silently because
  `POST /institutions/{code}/open-account` needs a code. The "No institutions available" line stays.
  **No bank list — AppO only (Moe 2026-11-03: "no list of the bank, only AppO bank, only the logo of AppO … they already
  removed it").** A list restored the same day by mistake was taken out again. The screen shows ONE fixed "AppO Financial"
  card (AppO logo + the partner's currency); the partner code is still picked silently — Peru → **`ligope` (Ligo.pe)**, other
  countries their first partner. **Never show the partner banks again.** With no BaaS token (a Mobile PIN / Samilgo session) Submit says
  it is "being connected" instead of firing a call that can only 401 — it needs the BaaS↔Samilgo exchange.
- **Currencies** `GET /api/v1/marketplace/currencies` (active: USD EUR PAB PEN CNY; USD moved first)
  → `useCurrencies().codes` in `InvoicesScreen` and `B2BScreen` (were a fixed USD/PEN/BRL).

**Deliberately still bundled:** the phone-number country picker (`data/countries.ts`, ~240 dial
codes — a customer may register from anywhere), `GetCardScreen`'s `VISA_CURRENCIES` (the Visa
programs' own issuing currencies from the Visa doc, not the marketplace table), the 45-item services
catalogue and Home/Lifestyle tiles (no public endpoint yet — `/acquiring/services` and
`/marketing/banners` need a Bearer and their shapes are unconfirmed), Social `CATEGORIES`/`PROMOS`.

## Auth coverage

Checked 2026-09-22 with and without a token: `/accounts`, `/transactions`, `/cards`,
`/acquiring/services`, all `/social/*` and — after the client's fix the same day — all
`/marketing/*` return **401 without a Bearer** and 200 with one. Public catalogues stay open by
design: `/marketplace/categories`, `/institutions`, `/qr/types`, health/status.

**Sign-in route (2026-09-23):** the legacy `POST /api/login` is **gone** from UAT since the
`cleanup-uat-v7` image (404 `Cannot POST /api/login`) — the e-mail login on device failed with
"Request failed (404)" because of it. Both `portal.login` (e-mail) and `portal.loginWithPhone` now
post to **`/api/v1/auth/login`** (`{ email, password }` / `{ phone, password }`), which is what the
Sept-22 handoff §7 names; the UAT customer test account there is e-mail based. Don't reintroduce
`/api/login`.

Still open: `GET /marketing/loyalty` returns **program-level totals** (`members`, `points_issued`,
`points_redeemed`, `rewards_issued`) to any valid token rather than the caller's own loyalty. The
client says scoping it to `req.user.id` is a data-model change in the marketing module and will do
it if asked. Until then, do not present those numbers as the customer's own — `RewardsScreen` reads
per-user loyalty from `/marketing/loyalty/user/{id}`.

## Complete API doc v3.0 (`Abdulrahman_Complete_API_Documentation.pdf`, 102 endpoints) — 2026-09-23

Working through it **section by section**, customer-facing endpoints only (studio/admin/POS/
accounting/inventory/SecurePay are merchant-side). **Prod enforces a Bearer on every `/social/*`
route** (`401 {"error":"No token"}`), even ones the doc marks "Auth: No" — so authed sections can
only be tested live after a real sign-in.

- **Sign-in is now `/signup/login-sync`** `{ phone (bare local), country_code ("+507"), pin }` →
  BaaS token + refresh + Samilgo-synced user. `portal.signup.loginSync` → `portalAuth.signInWithPin`
  → `authSlice.signInWithPin`. LoginScreen phone mode = mobile + **6-digit PIN**; e-mail mode still
  uses `/auth/login` with a password. Verified deployed on prod: for `63516303` it answers
  `401 "PIN not set. Please reset your PIN."` — the doc has **no reset-PIN endpoint** (asked Moe;
  the old Forgot PIN is SEM and dead). A fresh signup's `create-pin` sets the PIN.
- Added wrappers (code only, live test pending a token): `social.posts({merchantId,page,limit})`,
  GEO (`lat/lng/radius/limit`) on `social.merchants`, `checkoutStatus(id)` (`GET /social/checkouts/:id`),
  GEO + paging on `marketplace.products`, and `productsForBranch`, `categoriesTree`, `orders`,
  `paymentStatus`, `vendor`, `discounts`, `coupons`, `validateCoupon`, `cashback`, `currencies`.
- `services/gamification.ts` — `badges`, `profile`, `leaderboard`, `track`, `redeem` + the doc's
  TIERS / THRESHOLDS / XP_RULES / REDEEM_RATES. Verified public on prod: `badges` →
  `{tiers:[{name,level}], thresholds, reward_thresholds}` (thresholds match §3.2), `leaderboard` →
  `{leaderboard: []}`, `marketplace/currencies` and `categories/tree` → 200.
- **Live read pass with a real prod token (2026-09-24, new KYC-pending customer):** every customer
  GET answered. Prod has **no social merchants and no posts yet** (merchants/posts/feed all
  `items: []`), so storefront / post-by-id / follow / save / activate / checkout cannot be exercised.
  Marketplace has data (merchant 1, 23 categories, products, 1 coupon `WELCOME10`, 3 delivery
  services, 5 currencies). Verified shapes that differ from a naive guess: `vendors/:id` →
  `{vendors: [...]}` (a list); `cashback/:phone` → `{wallet:{balance,total_earned,total_used}}`;
  gamification `profile` → `{xp:{total,daily}, badges:[], streak:{current,longest,freezes},
  available_rewards:[], vip:{is_vip}}` with **no per-category counts**; `coupons/validate` answers
  200 `{success:false, error:"Invalid coupon code"}`; `signup/status` → `otp_channel:"whatsapp"`;
  `kyc-status` is 404 "No KYC session found" before a session exists. `/checkout-api/qr/status/:id`
  is **not mounted** on prod (Express "Cannot GET").
- **Full doc verification on prod (2026-09-24, customer token, `scratchpad/verify_doc.py`)** — writes
  were only sent to non-existent ids; anything that could create real data was skipped.
  - **Social enforces roles** (studio → `403 MERCHANT_REQUIRED`, admin → `403 MODERATOR_REQUIRED`).
  - **Marketplace / SecurePay / gamification do not.** With a *customer* token: `DELETE
    /marketplace/categories/:id` → `200 {deleted:true}`, `PUT`/`DELETE /marketplace/products/:id` →
    `200 {success:true}` (no role *or* existence check), `PUT /orders/:id/status` reaches the DB
    (500 FK error), `accounting`, `reports/sales|inventory|profit`, `inventory`, `merchant/:id/dashboard`
    all 200, `GET /securepay-extras/paylinks` lists every pay link, `paylinks/:id/cancel` reaches the
    lookup, `GET /gamification/settings` is readable, `profile?user_id=<anyone>` is readable, and
    `/track` writes XP for any `user_id` with no auth. Several 500s leak Postgres messages. Reported
    to the user for Moe — nothing was changed (products 15 / categories 23 before and after).
  - **Not mounted on prod:** `reports/bestsellers/:id`, `/checkout-api/qr/resolve/:id`,
    `/checkout-api/qr/status/:id`. `/checkout.html`, `/pay/:id`, `/customer-portal` pages serve 200.
  - Social `merchants/:id/storefront` wants the social merchant's UUID (`1` → `400 INVALID_ID`);
    marketplace merchant ids are not social ids.
  - App side: in UI — capabilities, merchants, storefront, feed, post, follow, save, activate,
    checkout (prepare), report, categories, products, product, create order, order, payment-link,
    delivery services, gamification badges/profile/leaderboard/redeem, XP `track` (xpTracker), whole
    signup incl. login-sync. **Wrapper only, no screen:** posts list, checkout status, categories
    tree, products by branch, vendors, discounts, coupons list, marketplace coupon validate, cashback,
    orders list, payment status, currencies, GEO params. **Not written:** `branding/media/:id`,
    SecurePay pay-by-link (`paylinks/:id`, `/pay`). **Body differs from doc:** orders (snake_case,
    no `couponCode`), social checkout (no `variantId`), request-card (`product_id` vs `card_type`).
- **Wrapper→screen wiring (2026-09-24):** `StoreScreen` now shows the store's active coupons +
  discounts as a "Deals" strip (`marketplace.coupons`/`discounts`, `dealLabel()` formats % / $ off +
  min-purchase); `MarketplaceScreen` shows the customer's marketplace cashback balance card
  (`marketplace.cashback(phone)` → `{wallet:{balance}}`, only when > 0). Both read-only. Type-checks;
  on-device visual confirm still pending (emulator ran out of RAM during the reload). Still
  wrapper-only (no clear home / need native or server work): posts list, checkout status, categories
  tree, products by branch, vendors, orders list, payment status, currencies, GEO (needs a location
  lib), marketplace coupon-at-checkout (order body has no `couponCode` per doc — needs server).
- Social errors are objects (`{error:{code:"CHECKOUT_NOT_FOUND"}}`); `api/baas.ts` `errText()` now
  turns them into words instead of "[object Object]".
- **AppO Rewards screens** (`screens/app/GamificationScreens.tsx`, routes `Achievements` /
  `Leaderboard`, deep links `appopay://rewards|leaderboard`, Profile → "AppO Rewards"). A category
  missing from the server's `badges` list is shown as "Not earned yet"; progress bars only appear
  when a count exists (today only streaks). Redeem asks cash vs merchandise before the write.

## Token refresh (added by the client 2026-09-22, verified on UAT)

`POST /api/v1/auth/login` now returns `{ success, token, refresh_token, expires_in, user }` —
**access token 7 days** (`expires_in: 604800`), **refresh token 30 days**. `POST /api/v1/auth/refresh`
`{ refresh_token }` → `{ token, refresh_token, expires_in }`; the refresh token is **rotated** on
every call. An invalid refresh token is 401, and an access token used as a refresh token is 401
(the server type-checks it).

App side, all in `src/api/baas.ts`:
- `baasToken` stores both (`cp_token`, `cp_refresh_token`). `set(t)` with one argument leaves the
  refresh token alone; `set(null)` clears both.
- `run()` catches a 401 on a call that used the stored token, calls `refreshSession()` **once**, and
  replays the original request; only if that fails is the session dropped. `retried` guards against
  a loop, and `NO_REFRESH` keeps login/register/refresh itself out of the path.
- `refreshing` is a single-flight promise — concurrent 401s await the same refresh instead of each
  spending the (rotated) refresh token and invalidating one another.
- `refreshSession` uses a **bare axios call**, not `baas.post`, so it cannot recurse into `run()`.
- `portalAuth.finishLogin` threads `refresh_token` through both sign-in paths, and `Pending2fa`
  carries it so it survives the 2FA step. `restore()` returns `baasToken.get()`, because `/me` may
  have been replayed after a silent refresh.

The 5-minute idle logout in `SessionGuard` is unrelated to token expiry — it is the portal's own
security requirement and stays.

## Push notifications & deep links

- `src/services/push.ts` — `@react-native-firebase/messaging` v26 **modular API** (`getMessaging`,
  `getToken`, `onMessage`, … — there is no default export). Started from `RootNavigator` once signed
  in. **Per the Push Notification API guide v1.0 (2026-09-23, Firebase project `baas-f33b4`)** it
  registers with `POST /api/v1/push/register { user_id, fcm_token, device_type, app_version }` after
  login and on every token refresh (the older `/marketing/push/register` is gone; the legacy switch
  `mobile_app_update_firebase_device_token` is kept best-effort). Verified on prod 2026-09-25:
  `GET /push/status` → `firebase_connected:true, registered_devices:0`; `/push/register` validates
  (`user_id and fcm_token required`); `/push/history/:user_id` → `{notifications:[]}`.
- **Tap navigation is by `data.type`** (`linkFrom()`): `badge` / `reward` / `streak` → `appopay://rewards`
  (AppO Rewards — the user chose this over the guide's "profile"), `payment` → `appopay://transactions`,
  `order` → `appopay://order/<order_id>`; a `data.url` deep link still wins when present. A push
  received in the **foreground** is shown by `components/PushBanner.tsx` (mounted in `RootNavigator`,
  auto-hides after 5 s, tap opens the target). `NotificationsScreen` → "All Notifications" now lists
  `portal.push.history(user.id)` and falls back to the bundled announcements while it is empty.
  Android + iOS both send `device_type`; iOS APNs setup is Moe's (asked for).
- **Needs `android/app/google-services.json`** (Firebase console → project `baas-f33b4` → Android app
  `com.appopay`). It is not in the repo yet — asked Moe for it 2026-09-25: `android/app/build.gradle`
  applies the Google Services plugin only when the file exists, so the app builds without it and push
  silently stays disabled (`getMessaging()` throws → `initPush` resolves false). Nothing above can be
  tested until the file lands; then: log in → `/push/status` `registered_devices` goes up →
  `POST /push/send { user_id, title, body, data:{type} }` → the phone shows it.
- Deep links: scheme `appopay://` (manifest intent-filter) — routes in `src/navigation/linking.ts`
  (`offer/:id`, `merchant/:id`, `post/:id`, `social/:tab`, `coupons`, `loyalty`, `scan`, `my-qr`,
  `store/:merchantId`, `product/:merchantId/:productId`, …). Links are pushed on top of `Tabs`; links
  that arrive before sign-in are held and opened after. Push payloads carry the link in `data.url`.
  Test: `adb shell am start -a android.intent.action.VIEW -d "appopay://coupons" com.appopay`.

## My Cards (`CardsScreen`, relaid 2026-09-25 — "make like previous given apk")

The user rejected the three "0"-count sections as ugly and asked for the client's own AppO app's
My Cards (`docs/flow-screens/24-appo-cards.png`). It is now one white card per card — product name
(`UNIONPAY VIRTUAL` / `VISA …`) + a "Default" pill, the masked number (`622964******4307` style),
type + Active/Blocked/Frozen pill, a divider, then **Set Default · Block/Unblock**; tapping the card
opens `CardDetail`. With no card at all a single "No cards yet" card is shown, then "Linked Cards &
Accounts" (only when there are any) and a "Get more" menu card (Apply for a Card / Get a Virtual
Card / Add Bank Card / Account). Data unchanged. **"Default" is a device preference**
(`appo_default_card_v1`) — BaaS has no default-card flag. Block/unblock: UnionPay → `PATCH
/cards/{id} {status:'blocked'|'active'}`; Visa unblock → `/visa-issuing/cards/{id}/unblock`, Visa
block → opens `CardDetail` (the issuing spec's reason sheet lives there). Verified on the emulator
2026-09-25 only in the empty state (the prod test account has no cards yet).

## Add Card — Link Card API (SEM), 5 card types

`AddCardScreen` (route `AddCard`, from My Cards "+" and "Add Bank Card / Account") follows the
client's **Link Card Api** doc (`D:\AppO-Docs\Link Card.pdf`), which is the **SEM gateway**, not BaaS:

- Card-type selector: **Bank · Gift · Loyalty · Coupon · Access** → `card_type` =
  `BANK_CARD | GIFT_CARD | LOYALTY_CARD | COUPON_CARD | ACCESS_CARD`.
- **BANK_CARD only** needs an OTP: `mobile_app_addon_card_validation`
  `{ inst_id, mobile_num, card_num, expiry_date, cvv, card_type, phn_no_cc }` sends the code to the
  registered mobile → `mobile_app_exist_cust_instcard_register { …, otp }` links it.
- The other four call `mobile_app_exist_cust_instcard_register` directly (no `phn_no_cc`, no `otp`).
- `expiry_date` is **MMYY** (`"0231"`), `phn_no_cc` carries the plus (`"+507"`), `mobile_num` is the
  bare local number — split with `splitPhone()` from `src/services/stepUp.ts`.
- Wrappers: `validateAddonCard()` / `registerExistingCustCard()` in `src/services/authService.ts`.

The **Bank account** tab is not in that doc and stays on BaaS (`POST /wa-pay/bank-accounts/link`).
`CardsScreen` still lists BaaS-linked items from `GET /wa-pay/cards/{phone}` — note the response
field names are **`card_last4` / `account_last4`**, not `last4` (both are tolerated in the types).

**Open question for Moe:** after SEM linking, does the card appear in BaaS `GET /api/v1/cards`, or
only in SEM `cust_enq`? And does `/wa-pay/cards/link` stay in use? Until that is answered the app
links cards through SEM only, so nothing is double-linked.

Docs test cards: Visa 4242 4242 4242 4242, UnionPay 6200 0000 0000 0005 (holder MOE ALHARAZI).
Linking is a write against shared UAT data — ask before running it.

## Signup is BaaS, not SEM (Sept-22 Mobile App handoff) — BaaS is CURRENT again via v7; the SEM investigation inside is history

`D:\AppO-Docs\Abdur_Mobile_App_Handoff_Sept22.pdf` replaced the SEM signup entirely. **The app
never calls the SEM gateway for signup, KYC or cards.** Every step is a BaaS endpoint under
`/api/v1/signup/*`, and BaaS talks to Samilgo (the SEM switch) internally — `create-pin` returns
`samilgo_customer_id` / `samilgo_status` / `samilgo_tokens`. So there is no `cust_id` to fetch, no
MPIN, and no device binding to fight. All eight endpoints verified live on UAT 2026-09-22.

Flow: `check-phone → send-otp → verify-otp → create-pin → kyc-session → kyc-status →
card-product → request-card`. Wrapped as `portal.signup.*` in `services/portalApi.ts`.

- Registration is **mobile-only**: every signup call sends `x-api-channel: mob` (the `MOB` const).
  Note the server does **not** actually enforce it yet — `check-phone` answers 200 without it,
  though the handoff says web registration is blocked with 403.
- **OTP is delivered over WhatsApp, not SMS.** Any screen copy saying "we sent an SMS" is wrong.
- `create-pin` returns the same `{ token, refresh_token, expires_in: 604800 }` pair as
  `/auth/login`, so the refresh logic in `api/baas.ts` already covers it.
- `request-card` answers **403 until KYC is verified**, and its `cvv2` is shown **once** —
  `RequestCardScreen` renders it from component state and never persists it anywhere.
- `card-product` currently returns **`[]` on UAT** — no products are configured, so the apply
  screen shows an honest empty state. This is the remaining blocker for that feature.
- `check-phone` works correctly (`exists:false, next_step:'send_otp'` for an unused number) —
  an early suspicion that it always answered "exists" was wrong.

### Screen order changed — details now come before the PIN

`create-pin` **is** the registration call and it carries the whole form, while KYC runs *after* it
against the returned token. That inverts the old order, so the auth stack is now:

    PhoneEntry (check-phone → send-otp) → Otp (verify-otp) → SignupDetails (collect only)
      → CreatePin (create-pin = register + session) → KycDocType → KycReady → KycWebView
      → KycVerifying (poll kyc-status) → signed in

- `signupSlice` thunks are `doCheckPhone`, `doSendOtp`, `doVerifyOtp`, `doCreatePin`,
  `doKycSession`, `doKycStatus`. The old `doRegister` / `doLoadProducts` are gone, and so is the
  card product from `SignupForm` — the card moved to `RequestCardScreen`.
- `doCreatePin` stores the token with `baasToken.set(token, refresh_token)` immediately, because
  `kyc-session` / `kyc-status` need it. The app deliberately stays on the auth stack until
  `KycVerifying` finishes, which calls `restoreSession()` to hand the session to `authSlice`.
- `KycWebView` now takes `{ url }` (the `session_url`) instead of a Didit session object, and
  `KycVerifying` polls `doKycStatus()` instead of calling Didit directly.
- **Screen copy must say WhatsApp, not SMS.** PhoneEntry and Otp were reworded; if a new screen
  mentions "SMS" for the signup code it is wrong.

### The old SEM investigation (kept only so nobody repeats it)

`api.appopay.com` is **UAT**; production is `api.stuffrspay.com/apigateway/` (Moe's Link Card doc).
Never run SEM writes against production.

The envelope in `api/envelope.ts` is reproducible outside the app — `scratchpad/sem.py` does it:
SHA512 over `JSON.stringify(root)` with `root = {req_header_info, device_info, request_key,
request_data, digest_info:"NA"}`, checksum appended to `req_header_info` afterwards. It also needs
the three headers `x-api-lang: en/US`, `x-api-channel: mob`, `x-api-version: 1.0.0` — without them
the gateway answers `x-api-channel header not set`.

**The app never establishes a SEM session.** `setAuthToken` is only called by `ingestSession()`,
and `switchLogin` / `registerCustomerOnSwitch` / `ingestSession` / `custEnq` all have **zero call
sites** — signup and login both go to BaaS. So every SEM call that needs auth fails with
`ReadValueFrmDataMapErr Fld[ReqBrokerReqObj.header_data.auth_token] Not Found`.

Reachability, checked one by one:
- `mobile_app_card_product_type` → **200 Approved** (no auth needed) — proves the envelope is right.
- `mobile_app_cust_validation` → 200 for `+507 63516303` ("already registered with a customer"),
  500 "not found" for an unused number. The response carries **no `cust_id`**, only a status string.
- `mobile_app_cust_enq` → needs the SEM auth token, so unreachable.
- `mobile_app_exist_cust_instcard_register` → reachable without auth, but answers
  **"The Hashcardnum provided in the input was not found. No records available."** for any card not
  already in AppO's CMS. This API links **AppO-issued instant cards**, not a customer's external
  Visa/Mastercard — which is why `AddCardScreen` is on BaaS `/wa-pay/cards/link` instead.
- `mobile_superapp_cust_register` / `mobile_superapp_cust_request_for_card` (Moe's Sept-22 doc) are
  **live** and validate field by field. All three URL shapes (`/superapp`, `/superapp/<type>`,
  `/<type>`) route the same — the gateway dispatches on `request_key.request_type`, not the path.

**The wall: device binding.** `mobile_app_cust_login { inst_id, device_no, mobile, mpin }` with the
right MPIN answers `"mobileNumber which is already binded to other deviceId. Please perform the
device binding"`. The only unbinding call is `mobile_app_change_device_id
{ inst_id, device_no, mobile, app_type:"@CUSTOMER_APP" }` — and for the same number it answers
**"The MobileNumber provided in the input was not found"**, for both `63516303` and `50763516303`,
even though `cust_login` clearly finds it. Field name is confirmed `mobile` (sending `mobile_num`
gives `Fld[...request_data.mobile] Not Found`). So there is currently **no way to get a SEM session
for an existing customer** — open question with the client.

Note for the client: `change_device_id` takes only the mobile number — no MPIN, no OTP. If that is
genuinely unauthenticated in production it would let anyone rebind any customer's device.

## SEM "Mobile PIN" sign-in (client request 2026-09-23 — taken off the Login screen the same day) — DORMANT, history

**Current state:** `LoginScreen` is BaaS-only again (phone or e-mail + password) — the user asked
for "login wahi BaaS wala" after the 1.8.1 build. The `mpin` mode, its footer link and
`signInMpin()` were removed from the screen; `authSlice.signInWithMpin`, `authState.semOnly` and
the amber `HomeScreen` notice are left in place, dormant, so the mode can be re-attached if the
client asks. What follows describes that dormant path.

It is backed by `authSlice.signInWithMpin` → `authService.switchLogin` → SEM `mobile_app_cust_login
{ inst_id, device_no, mobile, mpin }`. It was added because the client wanted to sign in with his
SEM account on `api.appopay.com` (his MPIN is in the chat history only — don't paste it into
files). The BaaS password sign-in was untouched throughout.

**Know what it does and does not give you:**
- It yields a **SEM token only**. `baasToken` stays null, so every BaaS-backed screen (accounts,
  cards, transfers, Social, marketing) answers 401 and renders empty. `authState.semOnly` is set
  and `HomeScreen` shows an amber notice explaining that. This is a login demo, not a working
  session — until the backend bridges SEM and BaaS identities, nothing else works in this mode.
- SEM binds **one device**. A second device gets `"already binded to other deviceId"`; the screen
  offers "Use this phone", which calls `mobile_app_change_device_id` and signs the other device
  out. It is never done silently. Note `change_device_id` answered "MobileNumber not found" for the
  test number from a script on 2026-09-22 — if the rebind fails on device too, that is the same
  server-side problem, not the app.
- The `run()` 401 path in `api/baas.ts` does **not** log the user out here: `usedStoredToken` is
  false when `baasToken` is null, so a BaaS 401 just throws to the screen.

## Signup, Migration & Login API v5.0 (`Abdulrahman_Complete_Signup_Migration_API.pdf`, 2026-09-26) — bodies still valid; v7 wins where they differ

Moe's v5.0 doc (22 endpoints, all `/api/v1/signup/*`, `x-api-channel: mob`) adds nothing to the
signup / login flow the app already runs: `check-phone` `exists:true` → "already exists" → Login;
Login = mobile + PIN → `login-sync` (which, per the doc, migrates an old Samilgo customer, rebinds
the device and syncs accounts/cards/balance — its response now carries
`synced: { accounts, cards, balance }`, typed on `loginSync`, not yet shown anywhere); new customer
= WhatsApp OTP → `create-pin` (body matches the doc field for field, incl. `device_no` =
`nameUUIDFromBytes(ANDROID_ID)`, which `utils/device.ts` already derives) → KYC → card. Forgot PIN
and Rebind are the v2.0 bodies unchanged. The user's reading — "flow same hai, migration old
customers ke liye hai" — is right; don't re-derive it.

**New in v5.0: `/signup/migrate/{check,send-otp,verify-otp,execute}`** (endpoints 18–21) for an
old Samilgo-only customer. The doc gives no bodies; **confirmed live on prod 2026-09-26** from the
server's own validation (no SMS sent, nothing written):

- `check { phone, country_code }` → user's own `+92 3002522885`: `{ success, already_migrated:true,
  message:"You have already migrated to the Super App. Please log in.", redirect:"login" }`; an
  unused number: `{ exists:false, can_migrate:false, redirect:"signup" }`; `{}` → 400 "Phone number
  required". So an account created by the super app's `create-pin` counts as migrated — **the full
  migrate flow cannot be exercised on the user's number**; it needs a real old-app (Samilgo-only)
  customer number from Moe (his `+507 63516303` is one — don't send it an OTP without the user's OK).
- `send-otp { phone, country_code }` (Samilgo Twilio SMS), `verify-otp { phone, country_code, otp }`
  → 400 "Invalid or expired OTP" (same Samilgo `detail` leak as forgot-pin).
- `execute {}` → 400 "Phone, pin, and device_no are required"; with an unverified number → 400 "OTP
  not verified. Please verify your mobile number first." — i.e. `{ phone, country_code, pin,
  device_no }`, gated behind verify-otp. **Success shape unknown** (token? `synced`?).
- `GET /signup/status` → `{ status:"active", module:"signup-api", version:"1.0.0", otp_channel:"whatsapp" }`.

**Migration flow — wired 2026-09-26 (Moe's brief the same evening: "ask whether the customer already
has an AppoPay account; YES → verify mobile with OTP, verify the 6-digit Mobile PIN, send the NEW
device id for rebinding; NO → new customer").** **Entry point removed from `LoginScreen`
2026-09-27** at the user's request ("first remove the migration from login screen") — the card, its
`askMigrate()` Alert and the styles are gone; the flow below is intact and dormant, reachable by
navigating to `PhoneEntry { mode: 'migrate' }`, so re-adding the button is a one-line change.
`PhoneEntry` `onAgreeMigrate()`: `migrate/check` → `already_migrated` → "Already Migrated" → Login;
`exists:false` / `can_migrate:false` → "No AppoPay Account Found" with "Open an account"; else
`migrate/send-otp` (Samilgo SMS) → `Otp` flow `'migrate'` (the `sms` helper picks
`portal.signup.migrate` for verify/resend) → `CreatePin` flow `'migrate'`: **single** PIN entry (no
confirm, no strength rule — it is the customer's existing PIN) → `migrate/execute { phone,
country_code, pin, device_no }` → `ResultSheet` "Migration Complete" (+ `synced` counts when the
response has them) → Continue runs `signInWithPin` (login-sync, same PIN) → signed in; a 2FA account
is sent to Login for the code step; a rejected login-sync shows the error and goes to Login. Every
server rejection is shown as-is (no preview path). `utils/device.ts` now also skips the reference
app's `INVALID_ANDROID_ID` (`9774d56d682e549c`). **Untested end-to-end** — the user's number is
`already_migrated`, so only that branch can be exercised on it; the OTP → PIN → execute path needs an
old-app (Samilgo-only) customer number. `execute`'s success shape is still unconfirmed (typed
loosely: `message`, `samilgo_status`, `token`?, `synced`?). Note for Moe: ANDROID_ID is scoped per
app-signing key since Android 8, so the Super App's device UUID **differs** from the old app's on the
same phone — migration always rebinds, which is what the flow expects.

## Migration trigger OFF the Login screen again (2026-10-01)

User: **"migration wala flow hatao sign in sy filhal"** — *filhal*, so this is the entry point only,
not the flow. `LoginScreen.startMigration()` and its call after a refused `login-sync` are gone; a
refused sign-in now simply shows the server's error, as it did before 2026-09-30.

**Everything else is intact and dormant** — re-attaching is a few lines, not a rebuild:
`portal.signup.migrate.{check,sendOtp,verifyOtp,execute}`, `Otp {flow:'migrate'}` (verifies the SMS
code, then hands to CreatePin), `CreatePin {flow:'migrate'}` (new PIN + confirm → `migrate/execute` →
`markDeviceBound` → sign in), and the `'migrate'` members of both route-param unions.

The third time this entry point has moved — removed 2026-09-29, restored 2026-09-30, off again now —
so **check the Login screen before believing any older section about it**.

Two stale things were cleaned up in the same pass: the unused `portal` / `errText` imports left behind
in `LoginScreen`, and the block comment above the phone branch, which still claimed "Mobile + PIN is a
Samilgo sign-in and nothing else … the BaaS PIN sign-in is gone from the app entirely". That was true
only for the 2026-09-29 build; with `USE_BAAS_AUTH: true` the opposite is true, and the comment now
describes both sides of the flag instead.

## Samilgo Super App APIs + "Samilgo AND BaaS" (2026-09-30/10-01) — the split is SETTLED by v7 (app → BaaS only); spec of the dormant superapp family

Moe put the user in a Telegram group with **SEMAlgo's own developers** (Mukesh Daipule, ~Maljetty,
Waseem). Two things came out of it, and both change the picture:

**1. The architecture is settled as BOTH.** ~Maljetty: *"Super app will connect semalgo system as well
as Baas."* So `ENV.USE_BAAS_AUTH` is no longer an either/or question for the whole app — Samilgo owns a
customer/card/wallet surface of its own, BaaS owns the rest. **The call-by-call split is still not
given**, and that is the thing to pin down: the user asked it directly ("Do I integrate with Semilgo or
BaaS") and "both" was the answer, which is not a split. This matters because BaaS `create-pin` returns
`samilgo_customer_id: null` — registering on one side does **not** create the customer on the other,
which is exactly why migration/rebind/forgot-PIN all die at the Samilgo step.

**2. A new API family: `mobile_superapp_cust_{register,request_for_card,login,enq}`.** Full cleaned
spec, with every request/response body, is in **`docs/19-samilgo-superapp-apis.md`** — read that rather
than the `.docx`, whose JSON is HTML-escaped inside table cells and unreadable. Highlights:
- `cust_enq` (Bearer from `cust_login`) returns `card_list[]` with `wallet_info` (balance, wallet_num,
  `wallet_currency "840"` = USD numeric) — the first Samilgo-side balance surface we have.
- `request_for_card` returns **`e_card_num` and `exp_date` encrypted**, decryptable with the `dek` from
  `key_info`; **the algorithm is not documented** and must be asked for before a PAN can be shown.
- `register`/`login` hand `key_info` (dmk/dek) back directly, instead of the usual
  `cms_mapp_get_dmk` / `_get_dek` round-trip that `security/keyStore.ts` does.
- **`card_token_info` is the bare string `"CARD TOKEN NOT FOUND"`** when a card has no UnionPay token —
  officially confirming the shape `umps.hceCardToken()` was already written for (found earlier from the
  reference app's custom Gson deserializer). Do not index that field.
- The doc's host `api.appopay.com/superapp` is **UAT**; prod is `api.stuffrspay.com/apigateway/`. The
  path is irrelevant (the gateway dispatches on `request_type`), the host is not.

**Implemented 2026-10-01 as `src/services/superapp.ts`** — all four wrappers, bodies field-for-field in
the doc's own order, reusing `CustomerProfile` / `CardSummary` (they already match the switch's shape).
Plus a typed `WalletInfo` on `CardSummary.wallet_info`, and readers that exist because the raw shapes
are traps: `cardToken()` (the `"CARD TOKEN NOT FOUND"` string), `walletBalance()` (every amount is a
**string**), `walletCurrency()` (ISO-4217 **numeric**, `"840"` = USD), `isInactive()`, `totalBalance()`.
An `isActive()` written first asserted `card_status === '001'` — **that code was invented**; the doc
documents only `005 = InActive` and gives no "active" code, so it would have called a blocked or
expired card usable. Ask SEMAlgo for the full status table.
`register`/`login` absorb `key_info` + `token_info` through the now-exported
`authService.ingestSession`, so `cust_enq` has its Bearer; only `cust_enq` needs one, so the other two
are in `NO_AUTH_TYPES`. **A fourth envelope shape** was added for them — `SUPERAPP_TYPES` in
`api/endpoints.ts` + a branch in `api/envelope.ts` producing exactly what the doc prints:
`{digest_info:"NA", device_info, request_key{request_type,request_id}, request_data}` — header-less and
with **no checksum at all** (the UMPS shape carries one inside `request_key`; this one does not).

**Verified live 2026-10-01** (validation-only: unused number, empty bodies, nothing written) — **the
envelope is right**: on UAT `cust_login` did a real lookup ("The MobileNumber provided in the input was
not found"), `cust_enq` demanded the Bearer ("Decode token failed!. Invalid access token") and
`cust_register` validated field by field ("Pattern validation failed for InstitutionId"). **But on
PRODUCTION the whole family is not mounted** — all of them, *including a deliberately fake
request_type*, answer the bare `96 RCsystemerror`. So nothing here can run against prod until SEMAlgo
deploys it. Full table in `docs/19-samilgo-superapp-apis.md`.

**Routed to its own host, because the family is UAT-only.** `ENV.SUPERAPP_BASE_URL` =
`https://api.appopay.com/`; `api/httpClient.ts` gained an optional `CallOptions { baseURL }` per call
and `services/superapp.ts` funnels all four through one `call()` helper, so **everything else stays on
prod** (`API_BASE_URL`) — moving that to UAT would have taken HCE/UMPS, Add Card, step-up OTP, forgot
PIN and rebind off production too, and prod customers do not exist on UAT. The `[API] SEM <type>
@<host>` log names the host when overridden. **Set `SUPERAPP_BASE_URL: ''` once SEMAlgo deploys the
family to prod** — empty falls back to `API_BASE_URL` and nothing else changes. (Path was ruled out
first: all four prod path shapes, `/apigateway/<type>`, `/apigateway/superapp`, `/superapp`,
`/apigateway/superapp/<type>`, answer the same `RCsystemerror` as a fabricated request_type.)

**Nothing is wired to a screen yet, deliberately.** See next paragraph.

**Unresolved and important: which register do we send?** The app currently sends Waseem's
`mobile_app_cust_register` (`RequestType.CUST_REGISTER`, carries `didit_session_info`, no
`name_on_card`). This doc says `mobile_superapp_cust_register` (carries `name_on_card`, **no**
`didit_session_info`). Two Samilgo people, two APIs, same job — and the KYC binding differs, so it is
not a cosmetic choice. Don't switch until they answer.

**Device binding — settled, needs nothing from them.** ~Maljetty asked for (1) the same device id in both
apps and (2) only one app working at a time. **Those contradict, and (1) is impossible**: `ANDROID_ID` is
scoped per **app-signing key** since Android 8, so the old app and the Super App always derive different
`device_no` on the same phone. That is fine — (2) is satisfied *because* they differ: first Super App
login hits "already binded to other deviceId" → `change_device_id` rebinds → old app stops. One-way
migration, which is the intent. **Keep our own package name and signing key; the old app's keystore is
not needed.** Side-effect to remember: our **debug and release APKs are signed differently, so they also
produce different `device_no`** — stay on one build type per test account or every switch demands a
rebind.

## The old Kotlin app's wire format, read end-to-end (2026-10-02) — reference for the DORMANT SEM-gateway path

User: *"D:/AppO-Docs/CustCheChen-master/app/src/main … pata karo kaisy api hits horahi aur type
request kiya hai"*. Read in full; this is the record so nobody re-derives it.

**Transport.** Retrofit + OkHttp, six clients in `RetrofitClient.java`. SEM one is
`getClientAppoSem(APPOSEM_BASE_URL).create(SemAPIInterface.class)`. `gradle.properties` has
`APPOSEM_BASE_URL="https://api.appopay.com/"` **active** (UAT) with
`"https://api.stuffrspay.com/apigateway/"` commented out above it.

**URL shape: `base + request_type`.** Retrofit declares one method per endpoint
(`@POST("mobile_app_send_otp")`), so the type lands in the **path as well as** `request_key`. The one
exception is the profile-image upload, which gives Retrofit an absolute URL
(`@POST("https://system.appopay.com:9047")`) — exactly the technique our `CallOptions.endpoint` uses.

**Headers** (one OkHttp interceptor, every call) — ours match exactly:
`Content-Type: application/json`, `x-api-lang: en/US`, `x-api-channel: mob`, `x-api-version: 1.0.0`,
and `Authorization: Bearer <token>` on everything **except** `mobile_app_cust_login` and
`mobile_app_cust_register` (and only when a token is stored at all, so pre-login calls go bare).

**Envelope** — `Helper.getRequestHeader()` / `getDeviceInfoGSON()` / `getRequestKey()`:
`req_header_info{api_version "1.1", title "sem_mapp", device_addr (the phone's IP), request_id
("52" + 14 random digits), org_date, org_time, echo_message "test_message"}`, `device_info` all
`"NA"`, `request_key{request_type, request_id: **"NA"**}`. `check_sum` is SHA-512 over the serialised
root **before** `check_sum` exists, then written into `req_header_info`. **`org_date` is `ddMMyyyy`
and `org_time` is `HHmmss`** (`DateUtils`) — ours match; an ISO date is wrong, though the gateway
tolerates it.

**Bodies confirmed against ours — all correct, nothing to change:**
`mobile_app_send_otp {inst_id, phn_no_cc ("+92"), mobile_num (bare local), **entity_type
"@CUSTOMER"**}`; `mobile_app_verify_otp` the same **minus `entity_type`**, plus `otp` (checked in all
three places that build it); `mobile_app_cust_validation {inst_id, mobile_num}` — **no `phn_no_cc`**;
`mobile_app_cust_login {inst_id, device_no, mobile, mpin}`.

**Request types:** 53 in the old app, 47 here. The nine it has and we do not are all card/QR, none of
them auth: `mapp_card_activation`, `mapp_card_mini_stmt`, `mapp_merchant_qr_purchase`,
`sem_mapp_pin_change`, `umps_mpqrc_payment_emv`, `umps_mpqrc_payment_url`, `umps_order_verify`,
`umps_qrc_info_inquiry`, `mobile_app_view_didit_session`.

**The path is decorative — proved, don't re-test.** The gateway dispatches purely on
`request_key.request_type`. The same body was sent to `/superapp`, `/superapp/<type>` and
`<host>/<type>` for three types: identical answers each time, including an identical **success**
(`mobile_app_card_product_type` → `rc 0 Approved` on all three) and identical failures
(`cust_validation` → `CMS_Admin_Service.80`, `cust_login` → `CMS_Admin_Service.7`). Verified on both
envelope families (`mobile_app_*` and `mobile_superapp_cust_*`).

**Change made from this (1.10.10): `CallOptions.endpoint` is now a PREFIX, not a whole URL.**
`httpClient` appends the request type, so signin / signup / rebind / forgot-PIN / OTP / check-phone /
KYC all post to `https://api.appopay.com/superapp/<request_type>` — the type in the path *and* in the
body, like the old app (user: *"filwqt tu dono shapa requestType bhej sigin, signup, rebind,
forgetpin main, because i want check app"*). It is not a correctness fix — it is so SEMAlgo's access
logs name the call instead of showing every request as `POST /superapp`. Trailing slashes are
stripped, and `SUPERAPP_BASE_URL: ''` still falls back to `baseURL + request_type`. `logSem` now
prints the real target, so the `[API] SEM <type> @<url>` line shows the full URL.

**OTP on the user's own `+92 3002522885` is blocked server-side, not by the app.** Sent live at their
explicit request: `mobile_app_send_otp` → `500 CMS_Admin_Service.33`, *"Maximum OTP trigger attempts
exceeded"*, `ValidateConditionExpression[cms_inst_data_rec.max_otp_count >
maap_otp_verify_status_rec[i].otp_count] is False for FunctionName[validate_otp_trigger_limit]`. The
request reached business logic, so the body is right; the number's OTP counter is exhausted. **No OTP
was delivered**, so `ENV.GATEWAY_OTP_CHANNEL` (WhatsApp vs SMS) is still unverified — it needs either
a counter reset from SEMAlgo or a different UAT number. (A first attempt that omitted `entity_type`
answered `Fld[...request_data.entity_type] Not Found` — that was a hand-built probe; the app has
always sent it.)

## [SUPERSEDED 2026-10-04 by v7 — history] WhatsApp OTP — what the doc actually prescribes vs what this app did (2026-10-02)

**Read this before changing anything about OTP.** The doc is
`WhatsApp_Token_API_Documentation.pdf` — "AppO Pay — WhatsApp Token API **for Samilgo**" v1.0,
23 Sept 2026. Four endpoints on **BaaS** (UAT `baas.appopay.com` / PROD `baas.appofinancial.com`);
the Samilgo gateway answers `APIGateway.1` for them because it has no REST router.

**Who the doc is written for — the thing that was misread.** Its title, its Overview ("lets
**Samilgo** … send OTP messages through our WhatsApp connection") and its closing
"Integration Example **(Samilgo side)**" all address **Samilgo**, not this app. Its design is:

    Samilgo generates the code → calls AppO's /send-otp purely as a DELIVERY channel
    Samilgo verifies its own code    ("Step 3 — Samilgo verifies the code on its side as usual")

i.e. **whoever sends also verifies**. The app was never meant to call this API at all; it was meant
to keep calling `mobile_app_send_otp` / `mobile_app_verify_otp` while Samilgo swapped SMS for
WhatsApp underneath. Implementing it with the app in Samilgo's seat was my misreading, and it is the
direct cause of the broken combination below.

**There is no verify-OTP endpoint, and endpoint #2 is not one.** `/verify` checks **AppO's own**
token and business number — live response: `token_check {owner:"Moe Alharazi"}`,
`phone_check {display_number:"+507 6385-9175", verified_name:"AppoPay", quality_rating:"GREEN"}`,
`conclusion:"WhatsApp token fully verified"`. Passing `otp` or `code` to it changes nothing — it
answered `verified:true` for both. **And handing it a phone makes it send a real test message**
(`checks_performed` goes 2 → 3), so it must never run in a customer flow. `/info` is a masked token
preview for auditing. The app therefore calls only **#1 `status`** (the doc's Step 1, cached 60 s,
fatal only on an explicit `token_valid:false`) and **#4 `send-otp`** (Step 2).

**The three possible wirings, and why only two work:**

| | send | verify | works? |
|---|---|---|---|
| **A** — the doc's design | Samilgo (calling `/send-otp` internally) | Samilgo | ✓ everything, incl. forgot-PIN + rebind |
| **B** — app on both sides | app → `/send-otp` | app, in memory | ✓ signup only |
| **C** — split | app → `/send-otp` | Samilgo | ✗ **always "Invalid OTP"** |

**C is a design contradiction, not a bug to fix.** Measured live 2026-10-02 on the user's own number:
`mobile_app_verify_otp` answered the *identical* `500 CMS_Admin_Service.33 "Invalid OTP"`
(`ValidateConditionExpression[mobile_app_verify_otp_resp_obj…message!=false] is False`) for the real
WhatsApp code `880345` and for a random `111111` — the switch genuinely cannot tell them apart,
because it never issued either. **The app is in configuration C today** at the user's explicit request
after being shown that result, with signup's check skipped to keep the flow walkable.

**Current flags (`env.ts`), all three to be undone the day A lands:**
- `OTP_VIA_WHATSAPP: true` — all three flows send over AppO's WhatsApp number.
- `OTP_VERIFY_ON_SWITCH: true` — verify goes to `mobile_app_verify_otp` (user: *"otp verify k liye
  purana wala endpoint use kar"*).
- `OTP_SKIP_VERIFY_SIGNUP: true` — ⚠️ **signup accepts any 6 digits; phone ownership is not proven.**
  Tolerable only because `SUPERAPP_BASE_URL` is UAT. **Must be false before any customer build.**

**The delivery trap — check this before debugging "the code never arrived".** `success:true` does
**not** mean delivered: `/send-otp` to `+99900000000` (an unassigned country code) answered
`200 {success:true}` with a `message_id`. It validates only that `phone` and `otp` are present and
hands the message to Meta. Per the doc's own "Important Notes", Meta then drops it unless the number
messaged the AppoPay business number within the last **24 hours**, or an approved **AUTHENTICATION
template** exists — one was "being registered" on 23 Sept, approval 24-48 h, **status unconfirmed**.
A brand-new signup customer has by definition never messaged AppoPay, so that is exactly the case
that does not deliver. Other doc facts: ~2 s, **free**, `400` = missing params, `502` = Meta rejected.

**Why this channel at all:** Samilgo's own `mobile_app_send_otp` answers
`CMS_Admin_Service.33 "Maximum OTP trigger attempts exceeded"` for `+92 3002522885` and cannot
deliver anything until SEMAlgo resets that counter. (A first probe that omitted `entity_type` gave
`Fld[...request_data.entity_type] Not Found` — that was a hand-built script; the app has always sent
`entity_type: "@CUSTOMER"`, matching `NumberActivity.java:536`.)

**Ask for Moe, which removes all three flags:** make `mobile_app_send_otp` deliver through AppO's
`/whatsapp-token/send-otp`, exactly as the doc's "Integration Example (Samilgo side)" describes. Then
sender and verifier are Samilgo again, WhatsApp does the delivery, and forgot-PIN and rebind work.
Also still open: `/send-otp` has **no authentication**, so anyone with the URL can push arbitrary text
from AppO's verified business number; and it reports success for numbers Meta will never deliver to.

## [SUPERSEDED 2026-10-04 by v7 — history] ONE URL for all of auth — `https://api.appopay.com/superapp` (2026-10-02)

User: **"meri baat carefully suno hum ab sirf is per kaam karna hai https://api.appopay.com/superapp
— means whats_app otp bhi isi per send hoga"**. So every auth call, OTP included, lands on that one
endpoint. `authBackend.GATEWAY` is the single place that sets it, and **all seven** switch-side calls
carry it: `isCustomerRegistered`, `sendOtp`, `verifyOtp`, `forgotMpin`, `changeDevice`,
`getDiditSession`, `getDiditVerification` — plus `switchLogin` and `registerCustomerOnSwitch` through
`gatewayTarget()`. Nothing in signup / login / forgot-PIN / rebind / KYC touches BaaS while
`AUTH_BACKEND` is `'switch'` or `'superapp'`.

**The WhatsApp Token API was taken OUT of the OTP path, because it cannot be served from that URL.**
Its four endpoints are **BaaS REST paths** and the Samilgo gateway has no REST router at all — it
dispatches on `request_key.request_type`. Probed 2026-10-02:

| host | `GET /api/v1/whatsapp-token/status` |
|---|---|
| `baas.appopay.com` (BaaS UAT) | `200 token_valid:true` |
| `baas.appofinancial.com` (BaaS PROD) | `200 token_valid:true` |
| `api.appopay.com` | `500 reject_code "APIGateway.1"` |
| `api.appopay.com/superapp` | `500 reject_code "APIGateway.1"` |

The OTP therefore runs on the gateway's own pair, **verified live on `/superapp` the same day**:
`mobile_app_send_otp` and `mobile_app_verify_otp` both reach real field validation
(`CMS_Admin_Service.8 "Pattern validation failed for institutionid"` for an empty `request_data`),
while a deliberately fabricated request_type dies earlier at `MsgBroker.3 RCsystemerror`. That
difference is the proof they are mounted, and it costs nothing — an empty body sends no code anywhere.

**This is strictly better than the removed path, not a downgrade.** The BaaS endpoint takes the code
*as a parameter*, so the app had to invent it and the app had to compare it — a phone-ownership gate
that proved nothing to the server, and one that could not satisfy `forgot_mpin` /
`change_device_id` / register, all of which check Samilgo's **own** `mapp_otp_verified_table_record`
(skipping `mobile_app_verify_otp` is exactly what produced `otp_status=='1' is False` on device).
Now the server sends the code and the server verifies it.

**Channel wording is a constant, not an assumption baked into screens.** `ENV.GATEWAY_OTP_CHANNEL`
(`'WhatsApp'`) feeds `authBackend.otpChannel()`, which feeds the OTP screen's subtitle, its
"No … yet?" line and PhoneEntry's consent text. WhatsApp is the user's statement plus the fact that
Moe's doc is titled "WhatsApp Token API **for Samilgo**" — i.e. the token exists so the *switch* can
deliver over WhatsApp. **It is not verified by observation**; doing that costs one real OTP to a real
number, which needs the user's OK. If a code ever arrives as a text, flip that one constant — never
hardcode a channel in a screen.

`services/whatsappOtp.ts` is **kept and unwired** (nothing imports it, so Metro leaves it out of the
bundle). It is the only record of those endpoints' shapes and `status()` is a one-call "is AppO's
WhatsApp number alive" diagnostic. For Moe, unchanged: `send-otp` is documented with **no auth**, so
anyone who knows the URL can push arbitrary text from AppO's verified business number.

**A second host-mismatch bug was fixed in the same pass.** `kycSession()` / `kycStatus()` called
`sem.getDiditSession()` / `getDiditVerification()` with **no target**, so they defaulted to
`ENV.API_BASE_URL` (prod) while the customer was being registered on UAT. The session id is then
embedded in `mobile_app_cust_register`'s `didit_session_info` — so the register would have carried a
Didit session the UAT switch had never heard of. Both wrappers now take a `CallOptions` and
`authBackend` passes `GATEWAY`. Identical class of bug to the rebind one found on 2026-10-02; when
adding any new auth call, **pass `GATEWAY`** or it silently leaves the host.

## [DORMANT since 2026-10-04] Super App family WIRED + proved live (2026-10-02)

User: **"backend team ny yeh doc bheja isko follow karna hai"** — so signup + login now run on SEMAlgo's
Technical Specification Document V1.0 family. `ENV.USE_BAAS_AUTH` (boolean) became
**`ENV.AUTH_BACKEND: 'baas' | 'switch' | 'superapp'`**, currently `'superapp'`; `authBackend.ts`
derives `USE_SUPERAPP_AUTH` / `USE_BAAS_AUTH` / `USE_SWITCH_AUTH` and `KYC_BEFORE_PIN` is now
`USE_SWITCH_AUTH` (only the switch's register carries `didit_session_info`).
`authSlice.signInWithMpin` → `superapp.login`, `signupSlice.doCreatePin` → `superapp.register`.

**The endpoint is the doc's literal one.** `httpClient`'s `CallOptions` gained `endpoint?`, which
replaces the usual `baseURL + request_type`, and `ENV.SUPERAPP_BASE_URL` is now
`https://api.appopay.com/superapp` — all four types POST there, exactly as the doc prints it (the
gateway dispatches on `request_key.request_type`, not the path; both shapes work, this one matches).

**Proved live on 2026-10-02, the doc's own sample customer `+91 7358325092` / MPIN `123456`:**

    mobile_superapp_cust_login  → resp_code 0 Approved
      cust_id 000000000000530 · Kishore · token_info (exp 3600 MINS) · key_info (dmk+dek)
      card_list: 4 × UPI CONSUMER PREPAID VIRTUAL, all card_status 005/InActive
      each with wallet_info { wallet_num, avail_bal "0", ledger_bal "0", wallet_currency "840" }
      each card_token_info = the bare string "CARD TOKEN NOT FOUND"

Four things that matter, all confirmed against real data:
1. **`cust_enq` is not needed for balances** — `cust_login` already returns `card_list` **with
   `wallet_info`**. The doc does not say this.
2. `card_token_info` really is the bare string, on all four cards — indexing it would have crashed
   the app four times over. `superapp.cardToken()` was written for exactly this.
3. `avail_bal` is a **string**, `wallet_currency` is the ISO-4217 **numeric** `"840"` — hence
   `walletBalance()` / `walletCurrency()`.
4. Only `005 / InActive` is ever seen; still **no "active" code anywhere**, which is why `isInactive()`
   replaced the invented `isActive() === '001'`.
   Two fields the doc omits also come back: `bin_type`, `subproduct_type`.

**`mobile_superapp_cust_enq` is BROKEN on UAT today** — `RCsystemerror · reject_code MsgBroker.3`, for
every shape tried (`/superapp` and `/<request_type>`, Bearer header, `header_data.auth_token` in the
envelope, and no auth at all). On 2026-10-01 the same call reached its auth check
("Decode token failed!. Invalid access token"), so **the behaviour changed server-side**. Proof it is
not our request: at the same moment on the same host, `cust_login` → Approved,
`request_for_card` → "Product Id not found", `mobile_app_cust_enq` → "Invalid Token". Only `cust_enq`
dies at the message broker. SEMAlgo's to fix.

**A real bug the user's device test caught.** Logging in as `63516303` answered
`CMS_Admin_Service.80 · "mobileNumber which is already binded to other deviceId"` — i.e. the customer
exists on UAT and only the device binding blocks it. But **rebind is not one of the doc's four APIs**:
it uses the older `mobile_app_change_device_id`, which was still going to **production**, where that
number is a different record. The Rebind button was a dead end. Fixed: `authService`'s
`isCustomerRegistered` / `sendOtp` / `verifyOtp` / `forgotMpin` / `changeDevice` now take an optional
`CallOptions`, and `authBackend`'s `GATEWAY` passes the Super App endpoint in `'superapp'` mode, so
**every auth call lands on the same host as the login**.

**Do not remove the OTP step.** An earlier pass deleted check-phone + OTP from signup on the reasoning
that the doc has only four APIs; the user stopped it ("nahi nahi … maine kaha flow main OTP hai, but
is doc bss 4 apis btayen us per kaam karna hai"). The doc's four APIs are what to *implement*; the
app's phone-verification flow stays as it was. (`mobile_superapp_cust_register` genuinely does not
require a verified OTP — probed 2026-10-02, it validates inst_id → cust_name → email and never asks —
but that is not a reason to drop the app's own check.)

**Still UAT-only.** Re-verified 2026-10-02: on prod every path shape answers the same `RCsystemerror`
as a fabricated request_type. So a prod customer cannot log in while `AUTH_BACKEND: 'superapp'`.
Set `SUPERAPP_BASE_URL: ''` the day SEMAlgo deploys the family to production.

## AUTH BACKEND SWITCH — `src/services/authBackend.ts` (2026-09-29; the flag is now `ENV.AUTH_BACKEND`, currently `'baas'`)

**Read this before touching signup / login / forgot PIN / rebind.** The four auth flows exist on
**both** backends and one flag picks which runs. It was added at the user's OK ("theek hai") right
after they restated Moe's intent: *"moe chahta hai baas per yeh app chalana aur baas bhi same
semilgo hi hoga banking k lehaz sy."*

- **`ENV.USE_BAAS_AUTH: true` — CURRENT since 2026-09-30** (user: *"semilgo ko wapsi baas per shift
  karo jaisy phely tha"*), i.e. the app is back on BaaS `/api/v1/signup/*`, which is Moe's design. The
  flip was the one-line change the flag was built for; `tsc` clean, and `GET /signup/status` answered
  `200 {status:"active", otp_channel:"whatsapp"}` the same day, so the module is live. **Signup copy is
  now WhatsApp again** for the signup OTP (`otpChannel()` handles it) and the signup screen order flips
  back to CreatePin → KYC. Known server-side gaps in this mode, unchanged and not app bugs:
  `forgot-pin/reset` → 500 "Samilgo PIN reset failed", `rebind/execute` → 500 "Samilgo rebind failed",
  `login-sync` → `samilgo_customer_id: null` for every number. Signup and mobile+PIN login do work.
  **Consequence for UnionPay HCE:** UMPS needs the **SEM** Bearer that only a switch sign-in installs,
  so tap-to-pay cannot provision while this is true (that work is on hold anyway).
- **`ENV.USE_BAAS_AUTH: false`** → Samilgo production (`API_BASE_URL`) for all four flows. This is the
  **workaround** the app ran 2026-09-28 → 09-30, and it is where to go back to if BaaS starts refusing
  real customers again. Its cost is that a switch sign-in yields no `cp_token`, so balance, cards,
  transfers, Social and marketing render empty — `authState.semOnly`, shown as a bottom toast on Home.
  Its one benefit is the SEM Bearer that UnionPay HCE's UMPS calls need.
- **Why BaaS was left in 2026-09-28** (all server-side, none of it app work, and still unfixed):
  `login-sync` returns `samilgo_customer_id: null` for every number; `forgot-pin/reset` and
  `rebind/execute` answer 500 "Samilgo … failed"; `migrate/execute` answered 404 "Customer not found in
  Samilgo" for a number `migrate/check` called "Account found" (migration is since removed). So expect
  forgot-PIN and rebind to still fail in this mode until Moe fixes them — signup and login do work.

### Payload audit against the v5.0 doc after the flip (2026-09-30) — three real fixes

Checked every live BaaS body field-for-field against `Abdulrahman_Complete_Signup_Migration_API.docx`
(the .docx extracts cleanly with `zipfile` + a tag strip; the PDF needs poppler, which is not
installed). Three things were wrong, two of them would have broken the flow outright:

1. **`login-sync`'s `user` is thinner than `/auth/login`'s** — the doc shows `{ id, kyc_status }`, with
   **no `role` and no `email`**. `portalAuth.finishLogin` rejects anything whose `role !== 'customer'`,
   so passing it through raw failed **every** phone sign-in with *"This app is for customers only. You
   are undefined."* `signInWithPin` now fills `role: 'customer'` (the route is customer-only by
   definition) and `email: ''` when the server omits them, while still honouring a role it does send.
   This is the single reason a BaaS phone login would have looked broken after the flip.
2. **`create-pin` was missing `name_on_card`.** The doc's body carries it next to `full_name` (this call
   prepares the virtual card). It had been dropped because Waseem's **switch** register payload has no
   such field — but that is a different API. Now sent as the customer's name.
3. **Phone normalisation moved into `authBackend`.** The reset and rebind screens handed their **raw
   text field** to the backend (so a space, a dash or a typed-in "+92" went to the server as-is), and
   `signupSlice` called `nationalNumber()` **without** the dial code so it could not strip one either.
   Both backends need the bare local number with `country_code` separate — BaaS answers
   `404 "Customer not found"` for `"+923002522885"`. All five entry points now normalise at the choke
   point, so no screen can get it wrong again.

Confirmed correct as-is: `dob` is **DDMMYYYY** (doc `"01011990"`), `country` is ISO-2, `gender` /
`marital_status` are single letters, `forgot-pin/reset` = `{phone, country_code, new_pin, confirm_pin,
device_no}`, `rebind/execute` = `{phone, country_code, device_no}`, `kyc-session` → `session_url`,
`kyc-status` → `kyc_status`. `device_no` on `login-sync` is **not** in the doc; it is sent anyway and
the server ignores it (it answers on the PIN, never `DEVICE_MISMATCH`).

**Live validation probe, prod, 2026-09-30** (read-only: no OTP sent, nothing created — an unused
number plus deliberately incomplete bodies):

| call | answer |
|---|---|
| `check-phone` unused | `200 {success, exists:false, next_step:"send_otp"}` |
| `login-sync` no pin | `400 {"error":"Phone and PIN required"}` |
| `login-sync` unused number | `404 {"error":"Customer not found. Please sign up first.", redirect:"signup"}` |
| `create-pin` `{}` | `400 {"error":"Phone and PIN required"}` |
| `forgot-pin/validate` unused | `404 {"error":"Customer not found"}` |
| `rebind/validate` unused | `404 {"error":"Customer not found"}` |
| `GET /signup/status` | `200 {status:"active", otp_channel:"whatsapp"}` |

Each of those is what the app's readers expect — `exists === true`, and a 404 mapped to "No AppO wallet
is registered on this number".

`src/services/authBackend.ts` is the **only** file that reads the flag for behaviour — screens and
slices call it, never the two backends directly. It exposes `USE_BAAS_AUTH`, `KYC_BEFORE_PIN`,
`otpChannel(purpose)`, `isRegistered`, `sendOtp`, `verifyOtp`, `resetPin`, `rebindDevice`,
`kycSession`, `kycStatus`, with `OtpPurpose = 'signup' | 'reset' | 'rebind'` (the switch has one OTP
endpoint pair for all three; BaaS has one pair per flow).

Three things differ beyond the URL, and the switch handles all three:

1. **Signup screen order.** The switch's `mobile_app_cust_register` carries `didit_session_info`, so
   KYC must finish first: SignupDetails → Kyc\* → CreatePin (= register). BaaS's `create-pin` *is*
   the registration and returns the session, so KYC follows it: SignupDetails → CreatePin → Kyc\*.
   `KYC_BEFORE_PIN` drives `SignupDetailsScreen.onContinue()` and `KycVerifyingScreen.finish()` —
   that second one was a real bug on the BaaS path (it sent the customer back to CreatePin, a loop)
   and is now gated, not left to `isAuthenticated`.
2. **OTP channel wording.** BaaS **signup** sends the code over WhatsApp; the switch and both BaaS
   v2.0 flows send an SMS. `otpChannel(purpose)` feeds `OtpScreen`'s subtitle, its "No … yet?" line
   and `PhoneEntry`'s busy text, so the copy can never claim the wrong channel.
3. **Sign-in has different reducer effects**, so it stayed as two thunks rather than moving into the
   layer: `authSlice.signInWithPin` (BaaS `/signup/login-sync` → `portalAuth.signInWithPin` → 2FA →
   `cp_token`, clears `semOnly`) and `authSlice.signInWithMpin` (switch `mobile_app_cust_login` →
   SEM token, sets `semOnly`). `LoginScreen` and `CreatePinScreen` pick with the flag.

Restored for the BaaS side (they had been deleted on 2026-09-29 and had to be written again — do
**not** delete them a second time): `portal.signup.loginSync` + the `SignupLoginSync` type,
`portalAuth.signInWithPin(phone, countryCode, pin)`, `authSlice.signInWithPin`. `phone` is the bare
local number with `country_code` separate — the pair is part of the lookup, a concatenated
`+923002522885` answers 404.

Type-checked clean with the flag **both** ways (that is the acceptance test for any change here).
**Not yet exercised on device in the `true` position** — signup and login are expected to work there
(they did before 2026-09-28), forgot-PIN and rebind are expected to still hit the 500s above.

## Migration REMOVED (2026-09-29) — read this before believing the two sections below

User: **"migration hatao"**. With signup, login, forgot PIN and rebind all running on Samilgo
production directly, there is no BaaS account to migrate *from*, so the whole `/signup/migrate/*`
flow was deleted from the app: `LoginScreen.migrationPending()` / `startMigration()`, the
`SignInResult.migrate` branch in `portalAuth` + its passthrough in `authSlice`, `Otp` flow
`'migrate'`, `CreatePin` flow `'migrate'` (and its "Migration Complete" ResultSheet), `PhoneEntry`
mode `'migrate'`, the `pin` route param on `Otp`, and the `portal.signup.migrate.*` wrappers. The
route-param unions no longer carry `'migrate'`, and `grep -rn migrate src/` is clean.

`markDeviceBound()` / `appo_device_bound_v1` stay — the **rebind** flow still uses them.

**The two sections that follow are history only.** They record what the BaaS migration did and why
it never worked (`check` said "Account found" while `execute` said "Customer not found in Samilgo"),
which is useful if the client ever asks for it back — but none of it is in the app any more.

## [HISTORY — NOT current; v7 Flow 2 is] Old customer → migration at login (2026-09-27 evening)

The user's call: **the login response decides, and the whole migration runs inside the login.**

    login-sync { phone, country_code, pin, device_no }
      → samilgo_customer_id null / ""  → session opens immediately, nothing else runs
      → samilgo_customer_id has a value → no session yet. LoginScreen itself runs
           migrate/check  (exists:false / can_migrate:false → "Account Not Found", stop)
         → migrate/send-otp (Samilgo Twilio SMS)
         → Otp screen, flow 'migrate' — the customer only types the SMS code
         → migrate/verify-otp
         → migrate/execute { phone, country_code, pin, device_no }   ← the PIN typed at login,
           carried as the `pin` route param (in memory only, never persisted)
         → markDeviceBound(phone, device_no)
         → signInWithPin with the same PIN → signed in. No second PIN screen, no CreatePin step.

**Migration proved end-to-end on a real old-app customer (2026-09-27 late, the doc's `+91
7782801780`, driven by the user on the phone) — and it stops at the last step:**

    POST /signup/migrate/check      → 200 { success:true, exists:true, can_migrate:true,
                                            message:"Account found. Please verify your mobile number to migrate.",
                                            customer_name:null }
    POST /signup/migrate/send-otp   → 200 { message:"OTP sent via SMS", channel:"sms", expires_in:"5 minutes" }
    POST /signup/migrate/verify-otp → 200 { message:"OTP verified. Please enter your Mobile PIN to complete migration." }
    POST /signup/migrate/execute    → 404 { error:"Customer not found in Samilgo" }
                                      (sent: phone, country_code, pin, device_no)

**Moe's canonical migration flow (2026-09-27, his message) — the app follows it exactly now.**

| step | call | body |
|---|---|---|
| 1 | `POST /signup/migrate/check` | `{ phone (local, no cc), country_code ("+91") }` → `exists:false` → normal signup instead |
| 2 | `POST /signup/migrate/send-otp` | `{ phone, country_code }` — Samilgo Twilio SMS |
| 3 | `POST /signup/migrate/verify-otp` | `{ phone, country_code, otp }` |
| 4 | `POST /signup/migrate/execute` | `{ phone, country_code, pin (**the NEW pin the customer chooses**), device_no }` → `{ success, token, refresh_token, user, synced }`; internally: validate in Samilgo → rebind the device (old device deactivated) → create the user in BaaS → return tokens |
| 5 | login normally | Moe writes `POST /auth/login { phone, country_code, pin, device_no }` |

His rules: never concatenate the country code into `phone`; the steps must run in order (`execute`
fails without a verified OTP); `device_no` must be the same UUID on every later login (one device /
one account); the old phone stops working the moment step 4 succeeds.

**What changed in the app for this (2026-09-27 late):** the PIN at step 4 is a **new** PIN, not the
old app's one — so `Otp {flow:'migrate'}` now only verifies the code and hands over to
`CreatePin {flow:'migrate'}`, which asks for PIN + **confirm** with the normal strength rule, sends
`execute`, marks the device bound and then signs in. `LoginScreen` no longer carries the typed PIN
into the Otp route. (The earlier build sent the login PIN straight to `execute` from the Otp screen —
that was wrong against this spec.)

**Moe also blames the order of operations:** running `/rebind/execute` **before** migrating put the
Samilgo device record into a state where `change_device_id` then demanded a fresh OTP — which is what
produced the raw-SEM errors above. Rebind is only for a customer who is **already migrated** and
changed phones. Our Login screen already has the right order (login → on refusal `migrate/check` →
migration), and rebind stays a manual footer link.

**Open on step 5:** Moe names `POST /auth/login { phone, country_code, pin, device_no }`, the app
uses `POST /signup/login-sync` with the same fields. Probed 2026-09-27: `/auth/login` answers a flat
`401 {"error":"Invalid credentials"}` for both that body and the old `{phone,password}` one, i.e. it
gives no usable signal, while `login-sync` answers precisely (`404 "Customer not found"`,
`401 "Invalid PIN"`) and is the only one that returns `samilgo_customer_id` / `synced`. **The app
stays on `login-sync`** — ask Moe which one is authoritative after a migration.

**Moe's diagnosis (2026-09-27, his own message) — server-side, no app change needed.** Samilgo's
validation answers `resp_code:"0"` (Approved) but carries **no `cust_id`**, only a status string —
the same thing this file recorded on 2026-09-22 for `mobile_app_cust_validation`. His
`migrate/execute` insists on it (`resp_data?.cust_id || null` → `404 "Customer not found in
Samilgo"`), while `migrate/check` only reads `resp_code`, hence the contradiction. His fix: accept
the validation without `cust_id` and fetch the id through the enquiry API instead. When it is
deployed, re-run `7782801780` and finally capture **`execute`'s success shape** (token? `synced`?),
which is still unconfirmed. Note this does **not** touch the rebind blocker
(`CMS_Admin_Service.80`, no device row in CMS) — that is a separate ask.

**Correction to the note above:** `migrate/check` does **not** answer `already_migrated` for
everyone — that is only true for numbers that already exist in the BaaS DB. For a genuine old-app
(Samilgo-only) customer it answers `can_migrate:true`, so the flow is reachable and the app's
branching is right. The blocker is the server contradicting itself: **`check` finds the account and
`execute` says "Customer not found in Samilgo"** for the same number, one minute apart — the two
endpoints are clearly not looking in the same place. That is the single thing Moe has to fix for
migration to work; everything on the app side (check → SMS OTP → PIN → execute with `device_no`) is
wired and verified on device.

**Order on the Login screen: `login-sync` first, migration only if it refuses** (user, 2026-09-27
late: "pehle login ki api hit then migration"; a pre-login `migrate/check` was tried first and
reverted the same evening). `LoginScreen.onContinue()`:

- `login-sync` succeeds → session opens. If it carried a `samilgo_customer_id`, `startMigration()`
  runs before the session is used (the rule above).
- `login-sync` is **refused** (phone mode) → `migrationPending()` → `POST /signup/migrate/check`.
  `can_migrate:true` → straight into the migration (send-otp → Otp `flow:'migrate'` → execute with
  the PIN just typed → sign in). This is exactly the old Samilgo-only customer, who gets
  `404 "Customer not found"` / `401 "PIN not set"` from login-sync but `can_migrate:true` from check.
- Anything else (already migrated, unknown number, or the check itself failing) → the login error is
  shown as before. The check can never block or replace a working sign-in.

The old post-login trigger is still in place as a second net: a `login-sync` that answers with a
`samilgo_customer_id` also sends the customer into `startMigration(…, checked=false)`, which does its
own check first. On prod today `migrate/check` answers `already_migrated:true` for every number in the
DB, so in practice this new step is a no-op until Moe fixes it (see the table above).

Code: `portalAuth.isSamilgoCustomer()` + `SignInResult.migrate` (carries the PIN) →
`authSlice.signInWithPin` returns `{ migrate }` **without** finalizing → `LoginScreen.startMigration()`
(check + send-otp, with a ProcessingDialog) → `Otp {flow:'migrate', pin}` → execute + sign-in on the
success sheet ("Account Moved"). A failed execute shows "Migration Failed" and stays — no preview
path. `markDeviceBound` writes the `phone:device_no` pair to AsyncStorage `appo_device_bound_v1` and
`alreadyBound()` skips the whole thing next time, so a customer is migrated once per phone; swap that
local guard for the server's own code when Moe returns one. The rebind flow is untouched and still
reachable from the Login footer ("Using a new phone? Rebind this device").

**Untestable until the server cooperates:** prod returns `samilgo_customer_id: null` for every login
today (including Moe's own old number `+507 63516303`, which additionally cannot log in at all —
`401 "PIN not set. Please reset your PIN."`), `migrate/check` answers `already_migrated: true` for
every number in the DB, and both `migrate/send-otp` and `forgot-pin/send-otp` are rate-limited
(`500 {error:"Failed to send OTP", detail:"…validate_otp_trigger_limit…"}`). The proposal and the
list of what the server must return is in `docs/18-migration-flow-proposal.md`.

**Live login probe on prod (2026-09-27, read-only, one attempt per number — no OTP, no writes):**

| call | answer |
|---|---|
| `check-phone` unused number | `200 {exists:false, next_step:"send_otp"}` |
| `check-phone` the user's `+92 3002522885` | `200 {exists:true, redirect:"login", kyc_status:"pending"}` |
| `login-sync` unused number | `404 {error:"Customer not found. Please sign up first.", redirect:"signup"}` |
| `login-sync` without a pin | `400 {error:"Phone and PIN required"}` |
| `login-sync` the user's number + wrong pin | `401 {error:"Invalid PIN"}` |

Three things follow. (1) **No `code` field on any error** — only English prose, so the branching in
`portalAuth` must keep reading the text until Moe adds codes (the ask is §3.2 of doc 18). (2) The
user's number now answers **"Invalid PIN", not "PIN not set"** — a PIN exists on it, so the earlier
`forgot-pin` half-failure did land a PIN in the BaaS DB. (3) `device_no` was sent as a **completely
foreign UUID** and the server still answered on the PIN, never `DEVICE_MISMATCH` — so BaaS checks the
PIN first and, on this evidence, does not verify `device_no` at all. That is why the rebind flow has
no visible effect on login; still open with Moe.

**The old app's login body does not work on BaaS (tried 2026-09-27, dummy MPIN).** The SEM envelope
(`req_header_info`/`device_info`/`request_key{request_type:"mobile_app_cust_login"}`/`request_data
{inst_id,device_no,mobile,mpin}` + SHA512 `check_sum`) was POSTed to `/mobile_app_cust_login`,
`/apigateway/…`, `/api/…`, `/api/v1/…` and `/api/v1/sem/…` on the BaaS host — **all 404 `Cannot POST`**;
BaaS does not host the gateway's request-type dispatch at any path. Fed to `/api/v1/signup/login-sync`
the envelope is simply ignored (`400 "Phone and PIN required"`). Field names are **not** aliased
either: `mobile`/`mpin` → 400, only `phone` + `pin` are read. And `country_code` is part of the
lookup — `phone:"+923002522885"` or `phone` with no `country_code` both answer `404 "Customer not
found"`, so the app must keep sending the **bare local number + `country_code`** (it does).

**Old-app (SEM) features vs BaaS — probed 2026-09-27, no token (so a 401 proves only that the route
exists; nothing could be written).** Mounted: `/accounts`, `/accounts/balance`, `POST /accounts`,
`/me`, `/transactions`, `/cards` (list), `PATCH /cards/:id`, `/signup/card-product`,
`/signup/request-card`, `/wa-pay/cards/{phone}` (public, 200), `/wa-pay/cards/link`,
`/wa-pay/bank-accounts/link`, `/signup/kyc-status`. **Not mounted at all** (Express `Cannot …`), i.e.
features the old app had and BaaS cannot serve yet — Moe's work, not the app's:
`GET /cards/:id` (single card; only the list + PATCH exist), `/cards/:id/default`
(`mobile_app_set_default_card` — why "Default" stays a device preference), card PIN in any shape
(`/cards/:id/pin`, `/set-pin`, `/change-pin`, `/pin/reset` — old `mapp_setpin` / `mapp_forgotpin` /
`sem_mapp_pin_change`), `/cards/:id/limits` + `/cards/:id/settings`
(`mobile_app_cms_get|edit_entity_limit_info`), `/cards/:id/transactions` and `/cards/:id/statement`
(`mapp_card_mini_stmt`), `/advanced-banking/card-to-card` (`mapp_card_cardtocard`), every top-up
shape tried (`/cards/:id/topup`, `/advanced-banking/topup`, `/add-money`), `PUT /me` and
`POST /me/avatar` (`mobile_app_edit_cms_customer_data` + profile-image upload). Also re-confirmed:
`GET /visa-issuing/cards/:id` and `.../unblock` answer `500 password authentication failed for user
"root"` **without a token** — that module queries the DB before checking auth.

## Forgot PIN + Device Rebind — BaaS v2.0 (current, 2026-09-26)

`D:\AppO-Docs\Forgot_PIN_Device_Rebinding_API.pdf` — "Forgot PIN & Device Rebinding API v2.0
(Updated: Samilgo Twilio SMS OTP)", Moe, 2026-09-25. **Supersedes the SEM v1.0 doc** ("Api For
Forgot Pin and Device Rebinding", `mobile_app_forgot_mpin` / `mobile_app_change_device_id` called
directly) that the first cut was built on; the app no longer calls SEM for these flows at all.
BaaS wraps Samilgo: the OTP is a **Samilgo Twilio SMS** (signup stays WhatsApp), Samilgo sends and
verifies it, BaaS then resets the PIN / swaps the device on Samilgo **and** in its own DB — so the
new PIN works for `login-sync`, and the "customer not on SEM" problem below is BaaS's to solve
internally. All under `/api/v1/signup/`, all with `x-api-channel: mob`, no Bearer:

| step | Forgot PIN | Rebind | body |
|---|---|---|---|
| 1 | `forgot-pin/validate` | `rebind/validate` | `{ phone, country_code }` → `{success, exists, message}`; **404 `{error:"Customer not found"}`** |
| 2 | `forgot-pin/send-otp` | `rebind/send-otp` | `{ phone, country_code }` → `{success, message:"OTP sent via SMS", channel:"sms", expires_in:"5 minutes"}` |
| 3 | `forgot-pin/verify-otp` | `rebind/verify-otp` | `{ phone, country_code, otp }` → `{success, message}`; 400 `{error:"Invalid or expired OTP"}` |
| 4 | `forgot-pin/reset` `{ phone, country_code, new_pin, confirm_pin, device_no }` | `rebind/execute` `{ phone, country_code, device_no }` | → `{ success, message, samilgo_status }` |

`phone` = bare local number, `country_code` = "+92" style, `device_no` = the same UUID as
create-pin (`getDeviceNo()`). Wrappers: `portal.signup.forgotPin.{validate,sendOtp,verifyOtp,reset}`
and `portal.signup.rebind.{validate,sendOtp,verifyOtp,execute}`. Screens: Login (phone mode)
"Forgot PIN?" → `ForgotPin` (validate → send-otp; 404 → "No AppO wallet is registered on this
number") → `Otp` flow `'reset'` (verify-otp) → `CreatePin` `{flow:'reset', mobile, cc}` (reset) →
Login. Rebind: Login "Rebind this device" → `PhoneEntry` mode `'rebind'` (validate → send-otp) →
`Otp` `'rebind'` (verify-otp → execute) → Login. `api/baas.ts` `run()` already turns 4xx bodies and
200 `{success:false}` into `BaasError` with the server's words; screens read `e.status === 404`.

**Live on prod, 2026-09-26, the user's own `+92 3002522885` (debug build + console on the emulator):**
- Forgot PIN: `validate` 200 → `send-otp` 200 (SMS **did** arrive, Twilio works for +92) →
  `verify-otp` 200 "OTP verified. Set new PIN." → **`reset` → 500 `{error:"Samilgo PIN reset
  failed", detail:"Unknown error"}`**. A wrong/old code gives 400 `Invalid or expired OTP` with a
  `detail` that leaks `auth_cms_card_order_data_validate_condition` (told Moe). Each send-otp
  invalidates the previous code — always type the newest SMS.
- Rebind: `validate` 200 → `send-otp` 200 → **`execute` → 500 `{error:"Samilgo rebind failed",
  detail:"…mapp_otp_verified_table_record.otp_status=='1' is False…"}`** — that run had skipped
  `verify-otp` because the user typed the test code `123456` in the debug build (see below); a
  real-code run is still pending.
- `login-sync` afterwards → 200 with **`samilgo_customer_id: null`, `synced: null`** — BaaS itself
  says this customer has no Samilgo record, which is why both step-4 calls fail. Open with Moe:
  why `create-pin` did not register him on Samilgo; whether `device_no` is stored in BaaS too or
  Samilgo only; whether `login-sync` passes `device_no` to Samilgo (it takes none today, so rebind
  has no visible effect on login); return Samilgo's real `resp_info` instead of "Unknown error".
  Also seen the same session: `GET /visa-issuing/cards/:id` → 500 `password authentication failed
  for user "root"` (prod DB config of the Visa module; app tolerates it, Visa list empty).
- Unknown: which PIN the user logged in with afterwards (old, or the "failed" new one → BaaS DB
  half-updated). Ask before assuming.

**Hardening the same day ("what is the if its faild should show failed"):** reset/rebind are
server-authoritative, so every preview path was removed from them — a rejected `execute` shows the
failed sheet titled **"Rebind Failed"** (`failTitle` state in `OtpScreen`), a rejected `reset`
shows the error on the PIN screen and stays, validate/send-otp errors stop the flow. The `123456`
test bypass in `OtpScreen` is now **signup-only** (`&& flow === 'signup'`), and only in `__DEV__`
since `PREVIEW_MODE` is false. Moe's request/response doc: `docs/16-auth-requests-for-moe.md`
(v2.0 bodies + app code). `ENV.API_BASE_URL` (SEM host, `api.appopay.com`) is no longer needed by
these flows; it stays whatever the user set.

### The SEM v1.0 attempt (2026-09-25, kept for history)

Built first against the client's SEM doc (host `api.appopay.com`, `cust_validation → send_otp →
verify_otp → forgot_mpin | change_device_id`, wrappers `forgotMpin()` / `changeDevice()` still in
`authService.ts`). Live on the emulator it stopped at step 1: the user's number is a customer on
BaaS prod (`check-phone` exists) but on **neither SEM host** (UAT and prod `resp_code 96`), while
the client's `63516303` and the doc's `7782801780` are on UAT SEM — i.e. BaaS `create-pin` had not
created the Samilgo customer. Reported to the user for Moe; the v2.0 doc (BaaS wrapping Samilgo)
arrived the same day.

## [HISTORY — v7 rebind is BaaS] Device rebind — "Tap to Rebind Your Device" (2026-09-23, SEM, mirrors the client's Kotlin app)

The client's own customer APK (`com.customer.chen_chen`, decompiled to `scratchpad/chen_src`) does
device binding entirely over SEM: login `mobile_app_cust_login` sends `device_no` (a UUID derived
from `ANDROID_ID`, cached in `device_id.xml`), and when SEM answers **500 "already binded to other
deviceId"** the login screen's always-present **"Tap to Rebind Your Device"** opens a sub-flow —
number → `mobile_app_cust_validation` → `mobile_app_send_otp` (SMS) → `mobile_app_verify_otp` →
`mobile_app_change_device_id` `{ inst_id, device_no, mobile:<local, no cc>, app_type:"@CUSTOMER_APP" }`
→ "Device Rebind Successfully". The rebind is gated by the **SMS OTP only** — no MPIN, no token.

The app now mirrors that flow on the **SEM switch** (the user asked for "APK jaisa … SEM use karlo"):
- **Entry point:** `LoginScreen` has a "Using a new phone? **Rebind this device**" link →
  `navigation.navigate('PhoneEntry', { mode: 'rebind' })`. The BaaS password sign-in above is
  untouched — rebind only re-links the SEM device id.
- **`PhoneEntry` (`mode:'rebind'`)** now runs on SEM: `isCustomerRegistered` (`mobile_app_cust_validation`,
  number must already have a wallet) → `sendOtp` (`mobile_app_send_otp`, **SMS not WhatsApp** — copy
  says so) → `Otp`.
- **`Otp` (`flow:'rebind'`)** verifies with SEM `verifyOtp` (`mobile_app_verify_otp`), then
  `changeDevice` (`mobile_app_change_device_id`) → back to `Login`. Resend also uses SEM.
- Signup/reset paths are unchanged (still BaaS). All four SEM calls are unauthenticated (no session),
  so no key bootstrap is needed; `ALLOW_PREVIEW` still lets the test code `123456` walk the flow.
- **SEM is now pointed at production** (2026-09-23, user: "SEM rakho"): `API_BASE_URL` in `env.ts` =
  `https://api.stuffrspay.com/apigateway/` (was UAT `https://api.appopay.com/`). Confirmed base from
  the client's own APK Retrofit (`@POST("mobile_app_*")`, so `${base}${request_type}` matches our
  httpClient). This is required because customers live on prod SEM — on UAT the rebind number is
  "not found". **This routes ALL SEM calls to prod** (rebind OTP + change_device_id, Add Card SEM,
  step-up OTP, forgot MPIN, cust_validation); BaaS is untouched (still `baas.appopay.com` UAT). So the
  old rule "never run SEM writes against production" now applies to the whole SEM surface — **don't
  execute `change_device_id` / card-link / OTP-consuming calls live without the user's OK**; the
  client tests rebind on his own number. Revert value is in the `env.ts` comment.

## [HISTORY — v7 rebind is BaaS] Rebind moved back to SEM + the real rebind blocker (2026-09-27)

User's call: **"rebind follow main semigo use hoga"** — so the rebind flow no longer goes through
BaaS, it calls the Samilgo (SEM) switch directly, exactly like the client's Kotlin app:

    PhoneEntry {mode:'rebind'}  authService.isCustomerRegistered  → mobile_app_cust_validation
                               authService.sendOtp                → mobile_app_send_otp (SMS)
    Otp {flow:'rebind'}        authService.verifyOtp               → mobile_app_verify_otp
                               authService.changeDevice            → mobile_app_change_device_id
                                                                      { inst_id:"AP", device_no, mobile, app_type:"@CUSTOMER_APP" }

No BaaS token is involved; the whole sub-flow is gated by the SMS code only. `portal.signup.rebind.*`
(BaaS v2.0) is left in the code, unused, if we ever switch back. The `123456` bypass stays signup-only,
so a failed rebind shows "Rebind Failed" — never a fake success. Forgot PIN and migration are
unchanged (still BaaS).

**Why BaaS's rebind was failing — root cause found.** On the phone (1.9.8, real SMS code) the BaaS
path ran `rebind/validate` 200 → `send-otp` 200 → **`verify-otp` 200 "OTP verified. Confirm device
rebind."** → `rebind/execute` **500 `{error:"Samilgo rebind failed", detail:"Unknown error"}`**. The
same call straight on SEM UAT answers with Samilgo's own words:

    HTTP 500  resp_code 96 · reject_code "CMS_Admin_Service.80" · reject_module "CMSApiEng"
    app_err_desc "The customer id : 000000000000186 not found in Device Info."
    app_corrective_action "Delete the exiting customer and register a new customer"

So `63516303` **is** a CMS customer (id `000000000000186`) but has **no row in CMS's device table** —
there is nothing to rebind, which is what BaaS hides behind "Unknown error". Note this is already
progress: the older note in this file (`change_device_id` → "The MobileNumber provided in the input
was not found") no longer applies — the number resolves now.

**`device_info` is not the fix (settled empirically, don't retry).** The switch's "Device Info" is a
CMS table, not the envelope's `device_info` block. Three bodies were sent to
`https://api.appopay.com/mobile_app_change_device_id` and **all three answered the identical
`CMS_Admin_Service.80`**: (1) the reference app 1:1 — root order `req_header_info, digest_info,
device_info, request_key, request_data`, `device_info` all "NA", 17-digit `request_id`; (2) the same
with real `manufacturer/model/version`; (3) our own order with real values. `request_data` for this
call is exactly `{inst_id, device_no, mobile, app_type}` in the reference too — there is no extra
field to add.

Two app-side changes were still made from this, both verified type-clean:
- `utils/device.ts getEnvDeviceInfo()` now sends the **real** values on every SEM request —
  `{name:"NA", manufacturer:"samsung", model:"SM-A042F", version:"14", os:"Android"}` shape, i.e. the
  one the reference app uses on its UMPS/HCE calls. `name` stays "NA" (the Android device name needs a
  runtime permission and the switch never reads it).
- `api/envelope.ts` root key order was changed to put `digest_info` **second**, to match
  `CommonOtpFragment.makeJsonRequest`. **Read the correction below before trusting that.**

**Correction after reading the whole reference tree (2026-10-02).** `CommonOtpFragment.makeJsonRequest`
is the **outlier**, not the pattern. It builds `mobile_app_change_device_id` and really does put
`digest_info` second — but **102 other envelope constructions in that app put it LAST**, including
every one that matters here: `mobile_app_cust_login` (`IsExistInSwitchViewModel`),
`mobile_app_send_otp` / `cust_validation` (`NumberActivity`), signup (`CustSignUp.kt`), and all the
UMPS/HCE builders. So our envelope matches the rebind call and differs from login, OTP, register and
the rest. **It makes no difference** — A/B'd live on `/superapp` the same day, both orders give
byte-identical answers (`cust_validation` → `CMS_Admin_Service.80` with the same text;
`send_otp` → `CMS_Admin_Service.8`), i.e. the gateway does not validate checksum ordering. Leave it
alone unless the switch ever starts rejecting one; this is noted so nobody "fixes" it in the wrong
direction on the belief that second is what the old app does.

**For Moe:** create the CMS device row for customer `000000000000186` (`+507 63516303`), or make
`mobile_app_change_device_id` upsert when the row is missing; and make BaaS `rebind/execute` return
Samilgo's real `resp_info` (`reject_code` + `app_err_desc`) instead of `detail:"Unknown error"`.

## UnionPay HCE SDK integrated (2026-09-30) — device half done, switch half not

User: *"D:\AppO-Docs is folder main app k folder main libs k folder k ander sdk pari pem wali wo
integrate karni hai is project main"* — i.e. `AppO-Docs/CustCheChen-master/app/libs/
SDKenhancement2.08-pm.aar`. That is the **right** file, and the earlier memory note saying
"`-release` is the one that ships" was **wrong for 2.08**: the client's own `app/build.gradle.kts`
has `implementation(files("libs/SDKenhancement2.08-pm.aar"))` **active** and the `-release` line
commented out. 2.08 is also newer than the 2.0.5 in `AppO-Docs/"union pay"`.

**What the SDK actually is:** AAR package `com.abl.upi.hcesdk`, classes under `com.upi.hcesdk.*`
(104 classes), minSdk 19 / targetSdk 33, hardened by Bangcle (`libbangcle_crypto_tool.so`), ships
4 certs in `assets/`. **It bundles none of its dependencies** — four had to be added, all at the
reference app's exact versions (do not bump without testing a real tap):

| dependency | why (found the hard way) |
|---|---|
| `com.j256.ormlite:ormlite-core/android:5.1` | the SDK's token + transaction DB |
| `org.bouncycastle:bcprov-jdk15on:1.60` | crypto |
| `com.google.guava:guava:26.0-android` | `com.upi.hcesdk.security.KeyCache.<clinit>()` builds a `CacheBuilder` — **R8 fails outright without it**, and a debug build would `NoClassDefFoundError` on the first tap |
| `com.google.code.gson:gson:2.11.0` | `com.upi.hcesdk.mpp.comm.message.*` are `@SerializedName` + Gson-parsed |

**Three build traps, all now fixed in `android/app/build.gradle` / `proguard-rules.pro`:**
1. `configurations.configureEach { exclude group: "com.google.guava", module: "listenablefuture" }`
   — CameraX/ML Kit pull the **empty** `listenablefuture:1.0` marker, which declares the same
   `ListenableFuture` as real Guava → `checkReleaseDuplicateClasses` fails. An exclude *inside* the
   guava declaration does **not** work, because the stub arrives through the other libraries.
2. `-dontwarn javax.persistence.** / org.slf4j.**` — ORMLite's two optional integrations; R8 fails
   the release build with "Missing class javax.persistence.Version / org.slf4j.Logger" without them.
3. A comment containing a Windows path with `\u` (`…\union pay\`) makes the IDE's gradle linter
   error "Did not find four digit hex character code" — write such paths with forward slashes.

**Files added:**
- `android/app/libs/SDKenhancement2.08-pm.aar` (2.5 MB)
- `android/app/src/main/res/xml/apduservice.xml` — the AIDs, copied verbatim from the reference:
  PPSE `325041592E5359532E4444463031` + UnionPay `A000000333010101/…102/…103`. **Do not change them**
  — the SDK is provisioned against them. `requireDeviceUnlock="false"`.
- `android/app/src/main/java/com/appopay/hce/Hce.kt` — SDK lifecycle + CDCVM state.
- `…/hce/ApduService.kt` — `HostApduService`; nothing but the hand-off to `processApdu`.
- `…/hce/HceModule.kt` — RN module `AppoHce`, registered in `AppoNativePackage`.
- `src/services/hce.ts` — the typed JS wrapper.
- `MainApplication.onCreate()` calls `Hce.init(this)`; manifest gains `NFC` permission, the two
  optional `android.hardware.nfc{,.hce}` features and the `.hce.ApduService` service.

**Two deliberate departures from the reference app** (don't "fix" them back):
- **CDCVM is real, not hardcoded.** The reference passes `CDCVMResult(true, PASSCODE,
  MOBILE_APPLICATION)` on *every* tap — i.e. it tells the terminal the cardholder was verified even
  when nobody authenticated, which would let anyone holding the phone tap above the no-CVM floor
  limit. `Hce.cdcvm()` instead uses: an in-app PIN/biometric within **5 min** → PASSCODE/
  MOBILE_APPLICATION; else a secure, currently-unlocked device → SCREEN_UNLOCK/MOBILE_DEVICE_OS;
  else **not verified**, so the terminal asks for the PIN on its own keypad. JS arms it with
  `hce.setCardholderVerified(true)` right after a real PIN check — never speculatively.
- APDU bytes are not logged (they carry the token cryptogram), and a failure answers **6984**
  ("command not allowed") rather than null.

**Verified 2026-09-30:** `npx tsc --noEmit` clean; `:app:assembleDebug` and `:app:assembleRelease`
(arm64) both green. In the **release** APK after R8 + resource shrinking: `lib/arm64-v8a/
libbangcle_crypto_tool.so` present, the 4 `assets/*.cer` present, `com/upi/hcesdk/…/HceApiService`,
`KeyCache`, `com/appopay/hce/{Hce,ApduService,HceModule}`, `processApdu`, `cardProvision`,
`replenishTokenLUK` all survive, and the manifest carries `hce.ApduService` +
`HOST_APDU_SERVICE` + `BIND_NFC_SERVICE`. **`apduservice.xml` is renamed to `res/Ru.xml`** by
resource shrinking — that is normal, check for the AID string, not the filename.
`com/google/common/cache/CacheBuilder` does **not** appear as a string because R8 obfuscates Guava;
that is expected, the reference is rewritten consistently.

**x86_64 — corrected on the emulator 2026-10-01.** The 2.08 AAR ships
`libbangcle_crypto_tool.so` for arm64-v8a, armeabi-v7a, armeabi, mips, mips64 and **x86** but **not
x86_64**, and this file previously predicted that `Hce.init()` would therefore fail there. **It does
not.** Running the x86_64 debug APK on the Pixel_8 emulator logs:

    HCE SDK 2.08 initialised, wallet 39990296

So `HceApiService.initialize()` does **not** load the native library — Bangcle's `.so` is loaded
lazily, at the first operation that actually needs native crypto (provisioning / `processApdu`).
`HceModule.status()` will therefore report `ready: true` on the emulator, which is honest about init
but says nothing about whether a tap would work. Expect the `UnsatisfiedLinkError` later, on
`cardProvision` or the first APDU — not at startup. Nothing is lost either way: tap-to-pay still needs
NFC hardware and a POS terminal. `Hce.init` never throws, so the app is unaffected regardless.

**Size + the dead-ABI trim.** `packagingOptions { jniLibs { excludes += lib/mips, lib/mips64,
lib/armeabi } }` was added: the per-ABI splits ignore those, but the **universal** APK packages every
ABI it finds, so it was carrying 2.1 MB of libraries no phone can load. Full `assembleRelease`
verified across all four outputs (2026-09-30):

| APK | size | HCE native lib |
|---|---|---|
| arm64-v8a | 40.7 MB (was 40.6) | arm64-v8a ✓ |
| armeabi-v7a | 34.1 MB | armeabi-v7a ✓ |
| universal | 100.9 MB (103.0 before the trim) | arm64-v8a, armeabi-v7a, x86 |
| x86_64 | 41.5 MB | **none** — see above |

So the whole SDK costs the shipping arm64 APK about **0.1 MB**.

### The UMPS switch half — bodies recovered from the old app, not from a doc

The bodies are in **no document Moe has sent**. The user's call was *"chusChen main hoga waha sy nikal
lo"* — read them off the client's own Kotlin app, which calls the same switch. Done; they are wired in
`src/services/umps.ts`, one function per request type, each with the reference file it came from:

| request type | request_data | read from |
|---|---|---|
| `decrypt_cms_card_num` | `inst_id, device_no, mobile_num, cust_id, card_ref_num` → clear PAN (`d_card_num`) | `TokenWorker.clearRequestBody` |
| `umps_token_request` | `device_id, card_num, use_case_indicator:"HCE", expiry_date, sdk_properties` → `resp_data.trxInfo.hceInfo.cardInfo` | `TokenWorker.buildTokenRequest` |
| `umps_replenish_token_luk` | `device_id, token, luk_secret` → `resp_data.trxInfo.tokenKey[]` of `{atc, limitedUseKey, limitedUseKey2, derivationData, dekID, ttl}` | `LukRequestWorker.lukRequest` |
| `umps_token_state_update` | `inst_id, device_id, token, token_action` (`ACTIVE`/`SUSPEND`/`DELETE`) | `TokenWorker.buildTokenStateUpdateRequest` |
| `fetch_umps_hce_card_info` | `inst_id, card_ref_num` | `HceVirtualToken.buildCardInfoRequest` |
| `umps_additional_processing_result` | `device_id, token, qr_code_type, qr_code_payload, txn_amount, txn_currency, merchant_name, payment_status` | `CardDetailActivity.sendResultToServer` |
| `umps_cardface_downloading` | `inst_id, cardface_id` → `cardfaceData` | `CardfaceDownloader` |

**Four things that were not guessable and matter:**

1. **UMPS uses a third envelope shape.** `{ digest_info:"NA", device_info, request_key{request_type,
   request_id, check_sum}, request_data }` — **no `req_header_info` at all**, and the checksum goes
   *inside `request_key`*, not the header. `UMPS_TYPES` in `api/endpoints.ts` + a branch in
   `api/envelope.ts` handle it, next to the existing Didit `DIGEST_ONLY_TYPES` branch.
   `decrypt_cms_card_num` is the exception — a normal header-carrying SEM call.
2. **`luk_secret` comes from the SDK, not the server.** `HceApiService.tokenValidForProcessing(token)`
   returns `ChekcLUKResult { needReplenishTokenLUK, lukSecret }`. The reference got at it by
   Gson-serialising the result; `HceModule.lukStatus()` reads the getters directly.
3. **Two different "tokens".** `umps_*` calls take the **switch's** card token
   (`card_token_info[].card_token`, `use_case_indicator == "HCE"`), while the SDK takes its **own
   local** token id. Mixing them silently fails. `CardSummary.card_token_info` was added to
   `api/types.ts` for this — and the switch sends the bare string **`"CARD TOKEN NOT FOUND"`** in that
   field instead of an empty array when there is no token (the reference needed a custom Gson
   deserializer for it), so always read it through `umps.hceCardToken(card)`, never by indexing.
4. **UMPS needs the SEM Bearer token**, which `authService.ingestSession()` installs after a switch
   sign-in — so HCE only works while the customer is signed in through Samilgo. That is a side benefit
   of the SEM-only login.

**The flow, in `services/hce.ts`** (mirrors `TokenWorker` / `LukRequestWorker`): `provisionCard()` =
SDK properties → `decrypt_cms_card_num` → `umps_token_request` → SDK `cardProvision` → set default.
`replenishIfNeeded()` = SDK `lukStatus` → `umps_replenish_token_luk` → SDK `replenishTokenLUK`.
`removeCard()` = switch `DELETE` then the local token. Everything those need is already in the switch
sign-in (`CustomerProfile.cust_id` / `primary_mobile_num`, `CardSummary.card_ref_num` / `exp_date` /
`card_token_info`), so the card-level wrappers `provisionFromCard()`, `syncKeysForCard()`,
`removeFromCard()` and `isTokenised()` take a `profile` + `CardSummary` and nothing else.

**What is still not done: the UI.** No Tap-to-Pay screen exists, so **nothing imports
`services/hce.ts` yet and Metro therefore leaves it and `umps.ts` out of the JS bundle** — a string
scan of the release bundle finds the request types (they live in `api/endpoints.ts`, which *is*
imported) but not `use_case_indicator` / `luk_secret` / `AppoHce`. That is not a build fault; it is
dead code until a screen calls it. The Kotlin half **is** in the APK either way, because the manifest
references `ApduService` directly.

**RESOLVED 2026-10-10 (user): the `99` is gone with the `-release` SDK, and wallet id `39990296` + the AAR's certs work under
`com.stuffrs.superapp` exactly as in the old app — the two "blocked on Moe" items below are closed.**
**SDK build: `-release` since 2026-10-09 (1.10.23)** — the `-pm` build uses UnionPay's TEST key (publicKeyID 2), which prod refuses with 99; see the 1.10.23 release note.

**Still blocked on Moe** — note the UMPS-bodies item is now **closed** (they came out of the old app),
so only two remain, and neither is app work: wallet id `39990296` was registered for the old app —
confirm it applies under `com.stuffrs.superapp`, and what the UnionPay wallet **certification** status
is; and the certs inside the AAR are **expired** (`*.unionpayintl.com`, DigiCert to Dec 2020, Symantec
to Dec 2019), so if the SDK pins them, provisioning cannot work until UnionPay reissues. JS can
override the wallet id with `hce.init(walletId)` — no rebuild needed.

**None of the UMPS calls have been executed.** Every one of them writes on shared production Samilgo
(`umps_token_request` provisions a real token against a real card, `umps_token_state_update` deletes
one), so they need the user's explicit OK first — and a real tap needs an NFC phone plus a POS
terminal, which no emulator can stand in for.

### Testing an HCE tap — the recipe (2026-09-30)

**First, does the phone even have NFC?** The usual test phone is the **SM-A042F (Galaxy A04e)**, and
Samsung's A0x entry line generally ships **without NFC** — if so, no tap can be tested on it at all and
another handset is needed. Confirm before anything else:

    adb shell pm list features | grep nfc     # need android.hardware.nfc AND .nfc.hce

**How a tap actually runs:** terminal field → phone NFC → Android matches an AID from
`@xml/apduservice` → binds `ApduService` → `processApdu()` → response bytes. Entirely native, no JS.
The screen must be **on** (NFC polling stops with the screen off) but the **lock screen is fine**,
because `requireDeviceUnlock="false"`.

**Four prerequisites, all of which fail silently as a declined tap if missed:**
1. A **Samilgo sign-in** — UMPS refuses without the SEM Bearer.
2. A **provisioned token** (`provisionFromCard()`), which is still gated on Moe's two answers.
3. **LUK keys** (`syncKeysForCard()`) — one tap spends one key; out of keys → `NoMoreTokenException`
   → we answer `6984` → the terminal declines.
4. The app must be the phone's **default payment app** (Settings → Connections → NFC → *Tap and pay*).
   This matters more than it looks: Google Wallet / Samsung Pay also claim the PPSE AID, and only the
   default service receives payment-category taps. `hce.status().defaultPaymentApp` reports it.

**What can be checked without a POS terminal, in increasing order of fidelity:**
- **AID registration** — testable today, no terminal:
  `adb shell dumpsys nfc | grep -i -A5 "appopay\|ApduService\|325041592E"` should list the four AIDs
  against `com.stuffrs.superapp/com.appopay.hce.ApduService`. This proves the manifest side.
- **A second Android phone** running an EMV/NFC reader app can select the PPSE and see whether the SDK
  answers — proves the APDU path is alive, not that a payment works.
- **A USB contactless reader (ACR122U) + `pyscard`** — send SELECT PPSE
  `00 A4 04 00 0E 32 50 41 59 2E 53 59 53 2E 44 44 46 30 31 00`. A `6F…` (FCI) reply means the SDK is
  talking; `6984` means the path is right but there is no token/LUK behind it.
- **A real approved/declined payment** needs a UnionPay contactless terminal from Moe/Samilgo.

**Deliberate gap that will bite during terminal bring-up:** `ApduService` does **not** log APDU bytes
(they carry the token cryptogram) — the reference app dumps them to plain logcat, which is wrong in a
release build. A `__DEV__`-only hex/TLV trace is the right fix when bring-up starts, and there is also
no screen to trigger provisioning from yet (nothing imports `services/hce.ts`).

## Samilgo `mobile_app_cust_register` — the authoritative payload (Waseem, 2026-09-28)

Waseem (Samilgo) sent the real request body; the app now matches it **key for key and in the same
order**. Two things an earlier guess had wrong:

- there is **no** `name_on_card`, `bin`, `subproduct_id` or `product_id` — the card-product lookup
  that used to run before register was removed from `signupSlice.doCreatePin`;
- **`origin_country` is the country's NAME** ("India") while `country` is the ISO-2 code ("IN").
  The app sends `form.countryName` and `form.countryCode` respectively.

```json
request_data: {
  "inst_id": "AP", "cust_name": "Md Wasim", "phn_no_cc": "+91", "origin_country": "India",
  "is_pep": false, "identity_type": "Identity Card",
  "didit_session_info": { "session_id": "f27ed1ff-…", "session_number": 3629, "workflow_id": "0af30d1a-…" },
  "mobile": "7782801552", "email": "…", "address": "…", "dob": "02101993",
  "national_id": "882075680778", "gender": "M", "marital_status": "M", "country": "IN",
  "device_no": "123e4567-…", "mpin": "123456", "confirm_mpin": "123456"
}
```

`session_number` comes back as a **number**, `dob` is DDMMYYYY, `gender`/`marital_status` are single
letters, `mobile` is the bare local number and `phn_no_cc` carries the plus. The header matches what
`api/envelope.ts` already builds (`api_version 1.1`, `title sem_mapp`, `echo_message test_message`,
16-digit `request_id` starting "52" — `newRequestId()` produces exactly that shape).

**One deliberate difference left:** his `device_info` is all `"NA"`, ours sends the real
`manufacturer/model/version` (the user asked for that on 2026-09-27, and it was proved to change
nothing on `change_device_id`). If a live register is ever rejected, reverting `getEnvDeviceInfo()`
to all-"NA" is the first thing to try.

Waseem also confirmed the **Didit URLs are Samilgo's own** — i.e. KYC runs through
`mobile_app_get_didit_session` / `…_verification_status` on the switch, which is how the app is wired.

## Session security (`src/security/SessionGuard.tsx`)

Per `Designer_Customer_Portal_Full_Features.docx` → "Security Requirement": **5-minute** idle
auto-logout with a warning at **4 minutes** ("Session expiring — Stay logged in"). Wraps
`NavigationContainer` in `RootNavigator`, `enabled={isAuthenticated}`. Any touch anywhere resets the
clock via `onStartShouldSetResponderCapture` (returns `false`, so it never swallows the touch).
Background time counts as idle — the deadline is a wall-clock timestamp re-checked on `AppState`
resume. Taps are ignored while the warning is up; only "Stay logged in" extends the session.

It runs a single 1 s interval that recomputes `Date.now() - lastActivity` each tick, so a stalled JS
thread can delay a tick but can never shrink the warning window. Measured on device 2026-09-22:
last touch 05:26:49 → warning 05:30:49 (240 s) → auto-logout 05:31:49 (300 s), landing on
Onboarding with no cached account. Both thresholds exact.

**What counts as activity — read this before "fixing" a timer that looks wrong.** Only real screen
touches reach `onStartShouldSetResponderCapture`. `adb shell input keyevent`, `screencap`, and
`am start` deep links do **not**, so during a scripted device test the clock keeps running from the
last actual tap — a countdown that looks ~45 s early is almost always this, not timer drift.
The soft keyboard is a separate window too, so its key presses never reach the responder tree;
`keyboardDidShow`/`keyboardDidHide` are bumped to cover the start and end of a typing session, but a
customer who types continuously for 5 min without touching the app surface will still be signed out.

## Step-up OTP before money moves (`src/services/stepUp.ts` + `components/StepUpSheet.tsx`)

`StepUpSheet` renders the 6-digit step. By default it uses `beginStepUp()`, which picks the channel
— **authenticator** (`POST /2fa/verify`) when the customer has 2FA on, otherwise an **SMS OTP**
over the legacy SEM gateway (`sendOtp`/`verifyOtp`). `VisaDirectScreen` uses that default before
`visaAftPayIn`. The preview code `123456` is accepted **only** when the real channel could not send
— never as a bypass of a code that was actually sent.

`TransferAmountScreen` overrides the channel with the sheet's `send` / `verify` props, because BaaS
has its own transfer OTP flow (see below).

## Transfer — the real UAT contract (verified on device 2026-09-22)

The Transaction Flows guide is **wrong about the body key**. UAT answers
`400 {"error":"Missing recipient email or phone"}` for the documented `{ recipient }` and only
accepts **`to`**; the app sends both so either server shape works.

- **Step 2** `POST /advanced-banking/transfer/verify-recipient { to }` →
  `{ step:1, verified:true, recipient:{ name, email, kyc_status }, recipient_account:{ type,
  currency }, sender:{ balance, currency }, message:"Send to <name>?" }` — read `recipient.name`,
  **not** `recipient_name`.
- **Step 4** `POST /advanced-banking/transfer/request-otp { to, amount, description }` → `{ otp_sent }`
- **Step 5** `POST /advanced-banking/transfer/confirm { otp, to, amount, description }` — this call
  **verifies the OTP *and* performs the transfer**, so do not call `/transfer` afterwards;
  `TransferAmountScreen` keeps its result in a ref for the receipt.

`GET /marketing/referral/stats` is camelCase and carries **no referral code**:
`{ success, totalReferrals, totalReward, activeReferrals }`. The Referral screen shows the live
numbers and says "Not issued yet" for the code rather than hiding the screen.

## Marketing customer screens (`src/screens/app/MarketingScreens.tsx`)

`Marketing_Instructions.pdf` §5.1 lists three customer screens the app was missing. All three
endpoints answer on UAT (unlike the offer lists, which return empty):
`GiftCards` (`GET /marketing/gift-cards` + link by number + PIN), `Referral`
(`GET /marketing/referral/stats`, share sheet), `CashbackHistory` (`GET /marketing/transactions`).
Reached from Profile → Banking rows; deep links `appopay://gift-cards|referral|cashback-history`.

## QR pay → coupons & loyalty

`PayMerchantScreen` validates a coupon (`POST /promotions/coupons/validate { code, amount }` — body key
is `code`) and pays the discounted amount; after a **successful** `qrPay` it calls
`POST /promotions/loyalty/earn { merchant_id, amount, user_id }` (only when the QR carried a MID) and
the receipt shows the real points returned. The old receipt row that invented "1% cashback" is gone —
never show fabricated rewards.

## Home screen (current layout, top to bottom)

Wallet card top row, in this exact order (per explicit request): **AppO Social · Send ·
Invoices · My QR · More** (Cash Out was removed; a duplicate tile was removed). Then: Bank
Account banner → AppO Card strip → `HomeDiscovery` (Daily AppO chips: loyalty/coupons/cashback/
stores/Scan&Pay + "Offers Near You" falling back to "Stores Near You" from live marketplace
stores) → services grid (45-item catalogue, real per-category photos) → `HomeFeedPreview`
("Merchants you follow" from `discoverSlice.follows` + `MERCHANTS`, else an invite card opening
Social) → promo carousel → Featured → Quick Actions → Recent Activity.

`HomeDiscovery`/`HomeFeedPreview` live in `src/screens/app/HomeSections.tsx`. `WALLET_ACTIONS`
array and section order live in `HomeScreen.tsx` — **the Bank Account banner and AppO Card strip
must stay directly under the wallet card, above the new Discovery/Feed sections** (moved there
once already after the sections were first added below the services grid).

## Gotcha: the H5 pages live in the APK, Metro does not refresh them (2026-09-28)

"APIs are not hitting in the Social WebView" turned out to be this, not the APIs. `WEB_MODE:
'bundled'` loads `file:///android_asset/web/social/index.html`, i.e. the copy gradle's `copyWebPages`
put into the APK **at build time**. Metro/Fast Refresh only serves the JS bundle, so **every edit to
`web/*` needs a rebuild + install** — otherwise the phone keeps running the old page. Proof from the
device that day: the installed 1.9.8 APK's page was 68,678 bytes and still contained `var PREVIEW`
(the dummy merchants), while `web/social/index.html` in the repo was 65,645 bytes without it. Check
it the same way:

    adb shell pm path com.appopay   →  adb pull <base.apk>
    python -c "import zipfile;print('var PREVIEW' in zipfile.ZipFile(apk).read('assets/web/social/index.html').decode())"

The APIs were fine all along: the page computes `API_BASE = https://baas.appofinancial.com` when it
runs from `file://`, takes the token from `window.AppO` / `localStorage.cp_token`, and calls
`/social/feed`, `/social/merchants(/:id)`, `/social/posts(/:id)`, `/marketplace/products`,
`/countries`, `/push/history/:user_id`. The header rendering the customer's country and initial is
itself proof the session handover worked. **A WebView fetch does not pass through the native axios
interceptor, so it never appears in the `[API]` logcat lines or the on-device console** — that
absence is not evidence that nothing was called.

## Dummy / static content removed app-wide (2026-09-28)

User: "agar server se nahi aa raha to hata do — puri app se aisa data remove kardo jo dummy hai ya
static hai". Everything below was invented content that looked like real data; all of it is gone and
each place now shows only what the API returns, with an honest empty state when that is nothing.

| removed | was in | now |
|---|---|---|
| the 45-item merchant catalogue (restaurants, hotels, taxis, pharmacies… with invented ratings, ETAs, distances and prices) | `data/services.ts` `sections[]` | `services.ts` keeps **only** the service definitions the Home grid and the category header need; `MarketCategoryScreen` renders live merchants/products or an empty state |
| the 5-slide promo carousel ("Up to 50% OFF", "Free delivery", "1% back") | `HomeScreen.PROMOS` | deleted — Home's real offers come from `HomeDiscovery` |
| 4 invented "Featured in Marketplace" products | `HomeScreen.FEATURED` | live `marketplace.products()` (`is_featured` first); the strip is hidden when the catalogue is empty |
| 3 invented announcements | `NotificationsScreen.ANNOUNCEMENTS` | `/push/history` only, else an `EmptyState` |
| 6 invented "suggested recipients" (Alice Morgan, Brian Smith…) | `data/transfer.ts` | deleted (it was dead code; a recipient only comes from the real lookup) |
| 20 preview merchants per country | `data/discover.ts MERCHANTS` + the same list in `web/social/index.html` | Discover's "near you" is `liveMerchants(stores)` only, in both the native tab and the H5 page |
| the same invented facts, again, in **both H5 pages** (`rating: id==='1' ? 4.7 : 4.5`, `distance '0.5 km'`, `eta '20 min'`) — the native fix did not cover them, they are separate copies | `web/social/index.html`, `web/marketplace/index.html` | cards show the store's real category + product count; the store page's Rating/Time tiles appear only when the server gives them, and an Items tile was added |
| **invented store facts** `rating 4.5 / eta "30 min" / distance "1.0km"` stamped on every real merchant | `services/marketplace.ts storesFrom()` + `STORE_PROFILES[1]` | `rating`/`eta`/`distance` are now **optional and unset** — the marketplace API has none. Every consumer (Home, Marketplace, MarketCategory, Store) drops the fact when it is missing and shows the product count instead |

**Deliberately kept** (static but not fake): the ~240 dial codes in `data/countries.ts` (a customer
may register from anywhere and no endpoint lists them all), currency flags, the Social
`CATEGORIES`/`PROMOS` tiles and `web/social`'s design blocks (the client asked for that mock
"same to same"), `GetCardScreen`'s Visa issuing currencies (from the Visa doc), bank logos, the
Lifestyle/Quick-Action/VAS tiles (navigation labels, not content), Marhaba's `STORE_PROFILES` name +
blurb + cover, and `productImage()`'s category-matched photos — those are placeholders for **real**
products the merchant never uploaded a picture for, not invented products.

## MarketCategory rows open the real shopping flow (2026-09-28)

User: "in the food delivery when i click on the product why you should show the pop msg instead of
add the product to the cart and then checkout flow run". `MarketCategoryScreen` showed an
`Alert.alert(… "merchant checkout is not wired to the portal yet")` for **every** row — including
live products, which was simply wrong. Fixed:

- The screen now reads the live catalogue with `marketplace.products()` + `categories()` (real
  `id` / `merchant_id`; it used to use `marketplaceData.loadProducts()`, whose `Product` drops both).
- Two live sections: **"AppO merchants"** (from `storesFrom`, filtered to the merchants that actually
  sell in this category) → `Store {merchantId}`, and **"Order now"** (matching products) →
  `Product {productId, merchantId}` → add to cart → Cart → Checkout, the normal native flow.
- A **bundled** row (`src/data/services.ts`, 45-item demo catalogue — no server ids) first tries to
  match a live store/product by name and opens that. Only when nothing matches does it explain that
  it is a sample listing, with a "Browse AppO merchants" action to `Marketplace` instead of a dead end.

Food Delivery specifically (user: "food delivery ka flow sahi karo"): the live category match is no
longer "category name contains the service key" — the merchant's own names are "Arabic Food",
"Fast Food", "Seafood", "Supermarket", "Health & Beauty", which never matched. `CATEGORY_MATCH` in
the screen maps each service to a regex (food → `food|restaurant|grill|bakery|coffee|seafood|
dessert|…|shawarma|combo|platter|feast`, groceries → `supermarket|grocer|produce|…`, etc.) tested
against category + sub-category + tags + product name. On prod that makes Marhaba's three real
dishes (ids 3/4/5, "Arabic Food") show under **"Dishes you can order now"** with Marhaba under
**"Restaurants on AppO"** — both open the real flow. Bundled rows that match nothing now carry a grey
**"Sample"** chip, so it is visible at a glance which rows are real.

Why the rest still cannot be ordered: those restaurant cards are bundled demo data, and
`marketplace.createOrder` needs a real `merchant_id` + `product_id[]` — adding them to the cart would
only fail at checkout. Prod currently has one merchant (Marhaba) with ~15 products, so most food rows
stay samples until Moe onboards real restaurants.

## Marketplace shopping flow

Store → Product → Cart → Checkout → OrderPlaced → TrackOrder, all restyled in the app's own
design (not the client's reference images). Checkout calls `marketplace.createOrder({merchant_id,
customer_name, customer_phone, customer_email, customer_address, items:[{product_id, description,
quantity, unit_price}], delivery_service, delivery_method:'delivery', payment_method, notes})`,
then for non-cash `marketplace.paymentLink(order.id)`; on success it calls `rememberOrder`,
`clearCart`, and resets navigation (`CommonActions.reset`) dropping Store/Product/Cart/Checkout so
Back from OrderPlaced returns to Marketplace, not the cart. TrackOrder polls
`marketplace.order(id)` every 20s and shows an honest pending-payment state when payment capture
isn't actually available on UAT.

## Splash — the old app's two-robot entrance (2026-10-05) — REMOVED 2026-11-17

**Removed (user: "the old 2 slides in the app, keep the new one only").** `screens/SplashScreen.tsx`, `robot2.webp` and
`splash_corner.webp` are deleted; `RootNavigator` shows a plain white View while the session restores, then Onboarding (the
new design) or Home. The text below is history.


User: *"old app main jis traha splash screen per robots arahay hain waisy karo"*. `screens/SplashScreen.tsx`
replays `SplashActivity1.startRobotAnimation()` from the Kotlin app with RN `Animated`
(`useNativeDriver`): robot1 in 800 ms → hold 800 → out 400 (alpha 0, scale 1.03, y −25) → robot2 in
750 → hold 900 → `onDone` (≈ 3.65 s). Assets: `images.robotPng` (`robot1.webp`), `images.robot2`
(`robot2.webp`, 960×640, cut from the old app's `robot2.png`), `images.splashCorner` (its `right_top`
sparkle, drawn top-right and rotated 180° bottom-left). Colours are the app's own (`colors.background`),
not the old app's `#3390FF` — golden rule. `RootNavigator` shows it until **both** the session restore
(`ready`) and the animation (`splashDone`) have finished, so a fast restore never cuts it short; the
old `ActivityIndicator` loader is gone. Verified on the Pixel_8 emulator 2026-10-05 (burst screenshots:
robot1 → robot2 → Onboarding, corners visible). Not in any release APK yet (last build 1.10.13).

**Emulator trap met while checking it — FIXED in `metro.config.js` (2026-10-05):** a blank screen for minutes
with **zero** `ReactNativeJS` lines is not the splash — it is the Metro bundle download dying on
`ProtocolException: Expected leading [0-9a-fA-F] character but was 0xd` (OkHttp's chunk parser on Metro's
multipart reply; Node **24** + Metro 0.87 on Windows — it failed 6/6 relaunches). Metro only answers multipart
when the request carries `Accept: multipart/mixed`, so `server.enhanceMiddleware` in `metro.config.js` drops
that header and the plain bundle is served (`BundleDownloader` reads a non-multipart body directly; only the
progress % is lost). Verified: `curl -D - -H "Accept: multipart/mixed" …/index.bundle` now answers
`Content-Type: application/javascript`, and the next reload ran first time. Dev only; release never touches
Metro. `scratchpad/splash_burst.sh` does relaunch → wait for `Running "AppoPay"` → 8 screenshots 0.6 s apart.
Also: the Onboarding screen (robot fills a 270 dp disc) and the Welcome screen (robot standing on the white
sheet, 3:2 art box so its feet touch it) were re-laid out the same day at the user's request.

## Release builds

- **Launcher name is "SuperApp"** since 1.9.0 (2026-09-25, user: "naam change kar ke SuperApp") —
  `android/app/src/main/res/values/strings.xml` `app_name` + `app.json` `displayName`. The
  `applicationId` stays `com.appopay` (changing it breaks installs/adb — see top of this file).
- `android/app/build.gradle`: `applicationId "com.stuffrs.superapp"`. Current version:
  **versionCode 81 / versionName "1.10.40"** (2026-12-02 — Hotels + Flights on the travel API (`/api/v1/travel/*`, app login; UAT-only today, so "not available yet" until prod), My bookings with Hotels | Flights. `SuperApp-1.10.40-{arm64,universal}.apk` (1.10.39 removed), arm64 44.3 MB / universal 107.5 MB. Verified: v2 SHA-256 `ac199518…120650`, 81 / 1.10.40, not debuggable, dex 1–2, bundle 0 `[API]` / "Debug console" / `console.log` / `Alert.alert`, bangcle + 39 web files.) 80/1.10.39 (2026-11-22 — 1.10.38 + HCE UMPS calls renew the Samilgo token on "Internal Panic Recovered" (Moe: NFC setup failing)). 79/1.10.38 (2026-11-20 — old two-robot splash removed (app opens straight on the new
  Onboarding), Moe's loyalty XP (`services/loyalty.ts`, award after every successful payment + `/loyalty/balance`), and the
  **on-device debug console deleted from the code** (user: "debug console hata do app sy"): `components/DebugConsole.tsx`,
  `utils/devLog.ts`, `ENV.DEV_CONSOLE`, `SHOW_DEV_CONSOLE`, the BaaS `[API]` interceptor and `httpClient.logSem` are gone —
  a debug build has no API trace any more either. Emulator 2026-11-20 (test build, user's +92 login): login-sync 200 +
  cust_login 200, **`GET /api/v1/loyalty/balance` → 404 "Cannot GET" on prod** (route not deployed; app fell back to
  `/marketing/loyalty/user`, Bronze 0 pts) — award will 404 on prod too until Moe deploys. `SuperApp-1.10.38-{arm64,universal}
  .apk` (1.10.37 removed), arm64 44.2 MB / universal 107.4 MB. Verified after `GRADLE EXIT: 0`: v2 SHA-256 `ac199518…120650`,
  79 / 1.10.38, dex 1–2, bundle 0 `[API]` / "Debug console" / `console.log` / `Alert.alert` / `robot2`, loyalty routes present,
  bangcle + 39 web files + 5 fonts.)
  78/1.10.37 (2026-11-15 — Onboarding + Welcome redesign (Montserrat, motion) and the iOS JS
  tweaks (WebAppScreen bundled path, qrExport share sheet); iOS project bumped to the same 1.10.37 / 78. `SuperApp-1.10.37-{arm64,
  universal}.apk` (1.10.36 removed), arm64 44.4 MB / universal 107.5 MB. Verified after `GRADLE EXIT: 0`: v2 SHA-256
  `ac199518…120650`, 78 / 1.10.37, dex 1–2, `DEV_CONSOLE` false (the one `[API] SEM` string is logSem's, behind SHOW_DEV_CONSOLE),
  0 `console.log`/`Alert.alert`, 5 Montserrat TTFs, bangcle + 39 web files. Not device-tested.)
  77/1.10.36 (2026-11-07 — 1.10.35 with the **debug console OFF** again (`DEV_CONSOLE: false`;
  checked on the emulator: no `</>` bubble, 0 `[API]` lines at start-up) + Loyalty/offers say "not connected to your sign-in yet"
  instead of a raw 401 "No token". `SuperApp-1.10.36-{arm64,universal}.apk` (1.10.35 removed); v2 SHA-256 `ac199518…120650`,
  77 / 1.10.36, dex 1–2, bangcle + 39 web files.)
  76/1.10.35 (2026-11-07 — **debug console ON in release** (`ENV.DEV_CONSOLE` / `SHOW_DEV_CONSOLE`,
  `</>` bubble + `[API]`/SEM logs, secrets masked — set false before a customer release), Home chip second line = loyalty points
  (`loyalty.points_balance`, tap → Loyalty), BaaS bridge keeps a late login-sync answer + Home toast with BaaS's reason, Home name
  falls back to the Samilgo `cust_name`. `SuperApp-1.10.35-{arm64,universal}.apk` (1.10.34 removed); v2 SHA-256 `ac199518…120650`,
  76 / 1.10.35, dex 1–2, 39 web files. **User 2026-11-07: "next time build main debugger nahi bhejna" — `DEV_CONSOLE` is false
  again; never ship a build with it on unless asked.** Emulator proof the same day, the user's +92 login: `login-sync` 200 (BaaS
  token, user 15bfee62…) → `mobile_app_cust_login` 200 → `/me`, `/accounts`, `/cards`, loyalty 200 with the BaaS token →
  `cust_enq` 200 with the Samilgo token → Open Account (ligope) reached BaaS → 403 "KYC required" (BaaS KYC pending). Moe's +507
  phone: every BaaS call 401 "No token" — his login-sync did not give a token (BaaS PIN not set / different).)
  75/1.10.34 (2026-11-03 — Open Account = AppO only again (no partner list; Peru → Ligo behind
  the scenes) + BaaS + Samilgo side by side at login (`ENV.BAAS_BRIDGE`, login-sync first). `SuperApp-1.10.34-{arm64,universal}.apk`
  (1.10.33 removed — it carried the bank list by mistake); v2 SHA-256 `ac199518…120650`, 75 / 1.10.34, dex 1–2, bundle 0
  `[API]`/`console.log`/`Alert.alert`, bangcle + 39 web files. Not device-tested.)
  74/1.10.33 (2026-11-03 — 1.10.32 + Open Account bank list back, Peru preselects Ligo.pe,
  honest "being connected" when there is no BaaS token. `SuperApp-1.10.33-{arm64,universal}.apk` (1.10.32 removed); v2 SHA-256
  `ac199518…120650`, 74 / 1.10.33, dex 1–2, bundle 0 `[API]`/`console.log`/`Alert.alert`, bangcle + 39 web files.)
  73/1.10.32 (2026-11-01 — 1.10.31 + AppO Travel as one screen per service (Moe: no top
  tabs, "every service has its own flow"). `SuperApp-1.10.32-{arm64,universal}.apk` (1.10.31 removed); v2 SHA-256
  `ac199518…120650`, 73 / 1.10.32, dex 1–2, bundle 0 `[API]`/`console.log`/`Alert.alert`, bangcle + 39 web files.)
  72/1.10.31 (2026-11-01 — Home badge chip, Pay → Link Card (My Cards = cards only), Home
  travel grid + AppO Travel Discover → Select → Pay → Bill on SAMPLE data (bill back = `popTo('Travel')`), signup without
  the card step, receipt Share as a picture with no caption. `SuperApp-1.10.31-{arm64,universal}.apk` (1.10.30 removed), arm64
  43.3 MB / universal 106.4 MB. Verified after `GRADLE EXIT: 0`: v2 SHA-256 `ac199518…120650`, 72 / 1.10.31, dex 1–2, bundle 0
  `[API]`/`console.log`/`Alert.alert`, bangcle lib + 39 web files. Not device-tested end to end.)
  71/1.10.30 (2026-10-30 — receipt Share sends the receipt as a picture (`QrPrint.shareView`
  + `ReceiptFileProvider`), on top of 1.10.29. `SuperApp-1.10.30-{arm64,universal}.apk` (1.10.29 removed), arm64 43.2 MB /
  universal 106.4 MB. Verified after `GRADLE EXIT: 0`: v2 SHA-256 `ac199518…120650`, 71 / 1.10.30, dex 1–2, bundle 0
  `[API]`/`console.log`/`Alert.alert`, `shareView` in bundle + dex, provider `com.stuffrs.superapp.receipts` in the manifest,
  bangcle lib + 39 web files. Image share not device-tested.)
  70/1.10.29 (2026-10-26 — fingerprint login (native `AppoDevice`), English/Spanish
  (`src/i18n`, Welcome/Login/tabs/Home/Profile translated), Home country chip, NFC "Verify to pay" with `OLD_APP_CDCVM = false`,
  Request a card blocked while the default card is Inactive, card errors as dialogs, `mapp_setpin` device_info "NA".
  `SuperApp-1.10.29-{arm64,universal}.apk` (1.10.28 removed), arm64 43.2 MB / universal 106.4 MB. Verified after `GRADLE EXIT: 0`:
  v2 SHA-256 `ac199518…120650`, 70 / 1.10.29, dex 1–2, bundle 0 `[API]`/`console.log`/`Alert.alert`, `AppoDevice` +
  `BiometricPrompt` in the dex, Spanish strings in the bundle, bangcle lib + 39 web files. Fingerprint / NFC verify not device-tested.)
  69/1.10.28 (2026-10-22 — Home services grid replaced (user 2026-10-20): Flights, Hotels,
  eSIM, Remittance, Insurance, Games, Airport Lounges, Loyalty, Marketplace, Taxi & Ride (`HOME_SERVICES` in HomeScreen;
  Flights/Hotels/eSIM/Remittance/Games/Lounges = "coming soon" alert, Insurance/Taxi → MarketCategory, Loyalty, Marketplace);
  new solid icons `simFill`, `remitFill`, `loungeFill`. `SuperApp-1.10.28-{arm64,universal}.apk` (1.10.27 removed). Verified
  after `GRADLE EXIT: 0`: v2 SHA-256 `ac199518…120650`, 69 / 1.10.28, dex 1–2, bundle 0 `[API]`/`console.log`.)
  68/1.10.27 (2026-10-15 — Pay QR (CPQRC) built exactly like Moe's doc / old app (device_info
  "NA", check_sum in header) + one token renew on the "Internal Panic Recovered" answer; Samilgo token **keep-alive** (renew 2 min
  before exp + on app foreground) and "Session ended" → logout when renew is impossible. `SuperApp-1.10.27-{arm64,universal}.apk`
  (1.10.26 removed), arm64 43.1 MB / universal 106.2 MB. Verified after `GRADLE EXIT: 0`: v2 SHA-256 `ac199518…120650`,
  `com.stuffrs.superapp` 68 / 1.10.27, dex 1–2, bundle 0 `[API]`/`console.log`, bangcle lib + 39 web files. `mapp_verify_app_version`
  NOT wired (server reads `version_code`, exact-match check, prod passes no version — waiting on Moe).)
  67/1.10.26 (2026-10-10 — every Samilgo card shown as UnionPay (Moe), Transaction Limit says
  "No transaction limit is set up for this card yet" when CMS has no row ("…unique values that exist"), Open Account type Business,
  bare UMPS refusals read (`httpClient.bareRefusal`: `umps_cpqrc_generation` on prod answered `…"Internal Panic Recovered"` (96) —
  Samilgo-side crash, reported to Mukesh) and the Pay QR error names its step. `SuperApp-1.10.26-{arm64,universal}.apk` (1.10.25
  removed); v2 SHA-256 `ac199518…120650`, 67 / 1.10.26, dex 1–2, bundle 0 `[API]`/`console.log`.)
  66/1.10.25 (2026-10-10 — 1.10.24 + Tap to Pay setup for a card the switch already tokenised:
  fresh cust_enq → reinstall the switch token (`fetch_umps_hce_card_info` → SDK cardProvision) → else DELETE + new request; 88 falls back
  to the reinstall. `SuperApp-1.10.25-{arm64,universal}.apk` (1.10.24 removed); v2 SHA-256 `ac199518…120650`, 66 / 1.10.25, dex 1–2,
  bundle 0 `[API]`/`console.log`.)
  65/1.10.24 (2026-10-10 — old-app **signup + KYC** on Samilgo (PIN → Didit → details + card
  product → `mobile_app_cust_register`, or "Do you have an AppO Card? Yes" → `mobile_app_new_cust_instcard_register`), **Profile
  package** (edit profile, card status, transaction limit, transactions), **Forgot Card PIN** (`mapp_forgotpin`), **Forgot Mobile PIN
  on Samilgo** (`mobile_app_forgot_mpin`), **Pre-Auth report** + **statement receipts** (Home Recent / Pre-Auth rows), Add Money
  "Coming soon" for Samilgo sessions, Pay/NFC receipt = the client's design, KYC badge fix. Old promotions feed design removed.
  `SuperApp-1.10.24-{arm64,universal}.apk` (1.10.23 removed), arm64 43.0 MB / universal 106.2 MB. Verified after `GRADLE EXIT: 0`:
  v2 SHA-256 `ac199518…120650`, `com.stuffrs.superapp` 65 / 1.10.24, dex 1–2, bundle 0 `[API]` / `console.log` / `Alert.alert`, the
  four new request types + prod gateway present, bangcle lib + 39 web files. Not device-tested.)
  64/1.10.23 (2026-10-09 — **UnionPay HCE SDK switched `-pm` → `-release`**. Root cause of the
  `umps_token_request` "Error (99)": the `-pm` AAR has `LogUtil.isdebug = true` → `getSDKProperties()` = proID 27 (`wbversion_pm`) +
  publicKeyID 2 (UnionPay's TEST key, hardcoded modulus in `HceApiService.initialize`); production UMPS cannot use it. Moe's doc's
  approved prod sample = proID 44 / publicKeyID 1 = the `-release` AAR. The old app's source has `-pm` because it is its UAT build
  (UAT gateway too). APK verified: release Bangcle `.so` (660872 B), no `wbversion_pm` / `LogUtil` in the dex, 64 / 1.10.23, v2 SHA-256
  `ac199518…120650`. `SuperApp-1.10.23-{arm64,universal}.apk` (1.10.22 removed). If a phone ran the -pm SDK before, reinstall to
  clear its SDK DB. Not yet device-tested.)
  63/1.10.22 (2026-10-09 — 1.10.21 returned `Switch token request (umps_token_request): Error (99)`
  on Moe's phone; this build's failure dialog adds the switch's reject fields, card last 4 + expiry, and the public fields of
  `sdk_properties` (proID / publicKeyID / sdkVersion / dekID / fpInfo + encryptedDEK lengths) to compare with the doc's approved
  sample (proID 44, publicKeyID 1, sdkVersion 2.08). `SuperApp-1.10.22-{arm64,universal}.apk` (1.10.21 removed); 63 / 1.10.22,
  v2 SHA-256 `ac199518…120650`, dex 1–2, bundle 0 `[API]`/`console.log`.)
  62/1.10.21 (2026-10-09 — "Set up Tap to Pay" = the old app's Confirm: DELETE `card_token_info[0]`
  first and stop unless "00", every step labelled, failure shown in a dialog. `SuperApp-1.10.21-{arm64,universal}.apk` (1.10.20
  removed); v2 SHA-256 `ac199518…120650`, 62 / 1.10.21, dex 1–2, bundle 0 `[API]`/`console.log`.)
  61/1.10.20 (2026-10-09 — UMPS envelope per type exactly like the old app (token_request / LUK:
  device_info "NA", no check_sum), avatar = old Home's selfie order with a plain person icon as the fallback (the bundled stock
  photo is no longer shown). `SuperApp-1.10.20-{arm64,universal}.apk` (1.10.19 removed from the root); v2 SHA-256 `ac199518…120650`,
  61 / 1.10.20, dex 1–2, bundle 0 `[API]`/`console.log`.)
  60/1.10.19 (2026-10-09 — 1.10.18 + back button on the AppO Social H5 header (embedded only,
  `bridge.close()`) and Marketplace always. `SuperApp-1.10.19-{arm64,universal}.apk`; v2 SHA-256 `ac199518…120650`, 60 / 1.10.19,
  dex 1–2, bundle 0 `[API]`/`console.log`. **All older `SuperApp-*.apk` copies in the project root were deleted at the user's
  request (2026-10-09); only 1.10.19 is there.**)
  59/1.10.18 (2026-10-09 — 1.10.17 + **CDCVM always verified** (`OLD_APP_CDCVM = true`,
  the old app's tap behaviour, to test Moe's `err(99)`). `SuperApp-1.10.18-{arm64,universal}.apk`; v2 SHA-256 `ac199518…120650`,
  59 / 1.10.18, dex 1–2, bundle 0 `[API]`/`console.log`.)
  58/1.10.17 (2026-10-09 — Default-NFC-app popup + "Make SuperApp default"
  (`openDefaultPaymentSettings`), last login number remembered on the device (`appo_last_login_v1`, number only), KYC selfie as
  the avatar (`services/profilePhoto.ts`), BackButton on Profile/Pay/VAS/Lifestyle tabs + Welcome + KYC screens.
  `SuperApp-1.10.17-{arm64,universal}.apk`, arm64 43.0 MB / universal 106.1 MB. Verified after `GRADLE EXIT: 0`: v2 SHA-256
  `ac199518…120650`, 58 / 1.10.17, dex 1–2, bundle 0 `[API]`/`console.log`/`Alert.alert`. CDCVM unchanged (`OLD_APP_CDCVM = false`,
  no JS sets cardholder-verified) — prime suspect for Moe's `err(99)`; his phone already had SuperApp as default.)
  57/1.10.16 (2026-10-08 — for Moe's feedback round: PaymentReceipt design, BackButton
  everywhere, Samilgo token renew, Appo NFC tab (provision + LUK, stale-token DELETE, 24 h key refresh, SET_ALARM), UPI DigiCert
  cert, Add Card / Request a card on Samilgo, new-logo Welcome robot. `SuperApp-1.10.16-{arm64,universal}.apk` in the project
  root, arm64 43.0 MB / universal 106.1 MB. Verified after `GRADLE EXIT: 0`: v2 SHA-256 `ac199518…120650`, `com.stuffrs.superapp`
  57 / 1.10.16, NFC + SET_ALARM permissions, dex 1–2 contiguous, bundle 0 `[API]` / `console.log` / `Alert.alert`, bangcle lib +
  UPI cert + 39 web files. **⚠️ No payment / card write has been run on a device — real money on prod Samilgo.**)
  56/1.10.15 (2026-10-06 — **Send Money / card-to-card** (`mapp_card_cardtocard`,
  receiver country picker, sender "Change card") and **Scan merchant QR & pay** (all four `analyze_qrc_data` paths +
  UnionPay H5), Moe's tile rules (UnionPay logo always, balance shown, masked after 5 idle min), top "Wallet Balance" =
  bank balance, Open Account institution list removed, KCV checks + `decrypt_cms_card_num` aligned to TSD v1.10.
  `SuperApp-1.10.15-{arm64,universal}.apk` in the project root, arm64 43.0 MB / universal 106.2 MB. Verified after
  `GRADLE EXIT: 0`: v2 SHA-256 `ac199518…120650`, `com.stuffrs.superapp` 56 / 1.10.15, dex 1–2 contiguous, bundle 0
  `[API]` / `console.log` / `Alert.alert`, all new request types + `UnionPay/1.0` + prod gateway present, 39 web files.
  **⚠️ None of the payment calls has been run on a device — real money on prod Samilgo.**)
  55/1.10.14 (2026-10-05 — **the old app's card flow + payment, as-is, for a
  Samilgo session** (Home tile tap = PIN-gated unmask, Activate = `mapp_setpin`, My Cards = old list with card
  backs + Confirm = `mobile_app_set_default_card`, Pay = customer-presented CPQRC + WebSocket push → Accept /
  Reject → receipt; **`key_info.dek` now decrypted under the DMK**); `mobile_app_cust_enq` after login with
  the cards/wallets on Home · My Cards · Account; the two-robot splash; Onboarding / Welcome relaid; Home strip
  robot + UnionPay logo → Get a Card (new "AppO Pay" segment); `httpClient.logSem` scrubs card secrets.
  `SuperApp-1.10.14-{arm64,universal}.apk` in the project root, arm64 43.0 MB / universal 106.1 MB. Verified after
  `GRADLE EXIT: 0`: v2-signed `CN=AppO Super App` SHA-256 `ac199518…120650`, manifest `com.stuffrs.superapp`
  55 / 1.10.14, 2 contiguous dex, bundle has **0** `[API]` / `console.log` / `Alert.alert` and carries
  `umps_cpqrc_generation` · `mapp_pin_verify` · `mapp_setpin` · `mobile_app_set_default_card` ·
  `upi.stuffrspay.com/ws` · `push_additional_processing_data` · the prod gateway URL; HCE lib + 39 web files.
  **⚠️ None of the Samilgo card/payment calls has been exercised on a device yet** (needs a prod account with
  cards — Moe's); signup OTP still blocked on `x-api-key`.)
  54/1.10.13 (2026-10-04 — see below)
  **versionCode 54 / versionName "1.10.13"** (2026-10-04 — **login + rebind are the OLD Kotlin app's flow, live on production Samilgo**: Login = mobile + MPIN → `mobile_app_cust_login`; rebind = `cust_validation` → `send_otp` (SMS) → `verify_otp` → `change_device_id`, all to `https://api.stuffrspay.com/apigateway/<request_type>` (`ENV.LOGIN_REBIND_BACKEND: old-app`, `OLD_APP_BASE_URL`). An existing number typed into signup is told "Account Already Exists" and sent to Login (v7's OTP detour reverted); the last number is prefilled. Signup, KYC and forgot PIN stay on BaaS per v7. `SuperApp-1.10.13-{arm64,universal}.apk` in the project root. **⚠️ Real customers: a rebind unbinds the old phone and send_otp texts a real number. ⚠️ New-customer signup still stops at the OTP step (BaaS `x-api-key` not supplied; `ENV.BAAS_API_KEY` empty). ⚠️ A customer who signs up through BaaS probably cannot sign back in with the old login ("Customer verification status table error" seen on UAT) — see the section "Login + rebind = the old Kotlin app's flow".** Not exercised end to end on a device.)
  **versionCode 53 / versionName "1.10.12"** (2026-10-04 — **auth follows Moe v7**: `AUTH_BACKEND: baas`, BaaS generates + verifies every OTP, the three `OTP_*` workaround flags and the app-side WhatsApp OTP are gone, an existing customer (`check-phone` exists:true) goes OTP → Login (number prefilled) → `login-sync`, preview/test shortcuts are off on BaaS. `SuperApp-1.10.12-{arm64,universal}.apk` in the project root. **⚠️ In this build signup `send-otp` / `verify-otp` answer `401 "API key or Bearer token required"` — `ENV.BAAS_API_KEY` is empty until Moe sends the key, so a new customer cannot get past the OTP step. Forgot PIN, rebind, login-sync and create-pin need no key.** Not device-tested end to end. Prod BaaS: a signup here is a real customer.)
  1.10.12 was Moe's v7 on BaaS (`login-sync` login). The notes from here down describe 1.10.11 and older, which still ran the pre-v7 auth (`/superapp` URL, app-generated WhatsApp OTP, the three `OTP_*` flags, `AUTH_BACKEND: switch`) — do not assume that behaviour in 1.10.12.
  **versionCode 52 / versionName "1.10.11"** (2026-10-02 — **WhatsApp OTP wired for all three flows**
  (`OTP_VIA_WHATSAPP`), **verify sent to the switch's old `mobile_app_verify_otp`**
  (`OTP_VERIFY_ON_SWITCH`) and **signup's OTP check switched off** (`OTP_SKIP_VERIFY_SIGNUP`) so the
  flow stays walkable while those two contradict each other. ⚠️ **This build does not prove phone
  ownership at signup** — it is a UAT/integration build, not a customer one; see the section above for
  the three flags and the server-side fix that retires all of them.
  `SuperApp-1.10.11-{arm64,universal}.apk` in the project root.)
  51/1.10.10 (2026-10-02 — **the request type now goes in the URL as
  well as the body**, for signin / signup / rebind / forgot-PIN and everything else that uses the
  gateway: `CallOptions.endpoint` became a **prefix** and `httpClient` appends the type, so calls post
  to `https://api.appopay.com/superapp/<request_type>`. Purely for SEMAlgo's access logs — the gateway
  ignores the path (proved three ways, see the section above). `logSem` now prints the real target.
  `SuperApp-1.10.10-{arm64,universal}.apk` in the project root. **UAT caveat unchanged: a production
  customer cannot sign in with this build.**)
  50/1.10.9 (2026-10-02 — **all of auth on one URL**, per the user:
  *"hum ab sirf is per kaam karna hai https://api.appopay.com/superapp — means whats_app otp bhi isi
  per send hoga"*. The BaaS WhatsApp call is out of the OTP path (it is a BaaS REST path and
  `/superapp` has no REST router — see that section for the probe table); OTP now runs on the
  gateway's own `mobile_app_send_otp` / `_verify_otp`, verified mounted at `/superapp`. Two real
  fixes beyond the routing: `ENV.OTP_VIA_WHATSAPP` became **`ENV.GATEWAY_OTP_CHANNEL`** (copy only —
  the app no longer pretends to choose the channel), and **the two Didit KYC calls were leaving the
  host**, defaulting to prod `API_BASE_URL` while the customer registered on UAT, which would have
  put an unknown session id into `didit_session_info`. `SuperApp-1.10.9-{arm64,universal}.apk` in the
  project root. **The 1.10.7 caveat still stands: `SUPERAPP_BASE_URL` is UAT, so a production
  customer cannot sign in with this build.**)
  49/1.10.8 (2026-10-02 — **the signup OTP is delivered over AppO's own
  WhatsApp Business number** instead of asking the gateway to send an SMS, per the "AppO Pay — WhatsApp
  Token API for Samilgo" v1.0 doc (user: *"whats app waly doc use kro otp k liye aur jo usmain endpoint
  wo bhi"*). New `src/services/whatsappOtp.ts` + `ENV.OTP_VIA_WHATSAPP: true`; `authBackend.sendOtp` /
  `verifyOtp` route **signup only** through it, and `PhoneEntryScreen`'s hardcoded "by SMS" copy now
  reads `backend.otpChannel('signup')` so it can never claim the wrong channel.
  **Which host the WhatsApp calls go to, and why it is not `/superapp`** — the four endpoints are
  **BaaS REST paths**, not gateway `request_type`s, and the doc's own header prints
  `UAT https://baas.appopay.com | PROD https://baas.appofinancial.com`. Probed live 2026-10-02:
  `/api/v1/whatsapp-token/status` answers `200 token_valid:true` on **both** BaaS hosts and
  `500 reject_code "APIGateway.1"` on **both** `api.appopay.com` **and** `api.appopay.com/superapp`,
  because the Samilgo gateway only dispatches on `request_key.request_type` and has no REST router at
  all. So the WhatsApp calls cannot be moved to `/superapp` — they run on `ENV.BAAS_BASE_URL`
  (= `https://baas.appofinancial.com`) while the auth request types keep going to `/superapp`. Two
  hosts in one flow is correct here, not a mistake.
  **Two caveats on the OTP itself, both in the file header:** the endpoint takes the **code as a
  parameter**, so the app invents it and the app checks it — a phone-ownership gate, never an
  authorisation step before money moves; and it **cannot** replace Samilgo's OTP for forgot-PIN or
  rebind, because `mobile_app_forgot_mpin` / `change_device_id` check the switch's **own** record and
  fail with `otp_status=='1' is False` when `mobile_app_verify_otp` was skipped — which this project
  has already hit on device. Hence signup-only. Codes live in memory only (never AsyncStorage), 6
  digits, 5 min, 5 attempts, dropped on match. For Moe: `send-otp` is documented with **no auth**, so
  anyone who knows the URL can push arbitrary text from AppO's verified business number.
  `SuperApp-1.10.8-{arm64,universal}.apk` in the project root, arm64 40.7 MB / universal 101.0 MB.
  Verified after `BUILD SUCCESSFUL`: v2-signed SHA-256 `ac199518…120650`, bundle has **0** `[API]` /
  `Alert.alert` and carries `whatsapp-token/send-otp` + `baas.appofinancial.com` +
  `api.appopay.com/superapp` + the old `mobile_app_*` types, 39 web files. **The 1.10.7 caveat stands
  unchanged: `SUPERAPP_BASE_URL` is UAT, so a production customer still cannot sign in with this build.**)
  48/1.10.7 (2026-10-02 — **auth moved to the `/superapp` endpoint**
  per Moe: *"signin signup rebind forget k endpoint wohi purane hai, lakin url
  https://api.appopay.com/superapp yeh use karo, aur request body aur response doc wali"*. So the
  **old `mobile_app_*` request types** now POST to `ENV.SUPERAPP_BASE_URL`
  (`https://api.appopay.com/superapp`) — signin, signup, rebind, forgot PIN, OTP send/verify and
  check-phone, the whole auth surface on one endpoint — with the register body SEMAlgo's doc prints
  (`name_on_card` added). `ENV.USE_BAAS_AUTH` became **`ENV.AUTH_BACKEND: 'baas'|'switch'|'superapp'`**
  (currently `'switch'`), `httpClient`'s `CallOptions` gained `endpoint?` (absolute URL instead of
  `baseURL + request_type`), and `authService`'s `switchLogin` / `registerCustomerOnSwitch` /
  `isCustomerRegistered` / `sendOtp` / `verifyOtp` / `forgotMpin` / `changeDevice` all take that target.
  `SuperApp-1.10.7-{arm64,universal}.apk` in the project root, arm64 40.7 MB / universal 101.0 MB.
  Verified after `GRADLE EXIT: 0`: v2-signed `CN=AppO Super App` SHA-256 `ac199518…120650`, manifest
  package + `hce.ApduService`, bundle has **0** `[API]` / `console.log` / `Alert.alert` and carries
  `api.appopay.com/superapp` + the old request types + `name_on_card`, HCE SDK + arm64 bangcle lib +
  39 web files.
  **CAVEAT, the big one: `SUPERAPP_BASE_URL` is UAT.** Every auth call in this build lands on
  `api.appopay.com`, so **a production customer cannot sign in with it** — it is a UAT/integration
  build, not a customer release. Set `SUPERAPP_BASE_URL: ''` (falls back to prod `API_BASE_URL`) for a
  customer-facing build, or once SEMAlgo serves the same surface on prod.)
  47/1.10.6 (2026-10-01 — **BaaS auth back on** (`USE_BAAS_AUTH: true`),
  migration restored on the Login screen, and the three payload fixes from the v5.0 doc audit:
  `login-sync`'s response carries **no `user` object at all** (only a top-level `user_id`), which made
  `finishLogin` reject **every** phone sign-in until `signInWithPin` started filling `id`/`role`/`email`;
  `create-pin` regained `name_on_card`; phone normalisation moved into `authBackend` so no screen can
  send a raw text field again. Also in this build: the **UnionPay HCE SDK** (AAR + ApduService + RN
  bridge + UMPS layer) and the dead-ABI trim. `SuperApp-1.10.6-{arm64,universal}.apk` in the project
  root, arm64 40.7 MB / universal 101.0 MB. Verified **after** checking `GRADLE EXIT: 0` (see the trap
  below): v2-signed `CN=AppO Super App` SHA-256 `ac199518…120650`, manifest package
  `com.stuffrs.superapp` + `hce.ApduService` + `BIND_NFC_SERVICE` + `HOST_APDU_SERVICE`, bundle has
  **0** `[API]` / `console.log` / `Alert.alert`, `login-sync` + `migrate/check` + `migrate/execute` +
  `create-pin` + `name_on_card` present, `libbangcle_crypto_tool.so` (arm64) + 4 SDK certs +
  `HceApiService` in the DEX, 39 web files. **Note the migration trigger was taken off the Login screen
  right AFTER this build**, so 1.10.6 still has it.)
  46/1.10.5 (2026-09-29 02:39 — **login is Samilgo only**: phone+PIN
  runs `mobile_app_cust_login` and nothing else, and the BaaS PIN sign-in was deleted outright
  (`authSlice.signInWithPin`, `portalAuth.signInWithPin`, `portal.signup.loginSync`) after the user
  saw login-sync still firing after a rebind — its refusal used to swallow a good switch sign-in.
  Signup ends the same way (switch register → switch sign-in, no login-sync). The `semOnly` notice
  moved from a permanent card on Home to a **bottom toast** (`showToast` in `components/AppModal.tsx`,
  fades after ~3 s). Login also normalises a typed-in country code (`nationalNumber(value, cc)`), and
  SEM calls are now logged like BaaS ones (`[API] SEM <request_type> → status ms`, debug only).
  `SuperApp-1.10.5-{arm64,universal}.apk` in the project root, arm64 40.6 MB / universal 102.4 MB.
  Verified: package `com.stuffrs.superapp`, v2-signed `CN=AppO Super App`, bundle has **0** `[API]`,
  **0** `signup/login-sync`, **0** `signup/migrate`, **0** `Alert.alert`, one each of the five SEM
  request types + the prod SEM URL, **0** of the UAT host, 39 web files.) 45/1.10.4 (2026-09-29 01:04 — **migration removed** app-wide, and
  every OS `Alert.alert` replaced by the app's own themed dialog (`components/AppModal.tsx`:
  `showAlert()` with Alert's exact signature + `<ModalHost/>` in `RootNavigator`) across 71 call
  sites in 30 files. `SuperApp-1.10.4-{arm64,universal}.apk` in the project root, arm64 40.6 MB /
  universal 102.4 MB. Verified: package `com.stuffrs.superapp`, v2-signed `CN=AppO Super App`
  SHA-256 `ac199518…120650`, bundle has **0** `[API]` strings, **0** `signup/migrate`, **0**
  `Alert.alert`, one each of `mobile_app_cust_register|cust_login|forgot_mpin|change_device_id|
  get_didit_session` + `api.stuffrspay.com/apigateway/`, **0** of the old UAT SEM host, 39 web files.)
  44/1.10.3 (2026-09-28 23:53 — **signup / login / forgot PIN /
  rebind all run on Samilgo PRODUCTION** (`api.stuffrspay.com/apigateway/`), register matches
  Waseem's payload exactly, signup re-ordered so KYC runs before the register call, OTP copy says
  SMS, BaaS `login-sync` runs behind the switch sign-in for the `cp_token`, new `applicationId`.
  `SuperApp-1.10.3-{arm64,universal}.apk` in the project root, arm64 40.6 MB / universal 102.4 MB.
  Verified: v2-signed `CN=AppO Super App`, manifest package `com.stuffrs.superapp`, bundle has **0**
  `[API]` strings, **0** `name_on_card`, **0** occurrences of the old UAT SEM host, and one each of
  `mobile_app_cust_register|cust_login|forgot_mpin|change_device_id|get_didit_session` +
  `api.stuffrspay.com/apigateway/`, 39 web files.) 43/1.10.2 (2026-09-28 04:14 — **all dummy/static content removed**
  app-wide and from both H5 pages (see that section), Food Delivery / MarketCategory rebuilt on the
  live catalogue with a real empty state, Home's Featured strip is live products, store rating/ETA/
  distance are no longer invented anywhere. `SuperApp-1.10.2-{arm64,universal}.apk` in the project
  root, arm64 40.6 MB / universal 102.4 MB. Verified: v2-signed `CN=AppO Super App` SHA-256
  `ac199518…120650`, bundle has **0** `[API]` strings, **0** "Burger House" / "Alice Morgan", the H5
  pages carry no `PREVIEW` merchants and no invented rating, `migrate/execute` +
  `mobile_app_change_device_id` present, 39 web files bundled. Caveat unchanged: `ENV.API_BASE_URL`
  is UAT SEM, so the SEM rebind path only works against UAT.) 42/1.10.1 (2026-09-28 02:51 — migration reworked to Moe's own flow
  (Otp only verifies the SMS code → `CreatePin {flow:'migrate'}` asks for a **NEW** PIN + confirm →
  `/signup/migrate/execute`), `login-sync` first with `migrate/check` only on a refused sign-in,
  **rebind back on the SEM switch directly** (`cust_validation → send_otp → verify_otp →
  change_device_id`), real `device_info` (`samsung / SM-A042F / 14 / Android`) and the reference root
  key order in `api/envelope.ts`. `SuperApp-1.10.1-{arm64,universal}.apk` in the project root, arm64
  40.6 MB / universal 102.4 MB. Verified: v2-signed `CN=AppO Super App` SHA-256 `ac199518…120650`,
  bundle has **0** `[API]` strings, `migrate/check` + `migrate/execute` + `mobile_app_change_device_id`
  present, 39 H5 files bundled. **Caveat: `ENV.API_BASE_URL` is UAT SEM (`api.appopay.com`) in this
  build**, so the SEM rebind path only works against UAT — prod customers need
  `https://api.stuffrspay.com/apigateway/`.) 41/1.10.0 (2026-09-27: the login→migration trigger).
  40/1.9.9 (2026-09-27 20:51: `device_no` is now sent on
  `/signup/login-sync` and the **migration trigger** is wired — a login answered with a
  `samilgo_customer_id` and no `synced` counts does **not** open the session, it sends the customer
  into the migrate flow (`portalAuth.needsMigration()` → `SignInResult.migrate` → LoginScreen sheet →
  `PhoneEntry {mode:'migrate'}`); loopback cleartext re-allowed in the network security config (it was
  blocking Metro); `[API]` logging and the on-device console back behind `__DEV__` so the release
  bundle has **0** `[API]` strings; H5 pages (39 files) bundled. `SuperApp-1.9.9-{arm64,universal}.apk`,
  arm64 40.6 MB. **Two traps:** a release build that fails in `packageRelease`
  (`IncrementalSplitterRunnable`) still leaves half-written APKs behind — check `gradle exit` before
  copying, and never read/copy the outputs while a build runs. And `components/DebugConsole.tsx`
  stays in the release bundle as dead code (Metro keeps imported modules even when the only use is
  `__DEV__ ? <DebugConsole/> : null`); it never mounts, but a string scan will still find
  "Debug console".) 39/1.9.8 (debug-only: on-device console, never released). 38/1.9.7 (2026-09-27 ~07:10: Social page bottom bar fix (no
  `viewport-fit=cover`), SSL.com 2022 root as an app trust anchor, clearer no-response errors;
  `SuperApp-1.9.7-{universal,arm64}.apk`). 37/1.9.6 (2026-09-27 ~06:50: Marketplace back to native
  (`USE_WEB_MARKETPLACE: false`), Social page shop links → native screens via the bridge;
  `SuperApp-1.9.6-{universal,arm64}.apk`). 36/1.9.5 (2026-09-27 06:32: the H5 pages themselves — `web/social`,
  `web/marketplace`, `web/img` bundled into the APK (`assets/web/`, 38 files, +0.85 MB → arm64 40.5 MB),
  `ENV.WEB_MODE: 'bundled'`, render-checked in Chrome; `SuperApp-1.9.5-{universal,arm64}.apk`,
  installed on the SM-A042F). 35/1.9.4 (2026-09-27 ~02:10: **AppO Social + Marketplace as H5** —
  `WebAppScreen` under the Social/Merchant/Marketplace/Store/Product/MarketCategory routes behind
  `ENV.USE_WEB_SOCIAL` / `USE_WEB_MARKETPLACE`, session handover + bridge, honest 404 card while Moe's
  pages do not exist; `SuperApp-1.9.4-{universal,arm64}.apk` in the project root). 34/1.9.3
  (2026-09-26 23:33, clean-rebuilt 2026-09-27 01:19 at the user's request — byte-identical size: old-app → Super App **migration flow**
  (Login "Already have an AppoPay account? · Migrate" → `/signup/migrate/check` → Samilgo SMS OTP →
  old 6-digit PIN → `/signup/migrate/execute` with the device UUID → login-sync), `migrate.*` wrappers,
  `synced` on login-sync, `INVALID_ANDROID_ID` guard; `SuperApp-1.9.3-{universal,arm64}.apk` in the
  project root, arm64 39.7 MB). 33/1.9.2 (2026-09-26: Forgot PIN + Rebind on BaaS v2.0
  (`/signup/forgot-pin/*`, `/signup/rebind/*`, Samilgo Twilio SMS), `PREVIEW_MODE: false`, no
  fake-success paths in reset/rebind, test code 123456 only in signup (debug builds);
  `SuperApp-1.9.2-{universal,arm64}.apk`). 32/1.9.1 (2026-09-25: live catalogue — countries/banks/currencies
  from the API, Panama no longer dropped on Open Account, My Cards relaid like the client's app;
  first SEM-v1.0 then BaaS-v2.0 Forgot PIN). 31/1.9.0 (2026-09-25: rename to SuperApp; 30/1.8.9 = Discover promo
  cards same-to-same as the mock with its own illustrations; 29/1.8.8 = Discover re-laid out after the
  client's mock; both built as `AppoPay-<ver>-{arm64,universal}.apk` in the project root).
  28/1.8.7 (2026-09-25: sign-in via `/signup/login-sync` (mobile +
  6-digit PIN), AppO Rewards gamification screens + XP tracking (`xpTracker`), store Deals strip +
  marketplace cashback wallet, object-error `errText()` fix, doc v3.0 service wrappers). 27/1.8.6
  removed the leftover KYC "Front/Back of the card" image boxes from `SignupDetailsScreen` — the flow runs KYC *after* this screen so
  `verification` images were always empty there; portrait avatar kept. 26/1.8.5 was prod BaaS
  `baas.appofinancial.com` + SEM URL removed, for production-only testing; SEM device-rebind flow wired to LoginScreen (now
  dormant, SEM URL empty); redesigned Social feed / promo / post cards, device-local Like &
  Comment; `/api/v1/auth/login` for e-mail. History: 23/1.8.2 BaaS-only login, 24/1.8.3 + 25/1.8.4
  env pointing changes, 22/1.8.1 SEM Mobile PIN login). Bump both together for every release ask.
- **"APK not signed / debug code" scan from Moe (2026-09-26) — answered, don't re-derive.** The release
  APKs are **v2-signed** (`apksigner verify --print-certs` → `CN=AppO Super App, O=AppO Financial,
  C=PA`, SHA-256 `ac199518…120650`); v1/JAR signing is off because minSdk is 26, so there are **no
  `META-INF/*.RSA|*.SF`** files — a v1-only scanner reports "unsigned" (Android would refuse to install
  a truly unsigned APK). Not `android:debuggable`. The "29 debug references" are RN's DevSupport class
  names in the DEX (`DevMenuModule`, `DevSettingsModule`, `DebuggingOverlayManager`, rn-screens
  `DebugMenuToolbar`, CameraX log text) that every RN release APK carries and that are inert without
  `BuildConfig.DEBUG`; the bundle has **0** `[API]` log strings, 0 `console.log`, and `__DEV__` only as
  a property name. The lone `http://localhost` is axios's default-origin fallback (0 in `src/`). The
  hosts (baas prod/UAT, kyc, promotions, terms, privacy, `appopay.com/r/<code>` referral,
  `api.appopay.com` SEM UAT) are `env.ts` config, not secrets; RN has no runtime env vars. **R8 is already
  on** (`enableProguardInReleaseBuilds = true` → `minifyEnabled` + `shrinkResources`), so the dev classes
  that remain are the ones RN's own keep-rules retain — there is no further "turn on R8" step.
- **APK size (measured 2026-09-26, arm64 release 39.7 MB):** native libs 23.1 MB (`libreactnative` 6.9,
  ML Kit barcode `libbarhopper_v3` 4.9, Hermes 2.5, `libappmodules` 1.8, c++ 1.3, codegen libs), `res/`
  8.0 MB (433 bundled images), DEX 6.1 MB (already R8-minified), JS bundle 3.9 MB (marketplace + social
  ≈ 0.3 MB of it). Dry-run WebP conversion of the 421 PNG/JPG under `src/assets`: 6.44 → 3.40 MB,
  **−3.04 MB** (q80 for photos, lossless where smaller) — the only zero-risk cut. **Fonts contribute
  0**: `src/assets/fonts` (1.5 MB, Inter Tight + Manrope) was never linked (`react-native-asset` never
  run), the APK has no `.ttf`, and no screen uses `fontFamily` — the app renders the platform font with
  `fontWeight` only. **ML Kit stays bundled** (user 2026-09-26: Huawei / no-GMS phones matter, so the
  −5 MB "unbundled" Play-Services variant is out). H5/WebView would not reduce size. Realistic floor
  ≈ 36–37 MB arm64 APK; Play Store AAB splits per ABI/density on top of that.
- **"1.9.3 gives a network error" (user, 2026-09-27 00:30) — not the build.** Verified on the SM-A042F
  (Android 14) with the release APK itself: Login → Migrate → check answered with the server's own
  message ("No existing account found…"), so TLS/R8/config are fine. At the time of the report the
  prod API was stalling (`/api/v1/countries` hit the app's 30 s `REQUEST_TIMEOUT_MS` from the PC too;
  other calls 4–8 s) and the phone had 50 % packet loss to it — a stall > 30 s surfaces as axios
  "Network Error". Two traps found on the way: (1) a **debug** APK built after a version bump carries
  the bumped versionCode/name (the 21:19 debug build read `33 / 1.9.2`), so `dumpsys` cannot tell it
  from the release — check the signer (`apksigner verify --print-certs`; debug = `CN=Android Debug`,
  SHA-256 `fac61745…`); a release APK then fails with `INSTALL_FAILED_UPDATE_INCOMPATIBLE` until the
  debug build is uninstalled. (2) **TLS root:** `baas.appofinancial.com` chains to **"SSL.com TLS RSA
  Root CA 2022"**, which on this Android 14 phone exists only in the conscrypt mainline APEX
  (`/apex/com.android.conscrypt/cacerts/2c63f966.0`), not in `/system/etc/security/cacerts`. Android
  ≤ 13 has no mainline CA store, so a phone on 13 or older very likely lacks the root and every HTTPS
  call fails as "Network Error" in **any** build (browsers still work — they carry their own roots).
  Fix is Moe's: serve SSL.com's cross-signed chain (via "SSL.com Root Certification Authority RSA",
  in Android since 7.x). Ask which phone/Android version showed the error before chasing the app.
  **App-side mitigation since 1.9.7 (2026-09-27):** `res/xml/network_security_config.xml` adds the
  public "SSL.com TLS RSA Root CA 2022" (`res/raw/sslcom_tls_rsa_root_2022.pem`, SHA-256
  `8FAF7D2E…17F2ED`, taken from Git's `ca-bundle.crt`) as an extra trust anchor next to the system
  store (manifest `android:networkSecurityConfig`), so older Androids trust the BaaS certificate too.
  Same build: `api/baas.ts` `noResponse()` replaces axios's bare "Network Error" with "Could not
  connect to baas.appofinancial.com…" vs "…took too long to respond (30 s)", so the next report says
  which it was. The Social page's bottom bar had a white strip under it inside the app: the WebView
  (Chromium 153, edge-to-edge) reports a non-zero `env(safe-area-inset-bottom)` when the page declares
  `viewport-fit=cover`, on top of the SafeAreaView's own bottom inset — `viewport-fit=cover` removed
  from both pages.
- **`./gradlew … | tail -N; echo $?` reports `tail`'s exit code, not gradle's** (learned the hard way
  2026-10-01). A debug build failed, printed `BUILD FAILED` inside the piped output, and still showed
  "exit 0" — so a **half-written APK got installed**, missing `classes15.dex`, and Android answered
  `ClassNotFoundException: com.appopay.MainApplication`. A multidex APK whose `classes*.dex` numbering
  has a **gap** is corrupt: the loader stops at the gap and never sees the rest. Redirect to a log file
  and read `$?` straight from gradle (`./gradlew … > build.log 2>&1; echo "EXIT: $?"`), and sanity-check
  the dex numbering before trusting any APK.
- Per-ABI split APKs (arm64-v8a, armeabi-v7a, x86_64) + a universal APK, signed from
  `android/keystore.properties`. Build with:
  ```
  cd android && ./gradlew assembleRelease --no-daemon -q
  ls -la app/build/outputs/apk/release/*.apk
  ```
- For a faster targeted build during iteration, add `-PreactNativeArchitectures=<abi>`.
- Debug installs onto a device that already has a release build can silently fail to update the
  version shown — `adb uninstall com.appopay` first, then install (signature/downgrade conflict).
- Output naming: `app-arm64-v8a-release.apk` (give this one to most users), `app-armeabi-v7a-
  release.apk` (older 32-bit devices), `app-x86_64-release.apk` (emulator), `app-universal-
  release.apk` (all ABIs, ~2.5x the size — only if the target ABI is unknown).

## Emulator / device testing

- **Current AVD (2026-09-25): `Pixel_8`**, `system-images;android-35;google_apis;x86_64`, 1080x2400
  @420dpi, config has `hw.ramSize=2048`, `disk.dataPartition.size=6G`, `hw.gpu.mode=swiftshader_indirect`.
  The old `Pixel_9_Pro_Fold` AVD, its system image and `cmdline-tools` had all been deleted; they were
  reinstalled that day (`cmdline-tools/latest`, sdkmanager/avdmanager work with Android Studio's JBR 17).
  Launch: `emulator -avd Pixel_8 -gpu swiftshader_indirect -no-snapshot -no-boot-anim -no-audio`
  (boots in ~30 s; screencap works, unlike the fold). Run it as a background task, never with `&`.
- Driving script `scratchpad/emu.py` (regenerate if the scratchpad was cleared): `shot|tap|swipe|text|
  key|link|focus|start`, **raw device pixels** (1080x2400; multiply displayed-screenshot coords by 1.2),
  serial from `EMU_SERIAL` (default `emulator-5554`; `EMU_SERIAL=R8YW70NHCDW` drives the phone).
  **If the user starts tapping the emulator/phone themselves, stop scripted taps at once** and only
  relay the console — scripted taps landed on top of theirs on 2026-09-26.
- **Console debug recipe (2026-09-26):** port 8081 is taken by another project's Metro
  (`D:\AMS_SYSTEM\AMS`) — don't kill it. Run ours with `npx react-native start --port 8082`, then
  `adb uninstall com.appopay` (release signature) and install `app-x86_64-debug.apk` (built with
  `installDebug -PreactNativeArchitectures=x86_64`; `packageDebug` errored on the splits but the
  x86_64 APK was complete). The emulator resolves Metro at `10.0.2.2:8081` = the wrong project, so set
  the dev-server host: push a prefs XML with `<string name="debug_http_host">10.0.2.2:8082</string>`
  to `/data/local/tmp` and `run-as com.appopay cp … shared_prefs/com.appopay_preferences.xml`; on a
  phone `adb reverse tcp:8081 tcp:8082` is enough (done on the SM-A042F 2026-09-26 21:10 with
  `app-arm64-v8a-debug.apk` — native label 1.9.1, JS from Metro; the 1.9.2 release was uninstalled for it). `api/baas.ts` logs every request as
  `[API] METHOD /url → status ms` + body in `__DEV__` — stream with `adb logcat -v raw -s ReactNativeJS:V`
  (Monitor tool, grep `\[API\]|Error`). `curl localhost:8082/reload` does NOT re-run the bundle;
  after a hooks-order Fast-Refresh error (white screen) `am force-stop` + relaunch is the fix.
- **`__DEV__` is FALSE in our debug APKs — use `SHOW_DEV_CONSOLE`, not `__DEV__`, for anything that
  must run on the test phone (2026-09-27).** `debuggableVariants = []` (below) makes the RN Gradle
  plugin bundle the *debug* variant like a release, i.e. `--dev false`, so every `if (__DEV__)` block
  is stripped from `assets/index.android.bundle`. That is why the `[API]` lines silently stopped
  reaching logcat after the switch to self-contained debug APKs, and why a `__DEV__`-gated component
  never rendered. Check with `python -c "import zipfile;print(zipfile.ZipFile(apk).read('assets/index.android.bundle').count(b'[API]'))"`
  — 0 means the dev blocks were stripped. `ENV.DEV_CONSOLE` (env.ts) + the derived
  `SHOW_DEV_CONSOLE` now gate the API logging and the on-device console; **set `DEV_CONSOLE: false`
  before a customer-facing release build.**
- **On-device debug console (2026-09-27, user: "mujhy mobile app ka debug console chahiye").**
  `utils/devLog.ts` (ring buffer of the last 300 entries + `captureConsole()` mirroring
  console.error/warn) and `components/DebugConsole.tsx` (draggable `</>` bubble → full-screen list),
  mounted in `RootNavigator` behind `SHOW_DEV_CONSOLE`. The axios interceptor in `api/baas.ts` feeds
  both logcat and the buffer. Rows show `METHOD /url → status ms`, tap expands the full body; filters
  All / API / Failures + text search; **Share** exports the visible entries as text; the bubble
  carries a red badge with the failure count. Tokens, PINs, OTPs, passwords and card numbers are
  replaced with `<hidden>` before anything is stored, so a screenshot or a shared log is safe.
  Verified on the SM-A042F: bubble renders, list fills from the live prod calls, bodies expand.
- **Metro is unusable on the SM-A042F (2026-09-27) — use a self-contained debug APK.** `adb reverse`
  is registered (`reverse --list` shows it) and `nc localhost:8081` from the phone even returns 0, but
  no request ever reaches Metro; over Wi-Fi the phone cannot ping the PC at all (192.168.100.46, the
  PC's firewall drops it), so the LAN fallback (`debug_http_host = <pc-ip>:8082`) is dead too. The USB
  link also drops every few minutes and each drop clears the reverses. Fix: `debuggableVariants = []`
  in `android/app/build.gradle`'s `react {}` block, so **`assembleDebug` packages
  `assets/index.android.bundle`** and the debug APK runs with no dev server (79.9 MB arm64, ~6 min
  build). `__DEV__` is still true, so the `[API] METHOD /url -> status ms` lines appear in
  `adb logcat -v raw -s ReactNativeJS:V` exactly as before; the cost is no Fast Refresh (rebuild +
  reinstall per JS change). Two traps met on the way: `adb push` to `/data/local/tmp/...` from Git
  Bash is path-mangled (use `MSYS_NO_PATHCONV=1` and `//data/...`), and a **stale
  `shared_prefs/com.appopay_preferences.xml` with `debug_http_host = localhost:8082`** (copied from a
  previous session's `/data/local/tmp/prefs.xml`) silently pointed the app at a port with no reverse —
  write that file through `run-as com.appopay` with base64, never with shell quoting.
- Phone `R8YW70NHCDW` (SM-A042F): had **no** com.appopay at all on 2026-09-26; 1.9.2 arm64 release was
  installed fresh at 20:40 from `android/app/build/outputs/apk/release/` (the root `SuperApp-*.apk`
  copies had been moved away by the user; re-copied). adb `install` needs an absolute path.
- The fold AVD exposes **two** displays. The app runs on **display 0**,
  `EMU_DISPLAY=4619827259835644672` (2076x2152, scale 4.325). `…147201` is display 1, the cover
  screen, and captures as solid black — an earlier note in this file had that id the wrong way round.
- **A fully black `screencap` does not mean the app crashed.** Check `pidof com.appopay` and
  `dumpsys window | grep mCurrentFocus` first. With the default hardware GPU this AVD renders fine
  on screen but captures black on both displays (`exec-out screencap` too). Relaunch the emulator
  with `-gpu swiftshader_indirect` and capture works; that is the only reliable fix found.
- If Metro hangs at 99.9% on the emulator, suspect RAM exhaustion — free RAM (stop other apps) or
  use a release build instead of debug.
- `libVisionCamera.so not found` on the emulator means the APK was built with a restricted
  `reactNativeArchitectures` filter that excluded x86_64 — rebuild without that restriction (or
  with `-PreactNativeArchitectures=x86_64`) for emulator testing.
- **Quick/small UI edits do not need a device check** — change, `npx tsc --noEmit -p .`, short
  reply. Only screenshot/run on device when the user actually asks, or the change is large enough
  that a type-check alone can't catch layout/behaviour issues (e.g. a rewritten flow like AppO
  Social v2, new nav routes).

## Verification checklist before saying a change is "done"

1. `npx tsc --noEmit -p .` → must exit 0.
2. For anything touching navigation: check `src/navigation/types.ts` param lists stay consistent
   with `useNavigation<any>().navigate(...)` call sites.
3. For anything touching money/payment paths: confirm pending vs. paid states are worded honestly
   given the known UAT gaps above.
4. Only then, if warranted by the size of the change or asked for: emulator/device pass.

## Open / outstanding items (update as these resolve)

- Phone (`R8YW70NHCDW`) periodically goes `unauthorized` — needs the on-device USB-debugging
  prompt re-accepted; the emulator is the fallback when that happens.
- Social screens had an emulator pass on 2026-09-21 (v1.7.0, all 5 tabs + camera render, no JS
  errors) but with empty UAT data; `MerchantScreen` (post detail, activate, checkout, storefront)
  is still untested on device.
- `google-services.json` missing → push disabled until the client provides it.
- Card settings now `PATCH /cards/{id}` (`spending_limit`, `nfc_enabled`, `online_payments_enabled`,
  plus `international_enabled` / `notifications_enabled` which the API may ignore) — not yet
  verified against UAT (write call; needs the user's OK).
- BaaS UAT test customer is in `D:\AppO-Docs\Merchant-Portal\Abdur_API_Changes_Report.pdf`
  (section 11); don't paste the password into chat or files.
- **Device pass 2026-09-22** (SM-A042F `R8YW70NHCDW`, arm64 release, BaaS test account). Confirmed
  working: deep links (`cards`, `visa-direct`, `send`), linked-card last4, Add Card's 5 types with
  the OTP gate on Bank only, Gift Cards / Cashback History / Referral, Visa Direct PAN-safety
  wording, `GetCard` Visa programs + currency + terms gate, SessionGuard warning → auto-logout.
  **Still untested on device:** block-with-reason, receipt "Download"/"Contact Support", the
  transfer + Visa Direct OTP steps and SEM card linking (all of those are UAT writes / real SMS —
  they need the user's OK before being exercised).
- "App landed on Social / on a post right after login" (seen 2026-09-22 and twice on 2026-09-23):
  **not a bug.** Checked on 2026-09-23: the Android task's base intent carries no data (no stale
  `appopay://` link), the Home tile opens the Discover feed and stays there, and both 2026-09-23
  occurrences happened while the phone was in the user's hands during scripted automation (the
  feed was scrolled and Like was toggled — things the script never did). Don't chase it again
  unless it happens on an untouched phone.
- Social device pass 2026-09-22 after the client remounted the router: the client's banner renders
  on Discover, the feed shows its honest empty state (no more 404), and "Your Merchants" lists
  Marhaba (`PA · USD · No posts yet`) with a working Follow button. Follow/activate/checkout are
  UAT writes and have **not** been exercised — they need the user's OK.
- `VisaDirectScreen` no longer writes the PAN to AsyncStorage — the v1 key `vd_saved_card` is
  deleted on first run and `vd_card_v2` keeps only `{ last4, mm, yy, fn, ln }`. Do not regress this.
- `/marketing/gift-cards` and `/marketing/push/register` accept an **empty body** and answer
  `200 {"success":true}` — they do not validate input, so never probe them with `{}`.
- `/api/v1/marketplace/categories` works (200); it is `/mobile/marketplace/categories` that 500s.
  Don't report the working one as broken to the client.

## Business context (for conversation, not code)

The client's blueprint (`AppO_Social_Super_App_Technical_Blueprint_v1.1`) frames AppO Social as a
closed loop: discovery → pay → reward → return, with attribution as the real product and several
revenue lines. Known risks discussed with the user: super-app-style bundles mostly fail outside
Asia, two-sided marketplace cold start, cashback funding sustainability, moderation cost, and
scope vs. build capacity. Relevant when advising on product decisions, not when writing code.
