# 05 — Home flow (Figma "Home - Light" + reference Kotlin app)

* **Visuals:** Figma "AppO" file, frame *35. Home* and its banner variants (Union / Visa / AppO /
  Huawei / Discounts / Offers / Cashbacks / Supermarket), *35. Home-Setup Transaction Pin* and
  *35. Home - Setup done*; screenshots supplied 2026-09-09.
* **Logic / layout:** reference `activity_home_landing1.xml` + `HomeLandingActivity1.kt`,
  `HomeActionAdapter` / `item_home_action.xml`, `PromotionAdapter` / `item_promotion.xml`,
  `MiniStatementAdapter`, `dialog_setup_transaction_pin.xml`.


> **Correction (2026-09-10).** The client's rule is: **layout/visuals = our "Customer Super App"
> reference image; only the FLOW (which screens exist and how they chain) comes from Figma / the
> Kotlin app.** The first Home build wrongly copied the Figma frame-35 layout. `HomeScreen` is now
> the image's design again — "Home" + search, balance card (Total / Available / Hold), four round
> actions (Add Money · Accounts · Scan & Pay · More), the AppO VISA card, the "Quick Actions" grid
> (Recharge · Pay Bills · QR Pay · Transfer), a Rewards entry and Recent Activity — with the Figma
> flows wired behind it (Add Money, Scan QR, Transfer, PayCode, History, and the Setup Transaction
> PIN dialog from **Activate** on an inactive card). The frame-35 promotions content
> (promotions.appopay.com banners / offers) lives on the **Rewards** tab under "Your Offers", which
> is where the reference image puts it. The rest of this document describes the promotions
> contract and the PIN flow, which are unchanged.

## Round 1 (built)

| Figma | RN | Source of data |
|---|---|---|
| 35. Home — header | `HomeScreen` header | session profile (`cust_name`) |
| 35. Home — wallet rows | `HomeScreen` wallets | `profile.card_list` (`mobile_app_cust_enq`) |
| 35. Home — 5 actions | Pay · Send · Add Fund · My Cards · More | reference `actions` list |
| 35. Home — Offers Near You | banner carousel (auto-advance 4 s) | `GET api/banners`, falls back to banner1–4 + banner_appopay |
| 35. Home-Discounts / Offers / Cashbacks… | "<Tab> Near You" + tab banner | tab banner from the API, else banner5–8 |
| 35. Home — Top Cashback Offers | title + See all + 5 category tabs + offer cards | `GET api/cashback\|discount\|offers\|coupons\|loyalty` |
| 35. Home (Services variant) | "Services" heading + 5 round category tiles at the top of the sheet | selects the promotion category below |
| 35. Home — Pre-Auth row | static row (`PENDING` chip) | — |
| 35. Home — Recent Activity | list / "No transactions found" empty state | `mapp_card_ministmt` |
| 35. Home-Setup Transaction Pin | `TransactionPinDialog` | `decrypt_cms_card_num` → `mapp_setpin` |
| 35. Home - Setup done | `SuccessDialog` | — |

The bottom tab bar was **left as-is** (Home · Account · Pay · Market · Lifestyle) at the client's
request; the Figma bar (Home · Add Card · scan FAB · Merchant · Profile) was not adopted.

### Promotions service (new)

`https://promotions.appopay.com/` — plain REST, no envelope, no auth (reference
`PromotionAPIInterface` / `PromotionRepository`):

| call | params | response |
|---|---|---|
| `GET api/banners` | `page=1, limit=20` | `{ banners: [{ id, imageUrl, title, sortOrder, merchant }] }` |
| `GET api/cashback` (also `discount`, `offers`, `coupons`, `loyalty`) | `radius=10, page=1, limit=20` | `{ offers: [{ id, title, description, type, value, valueType, image, minSpend, terms, merchant{ name, logoUrl }, distance, location }] }` |

Results are cached per tab for the session, like `PromotionRepository.cache`.

### Transaction PIN (reference `showSetupTransactionPinDialog`)

Shown from the **Activate** button, which appears on a card whose `card_status_desc == "Inactive"`
(the row itself dims to 45 % and stops being tappable). 4 + 4 underlined boxes (`#006BFF`), one eye
toggles both, validation messages `Please enter transaction pin` / `Please confirm transaction pin`
/ `Transaction pin mismatch`, then `decrypt_cms_card_num` (gets the clear PAN) → `mapp_setpin`
(`iso_req_data.fld52` = ISO-0 PIN block under the DEK) → "Transaction Pin has been setup".

### Assets copied from the reference app

`banner1–4`, `banner_appopay`, `banner5–8`, `ic_cashback/discount/offer/coupon/loyalty`,
`bottom_logo_union`, `visa`, `frame_balance`, `right_arrow` → `src/assets/images/home/`.
The vector drawables `payment_arrow_down`, `call_made_send`, `add_money1`, `credit_card`,
`more_item`, `notifications1`, `headset_mic`, `my_profile`, `ic_empty_data` were ported path-for-path
into `src/components/AppIcon.tsx`.

## Not in round 1

* Round 2 screens: *36. Home-Pay* (AppO Code / AppO NFC), *36. Home - Features* grid, *My Card* +
  *49/50. Transfer Money* 4-digit PIN, *Gift Cards*, *AppO Financial* mini-apps.
* Send / Add Fund / More / notifications / support / See all currently show a "Coming soon" alert.
