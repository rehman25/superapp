# 15 — "Mobile Super App API v1.0" reference vs. the app (2026-09-11)

Source: `Mobile_Super_App_API_Reference.pdf` (AppO Pay, v1.0.0, 10 Sep 2026).
**Analysis only — nothing from this document has been implemented.** Register is excluded, as
asked.

The document describes a **different API surface** from the one the app runs on today:

| | Document | App today |
|---|---|---|
| UAT base | `https://baas.appopay.com/api/v1/mobile` | `https://baas.appopay.com` + `/api/login`, `/api/v1/…` (customer-portal routes) |
| PROD base | `https://baas.appofinancial.com/api/v1/mobile` | not configured (UAT only) |
| Auth | `Bearer` from `POST /auth/login`, 24 h | `Bearer` from `POST /api/login` (`cp_token`), portal 2FA flow |

So this is not a list of "missing calls" on the current base — it is a **parallel mobile
gateway**. Every feature below already works in the app through the portal routes unless marked
otherwise; adopting this gateway would be a migration, not an addition.

## Live probe (2026-09-11, test customer support@stuffrs.com)

Every documented route was called read-only (money-moving POSTs deliberately skipped):

**Works properly**
* `GET /health` → `{status: UP, version 1.0.0, qr_version 2.0.0, schemes 7, vas_services 43}`
* `GET /docs` → the authoritative endpoint list (35 routes, matches the PDF)
* `GET /schemes` → visa 02, mastercard 04, unionpay 15, discover 09, amex 11, jcb 13, appo 26
* `GET /vas/services` → the 43 VAS sub-IDs with formats (static catalogue)
* `POST /qr/generate` → returns a real EMVCo payload (multi-scheme MPM/CPM/P2P)
* `POST /qr/scan` → parses correctly; a generate → scan round-trip returned
  `crcValid: true, valid: true`, schemes `[visa, unionpay, appo]` and the merchant block

**Answers 200 but with empty / stub data (not wired to the database yet)**
`GET /wallet` (balance 0, currency "840"), `GET /cards` (0), `GET /notifications` (0),
`GET /kyc/status` ("pending" — the portal says *verified* for the same customer),
`GET /vas/loyalty` (tier "STANDARD", 0 points — portal says Bronze), `GET /vas/cashback` (0),
`GET /vas/offers` (0 — the portal returns 9 live offers), `GET /marketplace` (0 products —
the portal returns 6), `GET /merchants/nearby` (0).

**Server error — `500 {"success":false,"error":"Cannot read properties of undefined (reading 'query')"}`**
`POST /auth/login` (both email+password and phone+otp), `GET /auth/me`, `GET /accounts`,
`GET /accounts/:id`, `GET /accounts/:id/transactions`, `GET /marketplace/categories`,
`GET /marketplace/:id`, `GET /merchants/:id`.

**Not called (they move money or change state)**
`POST /qr/pay`, `POST /transfers`, `POST /transfers/p2p`, `POST /wallet/topup`,
`POST /marketplace/:id/buy`, `POST /cards/:id/activate|block`, `POST /notifications/:id/read`,
`POST /kyc/submit`. `POST /vas/redeem-coupon` was only probed for its parameter name →
it expects `coupon_code`.

Two more observations: the GET routes answered **without any Authorization header**, so auth is
not enforced on this surface yet; and `POST /auth/login` being down means the gateway cannot be
adopted at all today.

## Endpoint-by-endpoint status

Legend — ✅ the app already does this (through the portal route shown) · ⚠️ the app does it with
a workaround, this route would be the proper one · ➕ not in the app at all.

### Authentication
| Doc endpoint | App | Notes |
|---|---|---|
| `POST /auth/login` | ✅ `POST /api/login` | doc also allows **phone + otp**, which the app does not do (email + password only, like the portal) |
| `POST /auth/register` | — | excluded, as asked |
| `GET /auth/me` | ✅ `GET /api/v1/me` | doc takes `user_id` as a query param instead of reading the token |

### Accounts
| Doc endpoint | App | Notes |
|---|---|---|
| `GET /accounts` | ✅ `GET /api/v1/accounts` | |
| `GET /accounts/:id` | ➕ | the app never needs a single account — the list carries everything |
| `GET /accounts/:id/transactions` | ⚠️ `GET /api/v1/transactions` | the portal route returns everything and the app filters/paginates on the device; this one has `limit`, `offset`, `type` server-side — worth having for long histories |

### QR
| Doc endpoint | App | Notes |
|---|---|---|
| `POST /qr/scan` | ⚠️ `/appo-qr/scan` (404 on UAT) → `/appo-qr/parse` + `/validate` | **the clearest win in this document** — it works today, returns mode, schemes, merchant, payment, `chenChenToken`, vas and a CRC check in one call |
| `POST /qr/generate` | ✅ `POST /api/v1/qr/generate`, `POST /api/v1/qr-codes` | the app generates single-scheme AppO QRs; this one builds multi-scheme EMVCo MPM/CPM/P2P. In my test the `payment` (tags 53/54) and `vas` blocks came back as `undefined` — **the exact payload shape needs confirming with Moe** |
| `POST /qr/pay` | ⚠️ falls back to `POST /api/v1/transfer` | the proper merchant-payment route |

### VAS
| Doc endpoint | App | Notes |
|---|---|---|
| `GET /vas/services` | ➕ | the 43 VAS sub-IDs (cashback 60, discount 61, coupon 62, loyalty 68, offers 69, billPay 70, split 71, subscription 72, crossBorder 73, tax 74, bnpl 80, giftCard 81, remittance 86 …). Live and complete — this is what the VAS tab could be built on top of long-term |
| `GET /vas/offers` | ✅ `/marketing/cashback-offers`, `/discounts`, `/coupons`, `/offers` | one route with a `merchant_id` filter vs. the app's four; the portal ones carry real data today |
| `GET /vas/cashback` | ➕ | cashback **history + total earned** — the VAS tab has no history view |
| `GET /vas/loyalty` | ✅ `/marketing/loyalty`, `/marketing/loyalty/user/{id}` | portal data is richer (tiers, multiplier, points to next tier) |
| `POST /vas/redeem-coupon` | ⚠️ `POST /promotions/coupons/validate` (host down) | the app can only *validate* a coupon; this one redeems it. Param: `coupon_code` |

### Cards
| Doc endpoint | App | Notes |
|---|---|---|
| `GET /cards` | ✅ `/api/v1/cards` + `/visa-issuing/cards/{userId}` | |
| `POST /cards/:id/activate` | ⚠️ `PATCH /api/v1/cards/{id}` / `/visa-issuing/.../activate` | the portal card routes 404 on UAT, so freeze/activate is best-effort today |
| `POST /cards/:id/block` | ⚠️ same | |

### Transfers & wallet
| Doc endpoint | App | Notes |
|---|---|---|
| `POST /transfers` | ✅ `POST /api/v1/transfer` | |
| `POST /transfers/p2p` | ⚠️ falls back to `POST /api/v1/transfer` | proper P2P-by-QR route |
| `GET /wallet` | ✅ derived from `/accounts` | a single wallet balance; the app shows per-account balances |
| `POST /wallet/topup` | ➕ | the app tops up through `advanced-banking/cash-in` (methods → OTP → confirm) |

### Notifications, KYC, merchants
| Doc endpoint | App | Notes |
|---|---|---|
| `GET /notifications` | ➕ | **a real gap** — the Notifications screen is built from local/derived data |
| `POST /notifications/:id/read` | ➕ | |
| `GET /kyc/status` | ✅ `kyc_status` from `/me` | |
| `POST /kyc/submit` | ➕ | the app only does KYC inside sign-up (Didit) |
| `GET /merchants/nearby` | ➕ | would give "Offers Near You", Food Delivery and Taxi real merchants instead of the bundled catalogue |
| `GET /merchants/:id` | ➕ | merchant details + their QR |

### Marketplace
| Doc endpoint | App | Notes |
|---|---|---|
| `GET /marketplace` | ✅ `/marketplace/products` → `/marketing/marketplace` | |
| `GET /marketplace/categories` | ⚠️ derived from the product list | |
| `GET /marketplace/:id` | ➕ | no product-detail screen yet |
| `POST /marketplace/:id/buy` | ➕ | **checkout** — the Market tab and the Home service categories have no buy flow; this returns a QR to pay |
| `GET /marketplace/:id/qr` | ➕ | |

### Info
`GET /schemes`, `GET /health`, `GET /docs` — ➕, useful for diagnostics and for showing which
card networks a QR accepts.

**Tally (register excluded, 34 routes):** 13 already covered by the app through portal routes,
7 covered with a workaround that this gateway would replace, 14 not in the app at all.

## Reference material in the document (not endpoints)

* **Schemes/tags** — Visa 02 (BID 10091528, active), UnionPay 15 (IIN 19550591, active),
  AppO 26 (wallet 39990296, active); Mastercard 04, Discover 09, Amex 11, JCB 13 reserved.
* **QR tags** — 00/01 header, 52 MCC, 53 currency (840 USD, 604 PEN), 54 amount, 58 country,
  59/60 merchant name & city, 62 additional data, 63 CRC, 80 AppO token, 81 AppO VAS.
* **Issuer vs acquirer IIN** — MPM (merchant QR) uses acquirer **19550591**; CPM and P2P use
  issuer **19210591**. The app's `PayCodeScreen` shows portal-generated QRs, so this only
  matters if QR generation moves to this gateway.
* **Peru** — LIGO (PEN+USD, 20-digit CCI, PayIn/Payout/QR, integrated on UAT) and Alfin Bank
  Peru (code 058, 5 modules deployed, *waiting for credentials after DD approval*).
* **Open banking** — Belvo (BR/MX/CL), Plaid (US/CA/EU), Tink (EU) listed as available.
* **Test data** — the 17 accounts and 5 merchants listed are this same test customer's; the
  `…6385` PEN checking account with 100.00 is the balance the app shows on Home.

## What to ask Moe before any of this can be used

1. `POST /auth/login` on `/api/v1/mobile` returns 500 for both documented shapes — until that is
   fixed the gateway cannot be used at all.
2. The same 500 hits `/auth/me`, `/accounts`, `/accounts/:id`, `/accounts/:id/transactions`,
   `/marketplace/categories`, `/marketplace/:id`, `/merchants/:id`.
3. The routes that do answer return empty/stub data for a customer who has real data in the
   portal (accounts, cards, offers, loyalty, KYC) — is this gateway pointed at a different
   database, or still to be wired?
4. Auth is not enforced (GETs answer with no token) — intended for UAT only?
5. `POST /qr/generate`: the exact `payment` / `vas` payload shape (my test produced
   `undefined:undefined:merchant` for cashback and no amount tags).
6. Should the app migrate to `/api/v1/mobile`, or stay on the portal routes and pick up only
   `qr/scan`, `qr/pay`, `transfers/p2p`, `vas/redeem-coupon`, `notifications`, `merchants/nearby`
   and the marketplace checkout when they are live?
