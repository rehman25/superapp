# 17 — AppO Social + Marketplace as H5: the WebView contract (for Moe)

Date: 2026-09-27. Decision from the client: Marketplace and AppO Social are **web pages served by
BaaS and opened inside the app's WebView**; the app only keeps the native pieces that need the
phone (camera / Scan & Pay, payments, cards, notifications). This note is what the web pages can
rely on from the app, and what the app expects from the pages.

## 0. The pages exist — `web/` in this repo (2026-09-27)

The app ships the two pages itself: `web/social/index.html`, `web/marketplace/index.html` and
`web/img/` (36 WebP photos, 0.8 MB). Plain HTML/CSS/JS, no framework, no build step, mobile-first in
the app's design tokens; they call the same `/api/v1/social/*` and `/api/v1/marketplace/*` endpoints
as the native screens with the injected token. A gradle task (`copyWebPages`) copies `web/` into the
APK's assets on every build and the app opens `file:///android_asset/web/…` (`ENV.WEB_MODE:
'bundled'`). **To host them on BaaS instead**, deploy the `web/` folder as-is so that
`/social/index.html`, `/marketplace/index.html` and `/img/…` resolve (the pages use relative
`../img/` and `../marketplace/` links, and switch to `location.origin` for the API when served from
`*.appofinancial.com` / `*.appopay.com`); then the app flips to `WEB_MODE: 'remote'`. The API already
sends `Access-Control-Allow-Origin: *`, which is what lets the bundled copy call it.

## 1. URLs the app opens

| App route (and deep link) | URL |
|---|---|
| AppO Social (`appopay://social/:tab?`) | `https://baas.appofinancial.com/social/?embedded=1&platform=android&app=<ver>[&tab=discover\|merchants\|collection\|profile]` |
| A post / merchant page (`appopay://post/:id`, `appopay://merchant/:id`) | `…/social/?embedded=1&…&post=<postId>[&comments=1]` |
| Marketplace (`appopay://marketplace`) | `https://baas.appofinancial.com/marketplace/?embedded=1&platform=android&app=<ver>` |
| A store (`appopay://store/:merchantId`) | `…/marketplace/?…&merchant=<id>` |
| A product (`appopay://product/:merchantId/:productId`) | `…/marketplace/?…&merchant=<id>&product=<id>` |
| A category (Home / Discover tiles) | `…/marketplace/?…&category=<slug>` |

Both hosts are configurable in the app (`SOCIAL_WEB_URL`, `MARKETPLACE_WEB_URL`); UAT would be
`baas.appopay.com`. `embedded=1` means "you are inside the app": hide your own top bar / bottom
nav / login, the app draws the header (back · title · reload).

**Status 2026-09-27:** `/social/` on prod serves the raw Vite source (`<script src="/src/main.jsx">`,
bare `import React from 'react'`) so it does not run in a browser, and `/marketplace` is 404. Until
the built pages are deployed the app shows "Couldn't load … The server answered 404" with Try again.

## 2. Session handover (no login on the page)

Before the page's own scripts run, the app sets in `localStorage`:

| key | value |
|---|---|
| `cp_token` (and `appo_token`) | the customer's BaaS JWT (7-day access token) |
| `cp_refresh_token` | the refresh token |
| `cp_user` | JSON `{ id, phone, full_name, email, kyc_status }` |

and defines `window.AppO`:

```js
window.AppO = {
  platform: 'android', app: '1.9.3', embedded: true,
  token, refreshToken, user,          // same values as above
  post(msg),                          // raw bridge: window.ReactNativeWebView.postMessage(JSON.stringify(msg))
  scan(),                             // open the native Scan & Pay camera
  close(),                            // close the WebView screen
  navigate(route, params),            // open a native screen (whitelist below)
  openUrl(url),                       // https / whatsapp: / tel: / mailto: — opens outside the app
  share(message, url),                // native share sheet
  setTitle(title),                    // header title
  requestToken(),                     // app replies with window.AppO.onToken(token)
};
```

Use the token as `Authorization: Bearer <cp_token>` on `/api/v1/*` exactly like the customer
portal. If a call answers 401, call `AppO.requestToken()` — the app refreshes with
`/api/v1/auth/refresh` and calls `window.AppO.onToken(newToken)` (define that function on the page).
Do **not** redirect to a login page when `embedded=1`.

## 3. Bridge messages (page → app)

Send with `window.AppO.post({...})` or `window.ReactNativeWebView.postMessage(JSON.stringify({...}))`:

| message | effect |
|---|---|
| `{ type: 'scan' }` | opens Scan & Pay (native camera + QR pay) |
| `{ type: 'navigate', route, params }` | opens a native screen. Allowed routes: `ScanQr`, `PayCode`, `Pay`, `Cards`, `Transactions`, `SendMoney`, `Invoices`, `Coupons`, `Loyalty`, `Cashback`, `Offers`, `Discounts`, `Achievements`, `Leaderboard`, `Notifications`, `TrackOrder` (`{ orderId }`), `Account`, `GiftCards`, `Referral`, `CashbackHistory` |
| `{ type: 'close' }` | closes the WebView screen (back to Home) |
| `{ type: 'openUrl', url }` | opens a link outside the WebView (browser / WhatsApp / dialer) |
| `{ type: 'share', message, url? }` | native share sheet |
| `{ type: 'title', title }` | sets the header title (max 40 chars) |
| `{ type: 'token' }` | app answers with `window.AppO.onToken(token)` |

Anything else is ignored.

## 4. Navigation rules inside the WebView

- Only `baas.appofinancial.com` / `baas.appopay.com` load inside the WebView. Any other link
  (`https://wa.me/…`, external sites) is opened outside — the session must not leak to third parties.
- Hardware/back button: the page's own history first, then the screen closes.
- Pull-to-refresh and the header ↻ reload the page.
- No login screen, no popups/new windows (`window.open` is disabled) — use `AppO.openUrl`.
- The page should render at phone width with no horizontal scroll; the app's header is 60 dp.

## 5. Payments

Anything that moves money stays native: from the page call `AppO.scan()` (QR pay) or
`AppO.navigate('Pay')`. A web checkout that only prepares a server-side pending context
(`/social/checkouts`) must be shown as pending / awaiting confirmation, never as paid — same rule as
the app.

## 6. Going back to native

Both native implementations (AppO Social v2, Marketplace Store → Product → Cart → Checkout) are
still in the app; `USE_WEB_SOCIAL` / `USE_WEB_MARKETPLACE` in `src/config/env.ts` switch per feature.
