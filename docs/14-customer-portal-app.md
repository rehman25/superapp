# 14 — The app is the customer portal (2026-09-10)

Course correction from the client: the Customer Super App is the **mobile version of the
customer portal** at `https://baas.appopay.com/customer-portal`. Its pages and its BaaS API
calls are the spec. The old Kotlin app and the SEM switch (`api.appopay.com`, envelope,
ISO-8583, card_ref_num, decrypt PAN, mini statement…) were the wrong reference and are gone
from the app, except for the sign-up OTP + Didit eKYC steps the client wants kept.

What stays as it was: **Sign-up** (Figma frames), **Lifestyle** and **Market** tabs, and the
visual layout of every screen (the Customer Super App image). Bottom tab "Account" is titled
**My Account**. Cards render as real cards (`BankCard`): AppO Financial logo, chip, contactless
mark, masked number, holder, expiry and the Visa / UnionPay logo.

Test customer (portal login): `support@stuffrs.com` / `Stuffrs2026!` — Moe Alharazi,
+507 65665440, KYC verified, PEN savings + checking accounts, one UnionPay virtual card.

## How the portal was read

`https://baas.appopay.com/customer_portal.js` (854 KB React bundle) was downloaded and parsed:
API base `/api/v1`, token key `cp_token`, helpers `H` (GET) / `U` (POST) / `Qi` (PATCH), 61 call
sites, page routes and labels. Everything below mirrors that bundle.

## Code layout

| File | Role |
|---|---|
| `src/api/baas.ts` | axios client (JWT `cp_token`, `{ error }` → `BaasError`, per-call headers, PATCH) |
| `src/services/portalApi.ts` | every portal call, typed (`portal.*`, `qrParse`, `qrPay`) |
| `src/services/portalAuth.ts` | sign-in exactly like the portal: login → role check → `2fa/status` → `2fa/check-device` → `login-verify` (code or backup) → `trust-device`; `appo_device_id` |
| `src/store/sessionSlice.ts` | user, accounts, cards, Visa cards, transactions, loyalty, wallets, pricing (`loadSession`), money/date helpers |
| `src/store/authSlice.ts` | `signIn`, `verify2fa`, `restoreSession`, `logout` |
| `src/components/BankCard.tsx` | real card art |

## Portal page → app screen → API

| Portal | App screen | Calls |
|---|---|---|
| Login (+2FA) | `LoginScreen` (e-mail + password, authenticator / backup code step) | `POST /api/login`, `/2fa/status`, `/2fa/check-device`, `/2fa/login-verify`, `/2fa/trust-device` |
| Register | sign-up flow (unchanged UI) → `POST /api/v2/register` | `{ email, password (MPIN), full_name, phone (E.164), country, id_type, id_number, dob, gender, address }` |
| Dashboard | `HomeScreen` (image layout) | `/me`, `/accounts`, `/cards`, `/visa-issuing/cards/{userId}`, `/transactions`, `/marketing/loyalty/user/{id}` |
| Accounts / Open an Account | `AccountScreen` (My Account), `OpenAccountScreen` | `/accounts`, `/available-countries`, `/institutions/{country}`, `POST /institutions/{code}/open-account` |
| Wallets | `AccountScreen` → Supported Wallets sheet | `/wallets`, `/wallets/supported`, `POST /wallets/bind` |
| Cards (UnionPay) | `CardsScreen`, `CardDetailScreen`, `GetCardScreen` | `/cards`, `/cards/pricing`, `POST /cards/request { card_type, network }`, `PATCH /cards/{id} { status }`; card settings (limit + 4 toggles) kept on the device like the portal |
| Visa cards | same screens | `/visa-issuing/cards/{userId}`, `/card/{id}`, `cards/create { userId, cardholderName }`, `/activate`, `/fund`, `/pin`, `/block`, `/unblock`, `/balance` |
| Transactions | `TransactionsScreen` (search + Credit/Debit/Pending, grouped by day) | `/transactions` |
| Transfer | `SendMoneyScreen` → `TransferAmountScreen` (Review & Confirm) → `TransferReceiptScreen` | `POST /transfer { to, amount, description }` |
| Cash In / Cash Out | `CashScreen` (method → details → review → OTP → result) | `GET /advanced-banking/{cash-in\|cash-out}/initiate` (methods, banks, agents), `POST …/validate-account`, `…/request-otp`, `…/confirm` |
| Visa Direct | `VisaDirectScreen` | `POST /visa/eligibility/check`, `POST /visa/aft/payin { sender*, recipient*, amount, currency }` |
| QR Pay / My QR | `PayCodeScreen` (static: `/qr-codes` per account, dynamic: `/qr/generate`) | `GET /qr-codes`, `POST /qr-codes { account_id, linked_method }`, `POST /qr/generate { amount, currency, type }` |
| Scan & Pay | `ScanQrScreen` → `PayMerchantScreen` → `PayReceiptScreen` | `POST /appo-qr/scan` (404 on UAT) → `/appo-qr/parse` + `/validate { qrCode }`; pay: `POST /appo-qr/pay` → on 404 `POST /transfer` to the AppO user id in a p2p QR |
| Invoices | `InvoicesScreen` | `/invoices`, `POST /invoices { amount, currency, description, due_date }`, `POST /invoices/{id}/pay` |
| Promotions / My Offers / Loyalty | `RewardsScreen` | `/marketing/cashback-offers`, `/discounts`, `/coupons`, `/loyalty/user/{id}`, `POST /marketing/offers/{id}/activate`, `POST /marketing/loyalty/redeem` |
| WhatsApp Banking | `WhatsAppBankingScreen` | `POST /whatsapp/{balance \| payment-link \| bill-pay \| transfer}` |
| B2B | `B2BScreen` (Orders, Payouts, Virtual Cards, Border Trade) | `/b2b/card-acquiring`, `/b2b/payouts` + `POST /b2b/payout`, `/b2b/virtual-cards` (+ `PATCH`), `/b2b/border-trades` + `POST /b2b/border-trade` |
| Settings | `ProfileScreen` (Personal Information, KYC), `TwoFactorScreen` | `/me`, `/2fa/status`, `POST /2fa/enable`, `/2fa/verify`, `/2fa/disable`, `/2fa/trust-device` |
| Pay tab | `PayScreen` | tiles to all of the above |

## UAT status seen while building (2026-09-10)

* Working with the test customer: login, me, accounts, cards, transactions, qr-codes, wallets,
  wallets/supported, invoices, cards/pricing, available-countries, institutions/PE,
  advanced-banking initiate, marketing (offers, loyalty, campaigns), b2b lists, 2fa/status.
* `visa-issuing/*`, `marketplace/*`: upstream connector answers "Invalid username/password,
  login denied" (server-side credentials) — the app shows the error / empty state.
* `appo-qr/scan|pay`, `cards/{id}/*`, `whatsapp/balance` (GET), `qr-history`, `settings`,
  `b2b/orders` (GET): not registered on UAT — handled with the fallbacks above.
* `institutions/PA` is empty (no Panama institutions yet); Peru has 7.

## Removed

Switch-only screens and services (Add Money card flow, Scan Card OCR, Add-on/linked cards,
Transaction PIN dialog, Transfer PIN, Pay PIN, card status / limits / forgot PIN, transaction
report, edit profile, preview account), the NFC host-card-emulation scaffold, ML Kit text
recognition. The switch client (`src/api/envelope.ts`, `httpClient.ts`) remains only for the
sign-up OTP / Didit calls.

## Emulator check (2026-09-10, Pixel_9_Pro_Fold, release x86_64, test customer)

Login (email + password) → Home with live data (Hello Moe, S/ 100.00 PEN, UnionPay ****1310 card
art, Bronze · 0 points) · session restored on relaunch from the stored `cp_token` · My Account
(8 accounts, KYC Verified, Open an Account with Panama/Peru + institutions) · My Cards + card
detail (freeze / settings / details) · Get a Card (pricing: virtual free, physical $5) · Pay tab
· Transactions (grouped, filters) · Transfer (recipient step) · Cash In (methods, 14 banks and
agents from `initiate`) · Visa Direct · My QR (static QR created via `POST /qr-codes`, one per
account) · Invoices · WhatsApp Banking · B2B (4 tabs) · Rewards (live cashback offer, loyalty)
· Personal Information · Two-Factor Authentication. `adb logcat`: no ReactNativeJS /
AndroidRuntime errors.

Release: `android/app/build/outputs/apk/release/app-{universal,arm64-v8a,armeabi-v7a}-release.apk` (signed with
`android/app/superapp-release.keystore`, R8 on, label "Super App", Android 8.0+).

## App identity & UI polish (2026-09-11)

* App name **"Customer Super App"** (`android/app/src/main/res/values/strings.xml`, `app.json`).
* Launcher icon generated from the AppO Financial emblem — legacy + round PNGs for every density
  plus an adaptive icon (`mipmap-anydpi-v26/ic_launcher.xml`, foreground = emblem in the safe
  zone, background = white→light-blue gradient). Regenerate with the script in the session
  scratchpad (`make_icons.py`) if the artwork changes.
* Shared UI kit `src/components/ui.tsx`: `shadow.card` / `shadow.float`, `PressableScale`
  (tap scale), `SectionHeader`, `Skeleton` / `SkeletonRows`, `EmptyState`, `Chip`, `tint(i)`
  pastel tile colours. Applied to Home (avatar + greeting header, bell with unread dot, balance
  hide toggle, tinted quick-action tiles), Pay, Transactions, My Account and My Cards; the tab
  bar has a top shadow.
* `MainActivity.onCreate(null)` guards the react-native-screens "ScreenFragment can only be
  instantiated with a Screen" crash when Android recreates the Activity.
* The separate `release/` folder was removed — APKs are delivered from
  `android/app/build/outputs/apk/release/` (`app-universal-release.apk` for hand-off,
  `app-arm64-v8a` / `app-armeabi-v7a` for per-device installs).

## Market tab (2026-09-11)

Real artwork instead of icon placeholders: an auto-rotating banner carousel and product imagery
from the AppO / merchant banners bundled with the app (`src/assets/home.ts`), plus an
"Offers Near You" strip. Data comes from `GET /marketplace/products` when that service is up
(it carries `images`, which win over the bundled art) and otherwise from
`GET /marketing/marketplace`, which is live today — 6 AppO marketplace items with name, price,
category and blurb; the category chips are built from that data (All · Placement · Reach).

## Home redesign — "Customer Super App" reference (2026-09-11)

The client's second reference image replaces the first Home layout. `HomeScreen` now renders,
top to bottom: AppO logo · search · bell (badge = transactions in the last 7 days) → the
customer's **photo** (or initials), "Hello, {first name} 👋" + time-of-day greeting, loyalty tier
pill (`/marketing/loyalty/user/{id}`: tier label + points) → **Wallet Balance** card with hide
toggle, currency pill, "+ Add Money" (Cash In) and its actions Send (Transfer), Scan & Pay,
Pay Bills (Invoices), Transfer (Cash Out), More (Pay tab) → **Bank Account** banner (Open
Account) → **AppO Card** strip (last 4 + UnionPay | Visa logos → card detail, or Get a Card) →
**services grid** → the portal Dashboard **Quick Actions** (all 12) → promo carousel → Featured
in Marketplace (`/marketing/marketplace`) → Recent Activity.

Responsive: built from `useWindowDimensions` — the services grid is 5 columns (4 under 360 dp),
quick actions 4 (3 under 360 dp), tiles are percentage widths, banners are `width − gutters`,
and labels shorten below 380 dp.

**Services grid → Marketplace category.** Marketplace, Travel, Food Delivery, Taxi & Ride,
Top Up, Groceries, Lifestyle, Movies & Events, Insurance, Loans. Marketplace opens the Market
tab, Lifestyle the Lifestyle tab; every other tile opens `MarketCategoryScreen` (route
`MarketCategory { category }`) — hero, search, filter chips and merchant sections (e.g. Food
Delivery → "Popular restaurants" / "Fast food"). Catalogue lives in `src/data/services.ts`
with the bundled banner artwork; live products from `GET /marketplace/products` whose
`category` matches are listed first when that service is up. Checkout is not wired — tapping an
item explains that.

**Customer photo.** `/me` has no avatar field, so the picture is chosen on the device with
`react-native-image-picker` (camera / gallery / remove — `chooseProfilePhoto` in
`src/components/Avatar.tsx`) and kept in AsyncStorage as `profile_photo:{userId}`; `loadSession`
restores it into `session.photo`. Entry points: the camera badge on the Home avatar (long-press
the avatar to change), and the avatar on Personal Information. `Avatar` is also used on My
Account.

`src/services/marketplaceData.ts` is the shared product loader (Market tab, Home strip, category
screens). `@react-native/assets-registry` was added as a dependency — react-native-svg 15.15
imports it and RN 0.87 no longer ships it transitively (Metro failed to resolve it).

Verified on the Samsung SM-A042F (360 dp wide, Android 14) with the test customer: Home top to
bottom, tier pill, carousel snapping, Food Delivery category, photo picked from the gallery and
still shown after a relaunch; no ReactNativeJS / AndroidRuntime errors.

## Bottom tab: Market → VAS, and currency flags (2026-09-11)

Home already carries the storefront (services grid + "Featured in Marketplace"), so the 4th tab
is now **VAS — Value Added Services** (`RewardsScreen`, the portal's `/my-offers` page:
Cashback · Discount · Coupon · Offers · Loyalty). Tabs: **Home · My Account · Pay · VAS ·
Lifestyle**. `Marketplace` became a pushed stack screen (`AppStackParamList.Marketplace`) reached
from the Home Marketplace tile, the Featured strip's "See All", the search box and the cart
button on a category page; it shows a back arrow when pushed. The Home VAS quick actions
(Coupons / Discount / Offers / Loyalty / Cashback) now switch to the VAS tab with
`navigate('Tabs', { screen: 'VAS', params: { tab } })` instead of pushing a screen, so the tab
bar stays visible; the old `Rewards` stack route is gone.

**Currency flags.** `src/data/currencyFlags.ts` maps 54 ISO-4217 codes to a country
(PEN → Peru, USD → United States, PAB → Panama …) and `src/components/CurrencyFlag.tsx` renders
a round flag with a fallback. Used on My Account (each account's avatar + the "PEN · Peru" meta
row + the Total Balance box) and in the Home wallet currency pill. The reference flag pack is not
uniform — several PNGs carry transparent padding (`flag_peru.png` is 84×96 with the flag in a
55×39 box), which rendered tiny inside a circle — so `scratchpad/make_currency_flags.py` trims
each mapped flag to its bounding box, scales it to cover a 96×96 square and writes
`src/assets/images/currency/<CODE>.png` plus the generated require map
`src/assets/currencyFlags.ts` (299 KB total). Re-run that script after adding a currency.

**AppO Card strip — tappable network logos (2026-09-11).** On Home the strip is no longer one
button: the body (AppO logo + last 4) opens the newest card, the **UnionPay** logo opens that
customer's UnionPay card (`/cards`) and the **Visa** logo opens their Visa card
(`/visa-issuing/cards/{userId}`). When the customer has no card on the network tapped, it opens
`GetCard` with that network preselected (`GetCard: { network?: 'unionpay' | 'visa' }`) — which is
what the UAT test customer sees for Visa, since the Visa issuer connector is down.

### VAS tab UI (rebuilt 2026-09-11)

`RewardsScreen` was redesigned after the tab move (the old five `flex: 1` chips clipped their
labels and the offer rows were flat):

* **Loyalty summary header** — gradient card with tier, points, progress to the next tier and a
  "My Loyalty" shortcut, visible on every tab (`/marketing/loyalty/user/{id}`).
* **Scrollable tabs** with the tab's own accent colour and a count badge, so no label is clipped.
* **Offer cards** — value badge (percentage, fixed amount or the type's short code), merchant ·
  city, description, chips for code / remaining uses / min amount / max discount / end date, and
  an Activate button in the offer's accent colour (green cashback, orange discount, purple
  coupon, blue offers). The badge caption and colour come from the offer's own `type`, which is
  what the mixed **Offers** tab needs: live UAT data has `cashback | discount | coupon` (percent
  in `value`) plus `buy_x_get_y | bogo | tiered | spend_save | bundle | second_pct` (value 0,
  rendered as B1G1 / TIER / SAVE / SET / 2ND); rows also carry `used` / `max_uses` → "N left".
* **Loyalty tab** — points card with Earned / Redeemed / Multiplier, Redeem, the loyalty QR,
  tiers (the current one outlined with a "You" pill) and history.
* Skeleton cards while loading and `EmptyState` cards per tab instead of bare text.

### Pay tab UI (rebuilt 2026-09-11)

The old grid used `width: '22.6%'` with a flex `gap`, so only three tiles fitted per row and the
fourth column stayed empty. `PayScreen` now:

* computes its column count from `useWindowDimensions` (4 columns, 3 below 340 dp) with
  percentage tile widths, `justifyContent: 'space-between'` + `rowGap`, and invisible spacers so
  a short last row stays left-aligned — in landscape the same four columns just get wider;
* groups the twelve features the way the portal's money menu does — **Send & Receive**
  (Scan & Pay, My QR, Transfer, Invoices), **Money In & Out** (Cash In, Cash Out, Visa Direct,
  Wallets), **Cards & More** (My Cards, History, WhatsApp, B2B) — each group exactly one row,
  with a fixed accent colour per feature instead of the cycling tint;
* has a richer balance card: currency flag + code pill, available balance that shrinks to fit,
  "N accounts · N cards · X on hold", and three actions (Cash In · Transfer · Cash Out);
* header carries both a Scan and a My QR shortcut, and the empty activity state is a card.

**Home top bar (2026-09-11).** `financial_logo.webp` is a 2340×1598 canvas whose artwork only
occupies 1960×791 — half the height is empty padding, so at `resizeMode="contain"` in a 124×44
box the lockup rendered tiny and the tagline was unreadable. `src/assets/images/financial_logo_trim.png`
(generated by cropping to the alpha bounding box, 416×168) is now used as `images.logoTrim` in
the header at 104×40 (92×36 under 380 dp), which matches the client's reference. The search
pill takes the rest of the row and its placeholder shortens to "Search products…" below 400 dp
instead of truncating mid-word, and the bell keeps its unread badge.

## Sign in with a mobile number (2026-09-12)

The login screen now asks for a **mobile number** (country picker, Panama +507 by default) and a
password; "Use email instead" switches the field back to e-mail, which is still what the backend
actually accepts.

**Why the fallback exists.** No BaaS route takes a phone number today (probed 2026-09-12):

* `POST /api/login` and `POST /api/v1/auth/login` → **401** for every shape tried
  (`{phone,password}`, `{mobile,…}`, `{username,…}`, `{identifier,…}`, `{phone_number,…}`, and the
  number in the `email` field, E.164 / plain / local);
* `POST /api/v1/mobile/auth/login {phone, otp}` (the documented one) → **500
  `column "name" does not exist`** for *any* phone and OTP, including an unknown number;
* there is no send-OTP endpoint anywhere — `/api/v1/auth/send-otp`, `/otp/send`, `/send-otp`,
  `/auth/request-otp` and the `/api/v1/mobile/*` equivalents all 404;
* no phone → account lookup route exists either.

**How it works.** `portalAuth.signInWithPhone(e164, password)`:

1. posts `POST /api/login { phone, password }` — the day the backend accepts a number this is the
   whole story (a 401/400/404 falls through, anything else is a real error);
2. otherwise resolves the number through `services/phoneDirectory.ts`, a device-local
   phone → e-mail map (`appo_phone_directory` in AsyncStorage, matched on the last 9 digits so
   "+507 6566-5440", "00507…" and "65665440" are the same key), then signs in with that e-mail;
3. if the number is unknown on this device it says so plainly and points at "Use email instead".

The directory is filled from `GET /me` inside `loadSession` — the portal's **login response has
no `phone` field**, only `/me` does — and on session restore, so one e-mail sign-in (or the
sign-up flow) is enough to enable number login on that device afterwards. Both paths share
`finishLogin`, so the role check, the 2FA decision (`/2fa/status` → `check-device` →
`login-verify` → `trust-device`) and the token storage are identical.

Verified on the Samsung SM-A042F: e-mail sign-in → logout → **+507 65665440 + password** → Home
with live data (S/ 100.00 PEN, Bronze member); an unknown number shows the "use your e-mail once"
message instead of a silent failure.

**Home quick actions (2026-09-12).** The grid now carries 14 tiles — the portal Dashboard's
eleven plus Bill Pay (WhatsApp), and **Visa Direct** and **Invoices**, which the client asked for
on Home (they were only reachable from the Pay tab). Short last rows are padded with invisible
spacers so the tiles stay left-aligned at any column count.

**Profile picture (2026-09-12).** The customer's picture on Home, My Account and Personal
Information is a fixed app asset — `src/assets/images/avatar_default.jpg` (`images.avatar`), a
real head-and-shoulders portrait from Unsplash (Unsplash Licence: free for commercial use, no
attribution required), cropped square to 384×384; `Avatar` clips it to a circle. The upload feature is gone:
`chooseProfilePhoto`, the camera badges, the AsyncStorage `profile_photo:{userId}` store and the
`session.photo` state were all removed, and `Avatar` simply renders the asset.
`react-native-image-picker` stays a dependency — Scan & Pay still uses it to read a QR from the
gallery.

## Home rebuilt 1:1 to the client's reference (2026-09-12)

The client asked for the Home mock "200%": same images, same icon style and sizes, the same
banner. `HomeScreen` now renders, top to bottom:

* **Blue sky header** (`#2A78FF → #6FB0FF`, rounded bottom) with the white AppO lockup
  (`images.logoWhite`), a translucent white search pill and the bell (badge = transactions in
  the last 7 days).
* **Profile card** — photo (`images.avatar`), "Hello, {first name} 👋" + time-of-day greeting,
  navy loyalty pill (tier label + points from `/marketing/loyalty/user/{id}`).
* **Wallet Balance** card — eye toggle, balance, "+ Add Money" (Cash In) and the reference's five
  actions with **solid glyphs**: Send (solid blue) · Scan & Pay · Pay Bills (Invoices) ·
  Transfer (Cash Out) · More (Pay tab).
* **Bank Account** banner — blue bank tile, green "New" pill, "Open your AppO Bank Account",
  "Save, receive salary, and grow your money.", "Open Account ›" → Open Account.
* **AppO Card** strip — navy, the two overlapping circles from the mock, "AppO Card •••• •••• last4",
  UnionPay | VISA logos (each opens that network's card), chevron.
* **Services grid** — 5 × 2 tinted rounded squares with solid glyphs in the mock's colours
  (`SERVICE_LOOK` in HomeScreen; new `*Fill` icons in `components/Icon.tsx`).
* **Promo carousel** — every slide is a photo with a blue panel fading into it (inline
  react-native-svg gradient), title, subtitle, white "Book Now →" pill, "Up to 50% OFF"-style
  badge and dots. Slide 1 is the mock's "Explore the World" (`explore_world.jpg`, Maldives
  overwater villas); the others use `promo_food/ride/qr/shop.jpg`.
* **Featured in Marketplace** — the mock's four product cards (Wireless Earbuds S/ 199, Running
  Shoes S/ 249, Smart Watch S/ 399, Leather Handbag S/ 349) with real product photos
  (`product_*.jpg`) and a cart glyph; "See All" opens the live Marketplace. This strip is a
  curated showcase until the marketplace API carries consumer products.
* then the portal Dashboard **Quick Actions** (14) and **Recent Activity**, as before.

All photos are Unsplash (Unsplash Licence — free for commercial use, no attribution required),
downloaded once and bundled under `src/assets/images/home/`. The bottom tab bar was left as the
client decided earlier (Home · My Account · Pay · VAS · Lifestyle); the mock's tab bar differs
(Marketplace / centre Scan & Pay / Rewards / Profile) and can be switched on request.

**Session survives a flaky server (2026-09-12).** UAT answered `502 Bad Gateway` on `GET /me`
during a restart and the app bounced the signed-in customer to Login. `portalAuth.restore()`
now only ends the session on **401/403**; on any other failure (5xx, timeout, no network) it
re-opens the app on the last profile cached in AsyncStorage (`cp_user`, written on every
successful sign-in / restore, cleared on logout and on a rejected token) and the screens reload
their data when the server is back.

**Home fine-tuning with the client (2026-09-12, section by section):** smaller white logo
(rebuilt from the uncropped colour lockup — the shipped white PNG had the "O" cut off); profile
row without its white card, smaller photo/text; compact Wallet card (24px balance, 44px action
circles with Material `send / qr_code / description / swap_horiz / more_horiz` at 24px);
compact Bank Account banner; AppO Financial lockup instead of the two circles on the card
strip, everything on it smaller; services grid with 46px boxes and the reference's Material
glyphs at 27px (tilted `flight`, `shopping_bag`, `restaurant`, `local_taxi`, phone+,
`shopping_basket`, `favorite`, rotated `confirmation_number`, `health_and_safety`, bars+arrow);
promo banner ≈110 dp with 3.2:1 photos, the Explore the World slide zoomed on the Maldives
bungalows (mirrored so they sit under the fade on the right).

### Banner photo fix (2026-09-12, evening)

- The carousel photo (`promoArt`) was an absolutely positioned `Image` with `top/right/bottom: 0` + `width: '72%'`. On Fabric that box laid out about **twice the card height**, so `resizeMode="cover"` only ever showed the top half of every slide's photo (verified with a four-colour test image). Fix: the `Image` now gets an explicit `width: round(bannerW * 0.72)` / `height: bannerH`.
- "Explore the World" art re-cut from the vivid resort photo (`ref/beach2.jpg`, pool + palms + ocean) to the photo box's ratio — `src/assets/images/home/banner_explore.jpg` (900×400, 2.25:1); the old `explore_world.jpg` is gone. Fade stops `0 / 0.4 / 0.54 / 0.68` (`#1B5CE6`), so the photo is fully clear on the right third and dissolves under the copy.
- Note for testing with `adb input swipe`: the carousel's `onMomentumScrollEnd` does not fire for a drag without fling, so the dot indicator can lag one slide behind — a finger flick updates it normally.

### Featured in Marketplace → reference (2026-09-12, evening)

- Four cards fill the row (`featW = floor((contentW - 8*3) / 4)`, ~82 dp on the A04): white card radius 12 / padding 5, square photo tile (`#F1F4FA`, radius 9), name 9.5 bold (fits on one line via `adjustsFontSizeToFit`), price 10.5 bold + 12 px blue cart.
- Product photos re-cut to match the reference (Unsplash, 320×320): white AirPods (`1572569511254`), the red Nike Free recoloured to blue on a light ground (`1542291026`, hue-shifted with a flood-fill background mask), black Apple Watch (`1546868871`), tan leather handbag (`1590874103328`).

### Quick Actions → four tiles (2026-09-12, evening)

- Home now shows only **Bill Pay · Loyalty · Visa Direct · Transfer** (`HOME_QUICK`), in the solid-icon style of the wallet card / services grid (`billFill`, new `starFill`, new `cardFill`, `transferFill`; tinted 40 dp rounded squares, radius 12). Tiles are smaller: radius 14, padding 10, label 10.5, sub 8.5. "See All" still opens the Pay tab, which carries the full portal action list; the old 14-item `QUICK_ACTIONS` constant on Home is gone.

### Bottom tabs → client design (2026-09-12, evening)

- Tab bar is now a custom `AppTabBar` (`navigation/MainTabsNavigator.tsx`): **Home · Marketplace · Scan & Pay · Rewards · Profile**, Scan & Pay as a raised 58 dp blue disc with a white ring in the middle; active Home uses the filled house (`homeFill`), the rest are the outline `bag` / `gift` / `user` icons, labels 10.5 bold.
- Route names are unchanged so existing `navigate()` calls keep working: Marketplace tab = `MarketplaceScreen` (was a pushed screen; its back button is gone), Scan & Pay = `Pay` (PayScreen), Rewards = `VAS` (RewardsScreen), Profile = `Account` (My Account). **Lifestyle** left the bar and is a pushed stack screen with a back button, opened from Home's services grid (`go('lifestyle')`). `MarketCategory` back → `Tabs { screen: 'Marketplace' }`.

### Tabs, second pass (2026-09-12, evening)

- Final bar: **Home · Marketplace · Scan & Pay · VAS · Lifestyle** — the client swapped Profile for Lifestyle and titled the offers tab "VAS" instead of "Rewards". My Account is now the pushed `Account` stack screen (back button added), opened from the Home avatar and Pay → Wallets; Lifestyle is a tab again (back button removed).
- Home bell (2026-09-12): solid white `bellFill` glyph (24) in a 42 dp translucent white disc, unread shown as a small red dot (no count) — matches the reference header.

### Pay tab → Home's design language (2026-09-12, late evening)

- Tiles now match Home's Quick Actions: 40 dp tinted **rounded square** (radius 12) instead of a 44 dp circle, card radius 14 / padding 10, label 10.5 bold navy on one line.
- Solid glyphs everywhere, new ones added to `Icon.tsx`: `scanFill`, `walletFill`, `historyFill`, `chatFill`, `cardsFill`, `minusBold` (plus the earlier `qrFill` / `transferFill` / `billFill` / `plusBold` / `cardFill` / `chartFill`).
- Colours = Home's tints (`#E4EEFF/#2E7CF6`, `#E2F7E9/#1FAE55`, `#EEE6FF/#7B4DFF`, `#FFEEDD/#FF7A00`, `#FFE4E2/#F03B2E`, `#FFF3D6/#F5A300`), titles in `NAVY #0A1E5A`, header buttons in `BLUE #1E6BFF`.
- Balance card uses Home's header gradient `#2A78FF → #6FB0FF`, radius 20, value 26 (22 compact), action pills 32 dp — smaller than before. Group titles 14.5.
- The centre tab button now opens the **scanner** directly (`navigation.getParent()?.navigate('ScanQr')`) instead of switching to the Pay tab; the Pay screen itself is still reachable from Home → Quick Actions "See All" (`go('more')`).
- Pay glyphs are real objects now, like Home's services grid: piggy bank (Cash In), banknotes (Cash Out), receipt (Invoices), briefcase (B2B), paper plane (Transfer), scanner frame with QR dots (Scan & Pay) — new `piggyFill`, `cashFill`, `receiptFill`, `briefcaseFill` in `Icon.tsx`; the stacked-card and banknote glyphs use a 0.5-opacity back layer for depth.
- The balance card's Cash In / Transfer / Cash Out pills were removed (the same actions sit in the tile grid right below); the card is just balance + currency + account/card count.
- A group-card variant (one white card per section, 46 dp chips, like Home's services grid) was tried on the user's request and **reverted**: the client prefers the individual white tile per action. Pay keeps per-tile cards with 40 dp tinted chips.
- Tinted chip behind each Pay glyph removed on the client's request: the white tile is now the only surface and the icon sits on it in its own colour at 26 dp (the `T` tints stay in the data for the `fg` colour).
- Final Pay tile metrics: card radius 12, padding 6/3, icon slot 34 dp with a 29 dp glyph (no chip), label 9.5 — smaller boxes with a bigger icon, per the client's last pass.
- The Pay tab's WhatsApp tile uses the real brand mark (`whatsappBrand` in `Icon.tsx`: #25D366 bubble + white handset; it ignores the `color` prop) since the tile links to WhatsApp Banking.

### Lifestyle tab icons (2026-09-12, late evening)

- Outline glyphs in one blue on grey chips replaced by solid objects in their own colour on tinted chips (46 dp / radius 13, icon 26), the same treatment as Home's services grid: Flights ✈ blue, Hotels 🛏 purple, Trains 🚆 green, Bus 🚌 orange, Cabs 🚕 amber, Movies 🎬 pink, Events 🎟 rose, Gaming 🎮 purple, Wellness ❤ rose, Mobile 📱 red, Electricity ⚡ amber, Gas 🔥 orange, Water 💧 blue, More ⋯ grey. "Your Trips" uses the filled plane on a blue chip.
- New glyphs in `Icon.tsx`: `hotelFill`, `trainFill`, `busFill`, `filmFill`, `gamepadFill`, `boltFill`, `flameFill` (with an inner tongue so it reads as fire), `dropFill`.

### Open an Account → real bank marks (2026-09-12, night)

- `GET /api/v1/institutions/PE` returns 7 partners (bcp, interbank, bbva_pe, scotiabank, pichincha, ligope, alfin) and carries **no logo field**, so each bank's own mark is bundled: `src/assets/images/banks/<code>.png` (96×96, fetched from each bank's own site icon), exposed by `src/assets/banks.ts` (`bankLogo(code)`), shown on a white 38 dp rounded tile in the institution row. An institution with no bundled mark falls back to the generic `bankFill` glyph, so new countries keep working.
- Panama (`/institutions/PA`) still returns 0 institutions — the "No institutions available in this country yet" state is server truth, not an app bug.

**Gotcha recorded:** the Android applicationId is **com.appopay**, NOT `com.appopay.superapp`. `adb shell am force-stop com.appopay.superapp` is a silent no-op, which cost a debugging cycle (the phone kept showing a stale red box while Metro was already healthy). Use `adb shell am force-stop com.appopay` / `monkey -p com.appopay`.

### Login by mobile number — real endpoint (2026-09-15)

- BaaS now ships **POST /api/v1/auth/login `{ phone, password }`** → `{ success, token, user: { id, phone, email, full_name, kyc_status, role } }`. Verified live: `phone` must be **bare digits with the country code** (`50763516303` → 200); `+50763516303` or `63516303` → 401 `Invalid credentials`. The returned token is a normal session token (`/me` 200, `/2fa/status` 200).
- `portal.loginWithPhone` calls it; `portalAuth.signInWithPhone` strips everything but digits (`loginPhone()`: `+507 6351-6303` → `50763516303`), then runs the same tail as e-mail login (customer-role check → 2FA decision → store `cp_token`). A 401/400 becomes "Incorrect mobile number or password."
- The device-local phone → e-mail directory (`services/phoneDirectory.ts`) that stood in for the missing route is **deleted**, with its calls in `portalAuth` and `sessionSlice`. "Use email instead" still signs in through `POST /api/login`.
- Test customer Moe Alharazi's number on the server is now **+507 6351 6303** (the older +507 6566 5440 returns 401).

### API Changes Report (Abdur, 14 Sep) — audit + Open Account fix (2026-09-16)

- Read `Abdur_API_Changes_Report.pdf` + `Abdur_Customer_Offers_Fix.pdf` and checked UAT read-only. **`GET /api/v1/available-countries` now 404s** ("Cannot GET"), which left Open an Account with "No countries available" (v1.2.9 included) and emptied the Cash In/Out fallback bank list.
- Fix: `portal.allInstitutions()` = `GET /api/v1/institutions` (58 banks with `country`: PA 8, US 6, BR 5, AR 5, PE 7, MX 6, CO 6, CR 5, SV 5, NI 5). `countriesOf()` derives the chips in server order with flag + name ("🇵🇦 Panama", Panama pre-selected); banks for the chosen country are filtered locally from the same response, so the screen makes one request instead of 1 + one per country. `availableCountries` was removed; Cash screen fallback uses the same list.
- Still open from the report (not requested yet): register → `POST /api/v1/auth/register { phone, password, full_name, country, email? }` (app still on `/api/v2/register`), the 10-country login/register dropdown, Panama bank logos (8 banks show the generic glyph), per-offer QR + Download/Print. UAT offers endpoints (`/marketing/offers|cashback-offers|coupons`) currently return **0** — server data, not an app issue. WhatsApp-pay / card & bank linking / Meta OAuth are backend/WhatsApp-channel features; the report asks nothing of the customer app for them.

### Cashback / Discounts / Coupons / Offers / Loyalty as separate screens (2026-09-16)

- New stack routes `Cashback`, `Discounts`, `Coupons`, `Offers`, `Loyalty` (`screens/app/OfferScreens.tsx`). Each renders `RewardsScreen` with `only=<section>`: back arrow + section title/subtitle, no tab strip, loyalty summary card only on Loyalty. Data loading, Activate, coupon validation and Redeem stay in one component; the VAS tab is unchanged (all sections with tabs).
- Pay tab: new **Rewards & Offers** group — Cashback (`coinsFill`, green), Discounts (`tagFill`, red), Coupons (`couponFill`, orange), Offers (`giftFill`, purple), Loyalty (`starFill`, amber). The same glyphs/colours are used inside the screens (tab strip, empty states, coupon box, offer badges).
- Home's cashback / discount / coupons / offers / loyalty shortcuts (incl. the Bronze Member pill and the Loyalty quick action) now open these screens instead of the VAS tab.
- Verified on the Pixel 9 Pro Fold AVD: all five open and Back returns to Pay. Cashback/Discounts/Coupons/Offers show empty states because UAT currently returns 0 offers.

### VAS / offer screens matched to the live portal (2026-09-16)

Source: live `https://baas.appopay.com/customer_portal.js` (re-downloaded; it changed since 10 Sep), page `/my-offers` (components `RI` tabs, `vI` Offers, `MI` lists, `OI` card, `NI` coupon, `II` loyalty). `RewardsScreen.tsx` was rewritten to follow it:

| | Portal | App before | App now |
|---|---|---|---|
| Tabs | Offers · Cashback · Discount · Coupon · Loyalty, default Offers, title "Value Added Service" | Cashback first, counts preloaded | portal order/default/title |
| Loading | each tab loads on its own; `success !== true` → "Could not load offers." + Retry | all at once, errors swallowed → silent empty | per-section load, error card + Retry |
| Cashback | `/marketing/cashback-offers`, filtered to the user's country, "Recent cashback transactions" | no country filter, no transactions | ✓ |
| Discount | `/marketing/offers` minus cashback + coupon | `/marketing/discounts` (different data) | ✓ |
| Coupon check | `POST /promotions/coupons/validate { code }` → "CODE is valid · 20% off · description" | sent `{ coupon_code, amount }` → **400 "Coupon code required" (broken)** | ✓ verified in app with MARHABA20 |
| Coupon card | code chip (first word of name), Used x / max, Expires; **Redeem** = validate code → activate; toast "Coupon X redeemed — show the QR at checkout." | Activate only | ✓ |
| Offer card | badge "20% cashback/off", type chip, merchant, city + country, Min / Max discount / redemptions / uses chips, **QR per offer** (qr_code ‖ code ‖ id) | no QR | ✓ QR shown |
| Offers tab | stats (active, types in use, redemptions, volume), search, type chips with counts, rows with type/config/volume/redeemed/valid until/status, QR, Activate | simple list | ✓ (see gaps below) |
| Loyalty | fresh `/loyalty/user/{id}` + programme + `/qr-codes`; "Earn N per $1 · Worth $X · 100 points = $1"; tier chip in metal colours; N× earning; **Redeem only ≥ 100 points** (`{ points: "<string>" }`); progress from tier `from`; QR; Tiers "N+ points / N× points"; History (10) | redeem at > 0, other progress formula, no metal colours | ✓ |

Still different (need a decision): portal **Download / Print** buttons on every QR (needs native libs — none installed), and the portal's Offers-tab **New offer / Pause / Delete** (merchant-style management that writes shared data). UAT currently returns 0 offers on all three lists, so both portal and app show empty lists; the coupon validator still knows MARHABA20.

### QR Download / Print + Offers management (2026-09-16)

- **Download** (`utils/qrExport.ts`): the QR is rendered at 600×600 with an 8 % white quiet zone (as the portal's canvas export) → PNG in **Downloads/AppO/<slug>-qr.png** via `react-native-blob-util` MediaStore (Android 10+); Android 8/9 writes to the public Downloads folder after asking for `WRITE_EXTERNAL_STORAGE` (manifest entry capped at `maxSdkVersion=28`).
- **Print**: the portal's print page (title, subtitle, 300 px QR) goes through Android's print framework. `react-native-print` was not usable (its peer dependency on `react-native-windows` breaks install on RN 0.87), so the app has its own tiny native module `QrPrint` (`android/app/src/main/java/com/appopay/QrPrintModule.kt`, registered by `AppoNativePackage` in `MainApplication`) — off-screen WebView → `PrintManager.print` (printer or "Save as PDF").
- Where: every offer card (small QR + icon buttons; tap the QR for the big QR sheet), the Offers-tab **QR** sheet (portal `_I`), and the Loyalty QR card.
- **Offers tab management** (portal `vI`/`gI`), mobile layout: **New offer** bottom sheet (type picker with the portal's blurbs, name*, merchant = your name, budget with "Over $500 needs super admin sign-off", runs for days = 30, configuration with the type's field hints, notes) → `POST /marketing/offers`; per offer **Pause** (`PUT /marketing/offers/{id} { status: "paused" }`) / **Activate** and **Delete** (confirm dialog → `DELETE /marketing/offers/{id}`); toasts use the portal's wording; a 404 "Request failed" reads "Creating offers isn't available on the server yet." like the portal. Plus "The seven offer types" explainer card.
- Native rebuild required (new module + blob-util). Verified on the AVD: app starts, no native errors, Offers tab + explainer render. Create / Pause / Delete were **not** submitted against UAT (shared data).

### Home: no item shown twice (2026-09-16)

- Wallet row was Send · Scan & Pay · Pay Bills · Transfer · More — Scan & Pay repeats the centre tab, "Transfer" repeated the Quick Action (and actually opened Cash Out), and Pay Bills used the same glyph as the Bill Pay quick action. Now **Send · My QR (PayCode) · Invoices · Cash Out · More** (`myQrFill`, `receiptFill`, `cashFill`).
- Services grid had Marketplace and Lifestyle, both bottom tabs. They are replaced by two real categories with their own catalogues in `data/services.ts`: **Pharmacy** (Farmacias Arrocha, Metro Plus, Inkafarma, Mifarma) and **Fuel** (Terpel, Puma Energy, Delta, Primax, Repsol — "Pay at the pump"), glyphs `pharmacyFill` / `fuelFill`.
- Still on purpose: the Bronze Member pill and the Loyalty quick action both open Loyalty (the pill is a status chip, not an icon tile); Send (wallet) and Transfer (Quick Actions, chosen by the client) open the same SendMoney screen.

### Bottom tabs, third pass (2026-09-16)

- **Home · Profile · Scan & Pay · VAS · Lifestyle.** Marketplace left the bar for Profile (route `Account` = My Account, outline `user` / active `userFill`; its back button removed again). Marketplace is a pushed stack screen once more (back button restored), opened from Home's search bar, "Featured in Marketplace → See All", the AppO Marketplace promo and a category's back arrow. Home avatar and Pay → Wallets open the Profile tab.
- Correction the same day: the **Profile** tab opens the Profile screen (photo, KYC, personal information, then "My Account" → My Accounts / Transactions, and Security → 2FA, Terms, Support, Logout) — not the bank-accounts screen. My Account is a pushed `Account` route again (back button), opened from Profile → My Accounts and Pay → Wallets; the Home avatar opens the Profile tab.

### AppO Card strip mark (2026-09-17)

- The AppO Card strip no longer shows the UnionPay logo, and its left mark is only the round AppO Pay robot emblem (cut from `appo_ai_pay.png` → `src/assets/images/appo_pay_emblem.png`, `images.appoEmblem`) on a 40 dp white disc — the strip keeps the Visa logo (opens the Visa card) and the chevron / body (open the newest card). The Bank Account banner button reads "Account".
- The emblem source is only ~120 px (from the 393 px lockup); a larger original would render sharper on high-density screens.
- **Reverted (2026-09-17):** the client asked to restore the AppO Card strip exactly as it was — AppO Financial logo on the left, **UnionPay | VISA** on the right (each opens that network's card). The robot-emblem variants and `appo_pay_emblem.png` were removed. The "Account" button label on the Bank Account banner stays.
- Final (2026-09-17): the strip keeps the AppO Financial logo on the left and **UnionPay | VISA** on the right, and the AppO Pay robot emblem (`appo_pay_emblem.png`, cut from `appo_ai_pay.png`, 26 dp on a white disc) sits beside them: **[AppO Pay] | [UnionPay] | [VISA] ›**. The emblem opens the newest AppO card; UnionPay / Visa open their own card. Verified on the SM-A042F.
- **AppO card screen (2026-09-17):** tapping the robot on the strip opens `CardDetail { kind: 'appo', id: <newest card> }` — the same UnionPay card, data and actions (Freeze, Settings, Transactions, card facts), titled "AppO Card". `BankCard` network `"appo"` keeps the UnionPay palette but shows the AppO Pay robot (44 dp white disc) where the UnionPay mark goes and drops the UnionPay colour stripe; the details row reads "Network: AppO Pay". Verified on the SM-A042F.

### VAS tab = six artwork boxes (2026-09-17)

- The client's artwork (`Downloads/appocoupon|appoOffer|appowhatapp|appodiscount|appoloyality|appocashback.jpeg`) is bundled as `src/assets/images/vas/*.jpg` (1000 px wide; the WhatsApp card cropped out of its white margin) and exported by `src/assets/vas.ts`.
- The VAS tab is now just the title and a 2-column grid of six boxes — **Coupons · Offers · WhatsApp Offers · Discounts · Loyalty · Cashback** — each box showing its artwork (contain, white card) with a label and tagline, opening `Coupons`, `Offers`, `WhatsAppBanking`, `Discounts`, `Loyalty`, `Cashback`. The old loyalty hero and tab strip were removed from the tab.
- Each service screen shows its artwork as a full-width banner under the header, above the portal content; WhatsApp Banking shows the WhatsApp Offer artwork at the top.
- WhatsApp box (same day): opens AppO's WhatsApp service directly — `utils/whatsapp.ts` → `https://wa.me/50763859175?text=Hi` (the bot's menu command), not the WhatsApp Banking screen; that screen's artwork banner was removed again. The number is the one the app already used for Contact Support (now the shared `APPO_WHATSAPP` constant) — to be confirmed as AppO's WhatsApp service line.

## Marketplace — stores, products, shopping (2026-09-17)

Built on the **marketplace service that `D:\appopay-marketplace` (merchant portal) uses**: `https://baas.appopay.com/api/v1/marketplace` (no auth; the merchant portal passes `merchant_id`). Everything shown is live data; the flow is **Marketplace (stores) → Store (its products) → Product → Cart → Payment → Order placed → Track Order**. The client's design images (wallet-header marketplace, store page, product, cart, payment, congratulations, track order) were the reference for the **structure and flow only** — the client's correction the same day: "app ka apna design follow karna tha". The screens use the app's own design language (the Cash In / category screens' tokens: `#F6F7FB` background, white `radii.xl` cards with `shadow.card`, `colors.primary` chips and buttons, `SectionHeader`, `PrimaryButton`, 40 dp round header buttons, the category screen's photo hero), not a replica of the images. A first replica pass (blue `#1E4DF5` sheets, dark stepper, confetti, map header) was replaced.

- **Files.** `services/marketplace.ts` (API client, money helpers, photo fallbacks, store profiles, tracking steps), `store/cartSlice.ts` (`cart`: one store per order, lines, address), `services/myOrders.ts` (AsyncStorage `appo_mp_orders`, the customer's own order ids — the service lists orders per merchant only), `components/market.tsx` (`RoundButton`, `CartButton` with count, `PayWith` logos, `QtyStepper`), screens `MarketplaceScreen`, `StoreScreen`, `ProductScreen`, `CartScreen`, `CheckoutScreen`, `OrderPlacedScreen`, `TrackOrderScreen`; routes `Store {merchantId}`, `Product {productId, merchantId}`, `Cart`, `Checkout`, `OrderPlaced`, `TrackOrder {orderId}`.
- **Marketplace screen** (Home unchanged): search over the loaded products, "{Cashback|Discount|Offers|Coupons|Loyalty} Near You" banner carousel (client artwork under `assets/images/market/offers/`), "Top …" segmented tabs with "See all" → the VAS screens, root-category chips, then the **store cards** (thumb, name, distance, the store's live marketing offer or its top featured product, rating · eta · items, "Pay with" logos, **Pay Now** → Store) and a **My Orders** row (→ Track Order). Data: `GET /marketplace/categories` (25, parent tree), `GET /marketplace/products` (68, all `merchant_id` 1), `portal.marketing.*` lists.
- **Store** = one merchant: cover, rating · delivery fee (`GET /marketplace/delivery/services` → AppO Delivery, base fee 2.00) · eta, sub-category chips, 2-column product cards with "+" (add 1), "View cart" bar. **Product**: `GET /marketplace/products/:id`, unit / stock / section tiles, tags, price × quantity (clamped to stock), ADD TO CART. Adding from a second store asks to start a new cart (the service takes one `merchant_id` per order).
- **Cart**: lines with − qty + and remove, DELIVERY ADDRESS (EDIT / SAVE, kept in the cart slice), TOTAL with Breakdown = subtotal + **ITBMS 7 %** + delivery fee (the service's own maths), PLACE ORDER → **Payment**: Cash / Visa / UnionPay / AppO tiles; the picker lists the portal's Visa cards, UnionPay cards or accounts (ADD NEW CARD → `GetCard`, OPEN ACCOUNT → `OpenAccount`); PAY & CONFIRM → `POST /marketplace/orders` `{merchant_id, customer_name, customer_phone, customer_email, customer_address, items[{product_id, description, quantity, unit_price}], delivery_service: 1, delivery_method: 'delivery', payment_method, notes}` then, for card / wallet, `POST /marketplace/orders/:id/payment-link`. The order is remembered locally, the cart cleared, and the shopping screens are dropped from the stack so Back from the confirmation returns to the Marketplace.
- **Congratulations** says what really happened (cash: pay the driver; card / wallet: payment pending until confirmed, with COMPLETE PAYMENT opening the link) → **Track Order**: `GET /marketplace/orders/:id` re-read every 20 s (pull to refresh too), map-style header, store + items, ETA / status pill, the four steps (received [new, confirmed] → preparing [preparing, ready] → picked up [out_for_delivery] → delivered), payment card (PAY when a link exists), driver row with call when the service assigns one, cancelled state.
- **Store profiles.** The service has no merchants / stores endpoint (`/api/v1/marketing/merchants` is empty) and products carry no `image_url`, so `STORE_PROFILES` in `services/marketplace.ts` holds merchant 1 = **Marhaba** (name, blurb, cover cropped from the client's design, thumb, rating, eta, distance) and `productImage()` picks a bundled photo by keyword (`assets/images/market/*.jpg`, 20 Unsplash 480 px squares) when a product has no image. Any other merchant that appears gets "Store n", its first product's photo and defaults. When the backend adds a merchants endpoint and product images, only those two helpers change.
- **Backend gaps found on UAT (2026-09-17)** — the app works around them and never claims a payment it did not get: the payment-link page (`/pay/PAY-…`) answers "Invoice not found or expired"; `/api/v1/mobile/qr/pay` fails with 500 ("column currency of relation transactions does not exist"); `/mobile/marketplace/categories` 500; `/appo-qr/*` 404; there is no customer-side payment capture, so every card / wallet order stays `payment_status: pending` on the service. **Test orders created on UAT:** `MKT-MU4X2U71U0J6` (id 2, curl) and `MKT-MU4ZIU2Z4IDH` (from the app, cash, 2× Camarones al Ajillo = 31.96), plus one pending mobile-buy transaction from the gateway probe.
- Verified on the SM-A042F: Marketplace → Marhaba → product → cart (qty, breakdown, address) → Payment (Cash / Visa "no card yet" / AppO accounts) → Congratulations → Track Order.

## AppO Social — Instagram-style mini app (2026-09-18)

Asked for as: a box under the AppO Card section on Home, the AppO icon, named "AppO Social", opening a mini app whose layout and feature names are Instagram's but whose theme is the app's own.

- **Home tile.** The services grid gets an 11th tile, **AppO Social** (the AppO Pay robot emblem on the grid's light-blue tint), opening the `Social` route; `go('social')` does the same.
- **Mini app shell** — `screens/social/SocialScreen.tsx`: its own bottom bar in the app's tab-bar style — **Home · Search · ＋ (New post) · Reels · Profile** (profile = my avatar) — switching four in-place tabs: `FeedTab` (header "AppO Social" with back-to-AppO, activity ♡ with unread dot, inbox with count; stories row with "Your story" first; the feed of post cards; a full-screen story viewer with progress bars, auto-advance and tap left/right), `ExploreTab` (search accounts and posts, else the most-liked grid), `ReelsTab` (dark full-screen vertical pager, right-hand rail like · comment · share · save · more, account + Follow + caption + "Original audio"), `ProfileTab` (handle header, new post, menu; the shared profile view: avatar + posts/followers/following, name, bio, Edit profile / Share profile, tabs grid · reels · saved).
- **Pushed screens** — `screens/social/SocialScreens.tsx`: `SocialPost` (one post), `SocialComments` (caption + comments, add a comment), `SocialUser` (another account: Follow/Following + Message), `SocialActivity` (likes, comments, follows, mentions; unread rows tinted, marked read on open), `SocialInbox` (chats, search, new message), `SocialChat` (bubbles, send), `SocialCreate` (photo from the phone's gallery via react-native-image-picker or the bundled "AppO photos", caption, "Share as Reel" switch → Share).
- **Shared pieces** — `screens/social/ui.tsx`: `Avatar` (story ring: brand blue unseen / grey seen), `Verified`, `Handle`, `PostCard` (header · square photo · ♡ 💬 ✈ … 🔖 · likes · caption · "View all n comments" · time), `PostGrid` (3 columns, reels marked), `ProfileView`. Icons added: `comment`, `paperPlane`, `bookmark(Fill)`, `reels(Fill)`, `dots`, `gallery`, `searchBold`, `plusSquare`.
- **Data.** There is no social service on BaaS, so `data/social.ts` ships preview content (AppO Financial, Marhaba, AppO Marketplace and four member accounts; 14 posts, 5 reels, 6 stories, activity, 4 chats — photos from the bundled marketplace / home artwork, referenced by key so persisted state never holds bundle ids) and `store/socialSlice.ts` (`social`) holds it plus everything the customer does — likes, saves, comments, follows, own posts (device photos as `uri:`), seen stories, read activity, sent messages — persisted to AsyncStorage `appo_social_v1` (debounced subscriber in `store/index.ts`). "me" is the signed-in customer (name + a handle from the e-mail). Liked/saved/posted content therefore stays on this device; nobody else sees it until a backend exists — the Profile menu says so.
- **Theme.** Instagram's structure, AppO's colours: white surfaces, `colors.primary` for active tabs, story rings, Follow, send, saved; `colors.error` only for the liked heart; `#F6F7FB`-style grey inputs (`surfaceCircle`), the app's 36–40 dp round back buttons, text tokens from `theme/colors.ts`.

### AppO Social — theme + speed pass (2026-09-18)

Client: "fast and smooth karo … design ko humari super app k design k hisab sy, colors, theme, background bhi."

- **Theme.** Every AppO Social screen now uses the super app's own language instead of Instagram's white edge-to-edge look: `#F6F7FB` background (`SOCIAL_BG`), white cards at `radii.xxl` with `shadow.card` and a 16 dp gutter (stories card, post card, profile card, comment / activity / chat rows, search field), rounded photos (`radii.lg`), the app's 40 dp round back buttons and 60 dp header bar, `colors.primary` for active tabs, story rings, Follow / Post / Send, saved and the ＋ button, `colors.error` only for a liked heart. Reels (a media screen) stays dark but in the Home card strip's navy `#0A1E5A`, not black.
- **Speed.** The mini app was re-rendering the whole feed on every tap: each row is now `React.memo` and subscribes to the narrowest slice (`s.social.users.find(...)`, `s.social.posts`) instead of the whole `social` state, so a like repaints one card. Lists are virtualised — feed `initialNumToRender 2 / maxToRenderPerBatch 2 / windowSize 5`, explore is one 3-column `FlatList` (was a ScrollView building every thumbnail), reels `windowSize 3`, all with `removeClippedSubviews`. Images decode at display size on Android (`resizeMethod="resize"`, `fadeDuration 0`). Tabs mount on first open and then stay alive behind `display: 'none'`, so the first paint is cheap and later switches are instant with scroll position kept. The bottom bar's height comes from its items + the gesture inset, so it is no longer clipped by the system bar.

### Service categories: real photos per merchant (2026-09-18)

Client: the Pharmacy / Travel / Food Delivery / Taxi & Ride / Top Up / Groceries / Fuel / Movies & Events / Insurance / Loans screens showed irrelevant artwork.

- Those screens used `POOL = [...tabBanners, ...homeBanners]` cycled by index, so a pharmacy row could show a random promo banner. Every one of the **45 catalogue entries** in `data/services.ts` now points at a photo of what it actually sells, via `assets/services.ts` (`serviceArt`).
- **39 new photos** are bundled in `src/assets/images/services/` (640×480, JPEG q80, ~1.9 MB total) — pharmacy aisle / beauty shelves / counter / pills, plane · wing over clouds · airport, hotel room · reception · beach, roast chicken, sushi, dashboard ride · yellow cab · airport shuttle, SIM cards · phone in hand · telecom tower · mobile data, supermarket aisle · trolley · fresh produce, petrol station (day / night) · cars at the pumps · pump · highway, cinema screen · popcorn · concert · stadium, passport & suitcase · doctor with patient · cracked phone · damaged car, cash · finance desk · shop front. They were fetched once from Openverse (public-domain / CC search) and each one was eyeballed on a contact sheet before it was kept.
- Food and grocery rows reuse the marketplace photos the app already ships (`images/market/*`), Taxi's first card and the beach resort reuse `promoArt.ride` / `exploreWorld`, so nothing is downloaded twice.
- Verified on the SM-A042F: Pharmacy, Movies & Events, Insurance and Taxi & Ride all show their own subject in the hero and in every row.

## AppO Social rebuilt as merchant discovery (2026-09-20)

The client replaced the Instagram-style mini app with their own **AppO Social** design ("Connect · Discover · Save · Pay"): a merchant-discovery experience, which is also what the blueprint calls AppO Discover. The feed, stories, reels, comments, activity, inbox and New-post screens were removed (`data/social.ts`, `store/socialSlice.ts`, `FeedTab`, `ExploreTab`, `ReelsTab`, `SocialScreens.tsx` deleted, with their routes).

- **Shell** (`screens/social/SocialScreen.tsx`) — bottom bar **Discover · Your Merchants · Scan & Pay (raised blue QR) · Collection · Profile**; tabs mount once and stay alive behind `display: none`.
- **Discover** (`DiscoverTab.tsx`) — brand header (AppO robot, "AppO Social", tagline, **country pill** 🇨🇷 / 🇵🇦 / 🇵🇪 with a picker, bell, profile) → search + separate QR button → hero "Good things. **Closer to you.**" with the four highlights (Exclusive Offers · Cashback & Rewards · Local Merchants · Pay with AppO) and **Explore Now** → **For You / Following / Saved / Nearby** → **Explore by Category** (8 tiles, tap filters) → the three promotion cards (Special Offers · Cashback & Rewards · Travel More For Less) → **Featured Near You** merchant cards (photo, ❤️ save, "20% OFF" ribbon, name + verified tick, "Café · San José", badge pill).
- **Merchant page** (`MerchantScreen.tsx`) — cover, save / share, name + tick, rating · distance, badge, about, **Follow** + **Scan & Pay**, "Shop in AppO Marketplace" when the merchant sells there, its offers, and a line saying rewards are credited after a completed AppO payment.
- **Your Merchants** — who the customer follows, plus suggestions with Follow buttons. **Collection** — hearted merchants plus the live offer / coupon lists. **Profile** — the signed-in customer, country, Following / Saved / Points, and shortcuts into Rewards, Marketplace orders and the AppO account.
- **Data** — `data/discover.ts` carries the countries, the eight categories, the promotions and a preview merchant catalogue per country (Costa Rica, Panama, Peru) built from bundled photos; the **live marketplace stores are merged on top** (Marhaba shows first with "Order now" and opens the real store). `store/discoverSlice.ts` keeps country, follows and saves on the device (`appo_discover_v1`).
- Home's "From your feed" became **"Merchants you follow"** (or an invite card into AppO Social when the customer follows nobody).
- Verified on the Pixel_9_Pro_Fold emulator with the test customer: Discover, category filter, merchant page, Follow / Save, Your Merchants, Collection, Profile.
