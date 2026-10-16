# 13 — BaaS API integration (Mobile API Documentation v1.1, 2026-09-08)

The app now talks to the **AppO Pay BaaS** (`https://baas.appopay.com` UAT ·
`https://baas.appofinancial.com` PROD) for sign-in/up, accounts, money movement, QR, cards,
marketing and marketplace. The SEM switch gateway (`https://api.appopay.com/<request_type>`) is
kept only for what the document routes through the switch and does not expose on BaaS.

Switch: `src/config/env.ts` → `USE_BAAS: true` (BaaS) / `false` (everything back on the switch,
exactly as before). `BAAS_BASE_URL` is the UAT host; swap in `BAAS_BASE_URL_PROD` for production.

## Files

| File | Role |
|---|---|
| `src/api/baas.ts` | axios client: JSON, `Authorization: Bearer <cp_token>` (token kept in memory + AsyncStorage `cp_token`), `{ error }` → `BaasError(message, status)`, a `401` drops the stored token; `pickList` / `pickFirst` absorb the wrapped shapes UAT actually returns |
| `src/services/baas.ts` | one function per documented endpoint (auth, accounts, cash-in/out/transfer, advanced banking OTP, QR codes, appo-qr scan/pay/generate, cards, Visa issuing/AFT/eligibility, marketing, wallets, invoices, securepay, marketplace) |
| `src/services/baasSession.ts` | adapter: BaaS `user` + `/accounts` + `/cards` (+ `/cards/{id}/balance`) → the `CustomerProfile` / `card_list` shape every screen already renders; BaaS transactions → mini-statement rows; sign-in/sign-up/restore/sign-out; device-side stores (transaction PIN hash, default card, phone→e-mail) |
| existing services | `authService.login/registerCustomer`, `profileService.customerEnquiry`, `paymentService.*`, `pinService.setPin/forgotPin`, `cardService.*`, `reportService.transactionReport`, `promotionService.getPromotions` branch on `ENV.USE_BAAS` — the screens keep calling the same functions |

## Screen → endpoint

| Screen / action | BaaS call |
|---|---|
| Login (phone + 6-digit MPIN) | `POST /api/login { email, password, phone }` → `cp_token` → `GET /api/v1/me`-less profile build from the returned `user` + `GET /accounts` + `GET /cards` |
| Sign-up (after switch OTP + Didit) | `POST /api/register { email, password: mpin, full_name, phone (E.164), country }` → token → `POST /kyc/verify { document_type, document_number }` (best effort) |
| App start | stored `cp_token` → `GET /api/v1/me` → session restored (token dropped when rejected) |
| Home / Account / Cards refresh | `GET /me` + `GET /accounts` + `GET /cards` + `GET /cards/{id}/balance` |
| Home balance card | Σ account balances (Available), Hold = ledger − available (0 on BaaS) |
| Recent Activity / History / Notifications → Payments | `GET /transactions` (account) or `GET /cards/{id}/transactions` (card), newest first |
| Transaction Report | `GET /transactions` filtered by date / status on the device |
| Pay tab balance | `GET /accounts` or `GET /cards/{id}/balance` |
| Activate → Setup Transaction PIN · Security & PIN | `POST /cards/{id}/pin` for a BaaS card; the transaction PIN is also stored (SHA-256, salted with the user id) on the device — BaaS takes no PIN on `/transfer` or `/appo-qr/pay`, so the 4-digit PIN screens check it locally before those calls |
| Card Status (block / unblock) | `POST /cards/{id}/block` · `POST /cards/{id}/unblock` (wallet accounts cannot be blocked from the app) |
| Set default card | no endpoint — remembered on the device, applied when the profile is rebuilt |
| Request a Card | `POST /cards/request { card_type: "virtual", network: "visa" \| "unionpay" }` |
| Add Cards → verify | coupon → `POST /marketplace/coupons/validate`; Visa bank card → `POST /visa/eligibility/check`; others → Luhn on the device |
| Add Money → card form → Pay | Visa Direct → `POST /visa/eligibility/check` then `POST /visa/aft/payin { cardNumber, cardExpiry, amount, currency, sender*, recipient* }`; UnionPay / Pix / USDX / bank → `POST /cashin { method, amount, bank }` |
| Send Money → recipient | no lookup endpoint: the number becomes one synthetic "AppO Wallet" recipient (`p2p:+507…`) |
| Transfer → PIN → Continue | local PIN check → `POST /transfer { to: "+507…", amount, description }` |
| Scan QR | `POST /appo-qr/scan { qr_string }` (documented) → on 404 `POST /appo-qr/parse` + `/appo-qr/validate { qrCode }` → merchant / amount (EMV parsed locally as the fallback) |
| Pay merchant → PIN | local PIN check → `POST /appo-qr/pay { qr_string, amount }` |
| Pay Vendor (My QR + barcode) | `POST /appo-qr/generate { amount: 0, currency: "USD", type: "p2p" }` → `qrCode` |
| Rewards | `GET /marketing/loyalty/user/{userId}` (points) · `GET /marketing/cashback-offers` (Your Offers) |
| Offer tabs (promotionService) | `GET /marketing/{cashback-offers \| discounts \| coupons \| loyalty}`; promotions.appopay.com stays as the fallback |
| Marketplace tab | `GET /marketplace/categories` · `GET /marketplace/products` (sample catalogue while the service is down) |
| Logout | token removed (`cp_token`) |

**Session kind.** `authService.login` tries BaaS first; when BaaS answers a credential error the
same phone + MPIN is sent to the switch (`mobile_app_cust_login`) — accounts created before BaaS
live there (e.g. the +507 63516303 test account). A switch session has no `profile.baas`, and the
auth-gated BaaS branches (`baasSession.active()`) stay off for it; only the public BaaS endpoints
(marketing offers, QR generate/parse/validate) are used in both kinds of session.

Still on the switch (no BaaS route in the document): send / verify OTP, Didit eKYC session +
status, card product list at sign-up, forgot MPIN, change device (rebind), edit profile, entity
transaction limits.

## `card_ref_num` scheme in BaaS mode

Screens treat `card_ref_num` as opaque, so BaaS ids travel inside it:
`acct:<account id>` (AppO wallet account), `card:<card id>` (UnionPay / Visa card),
`p2p:<E.164 phone>` (transfer recipient). `decryptCardNumber` hands the reference back unchanged —
no PAN ever leaves the server on BaaS.

## Contract as observed on UAT (2026-09-10)

* Errors: `{ "error": "message" }` with the HTTP status (`No token`, `Invalid token`,
  `Invalid credentials`).
* `POST /api/register` currently fails server-side: `{"error":"column \"pending\" does not exist"}`
  (HTTP 500) → no test account could be created; every authenticated endpoint is therefore
  unverified end-to-end. Login with a phone number answers `Invalid credentials` — whether
  `/api/login` accepts `phone` at all is an open question for the BaaS team.
* `GET /wallets/supported` → `{ wallets: [{ code, name, nfc, wearable, qr, online, networks }] }`
  (the document shows a bare list) — handled by `pickList`.
* `GET /marketing/cashback-offers` → `{ success, offers: [...] }`; `GET /marketing/loyalty` →
  `{ success, loyalty: { tiers … } }`.
* `POST /appo-qr/generate` answers `{ success, qrCode, qrType, network, crc, length, generatedAt }`
  — the field is `qrCode`, not the documented `qr_string`; it works with `amount: 0` and without a
  token.
* `GET /marketplace/*` → HTTP 500; `GET /visa-issuing/cards` → 404 (not deployed on UAT yet).
* `POST /appo-qr/scan` and `POST /appo-qr/pay` → `Cannot POST` (404, route not registered).
  UAT serves `POST /appo-qr/parse { qrCode }` → `{ success, raw, parsed: { crc, crcValid,
  payloadFormat, initiationMethod, merchantAccount: { "0": "com.appopay.qr", "6": <id>, "7":
  "internal" }, network }, services, valueAdded, network, cardBrand }` and
  `POST /appo-qr/validate { qrCode }` → `{ success, valid, crc, network, serviceType }` instead
  (both without a token). For a standard merchant EMV QR the parser only returns the raw
  `tag_29`, no merchant name / city / amount — the app keeps its own EMV parser for those.
  `qrScan` tries the documented route first and falls back to parse + validate on 404; `qrPay`
  surfaces "QR payment is not available on this server yet" on 404 (preview mode then shows the
  receipt).
* `POST /visa/aft/payin` validates a different field set than documented:
  `senderCardNumber, senderCardExpiry, senderFirstName, senderLastName, recipientAccountNumber,
  recipientFirstName, recipientLastName` (+ `amount`, `currency`). With all of them the request
  reaches the Visa connector and answers `Invalid username/password,login denied.` (server-side
  connector credentials). The app sends the documented names **and** the sender/recipient set;
  sender = recipient = the customer, `recipientAccountNumber` = the wallet account being funded
  (kept as `wallet_info.account_number` by the adapter).
* `POST /visa/eligibility/check` → `{ success: false, error: "mTLS certificates not loaded" }`
  (server-side); treated as "unknown", the pay-in is attempted anyway.

## Assumptions to confirm with the BaaS team

1. `/api/login` by phone number (the design has no e-mail field). The app remembers the e-mail
   used at sign-up per phone number and sends it when it knows it; otherwise it sends the E.164
   phone as `email` + `phone`, then the bare number.
2. The 6-digit MPIN is used as the BaaS `password` — confirm there is no stronger password rule.
3. `POST /cashin` `method` values: the app sends `card` (bank = `UnionPay`), `pix`, `crypto`
   (bank = `USDX`) and `bank_transfer`.
4. `POST /transfer` `to` = recipient phone in E.164.
5. Card `status` strings: `active` → Active, `blocked|suspended|…` → Blocked, anything else →
   Inactive (shows the Activate → Setup Transaction PIN flow).

## Preview mode

Unchanged: with `PREVIEW_MODE` on, every rejected BaaS call still shows the labelled
"Preview mode" alert and the flow continues on the preview account, so the whole app can be
walked on a device before UAT credentials exist.

## Emulator check (2026-09-10, `Pixel_9_Pro_Fold`, release x86_64 build)

* Login → real BaaS reply `Invalid credentials` → labelled preview fallback → Home.
* Pay Vendor code → **live** `appo-qr/generate` payload rendered as QR + barcode.
* Rewards → **live** `marketing/cashback-offers` row ("10% Cashback - Marhaba Santiago");
  points show the sample value (no user session).
* Marketplace → sample catalogue + note (service answers 500).
* Add Money (Visa Direct, $25.00, 4111…1111) → real BaaS validation reply shown in the preview
  alert → receipt.
* Send Money → lookup → preview recipient → wallet → $10.00 → PIN → `POST /transfer` → real
  `No token` reply → preview receipt.
* `adb logcat`: no ReactNativeJS / AndroidRuntime errors.

