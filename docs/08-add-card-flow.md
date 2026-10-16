# 08 — Add Card flow (Figma "Add Cards" + reference Kotlin app)

* **Visuals:** Figma — *56. Add Cards* (the five categories), *40* (Enter card verification code),
  *41* (processing), *42* (Your Verification Was Failed / Was Successful) and the "My Card"
  screens: Bank Cards, Gift Cards, Loyalty Cards (card + QR + merchant/number) and Coupon.
* **Logic:** reference `LinkCardActivity1` → `AddCardsFragment1` / `AddCardsAdapter1` /
  `AddCardsStaticViewModel`, `addbank/AddBankCardInfoFragment1`, and the `addgift`, `addloyalty`,
  `addcoupon`, `discounts` fragments.

## Screens

| Figma | RN screen | Notes |
|---|---|---|
| 56 | `AddCardsScreen` | 90-high rows with the reference icons: **Bank Cards · Gift Cards · Discounts · Loyalty · Coupons** and "Added (n)" (reference `added_count` string). |
| — | `CardCategoryScreen` | Header = category, **+** opens the verification form. Bank/Gift show the card art, Loyalty adds the QR + "Merchant Value" + "Card Number", Coupon is the blue screen with the white coupon card + QR. |
| 40 | `CardVerifyScreen` | "Enter card verification code" — Card Number (16), Expiration date `MM / YY`, CVV, Continue enabled only when all three are valid. |
| 41 | processing dialog | "Your transaction is being processed. Please wait..." |
| 42 | result dialog | green ✓ "Your Verification Was Successful" / red ✕ "Your Verification Was Failed". |

Entry point: **My Cards → "＋ Add Cards"** (the Figma reaches it from the "Add Card" tab, which we
did not adopt — the bottom bar stayed as it was at the client's request).

## Backend

`mobile_app_addon_card_validation` (reference `AddBankCardInfoFragment1`) with
`{ inst_id, mobile_num, card_num, expiry_date (MMYY), cvv, card_type, phn_no_cc }`.
`card_type` is `BANK_CARD` / `GIFT_CARD` / `LOYALTY_CARD` / `COUPON_CARD` — the four the reference
sends; **Discounts** reuses the same call with `DISCOUNT_CARD` (the reference never wires it).

There is **no "list my linked cards" request_type**, and the reference keeps them only in a view
model, so a verified card is stored on the device (`data/linkedCards.ts`, AsyncStorage) and that
drives both the category screens and the "Added (n)" counts. Replace that module when the listing
endpoint exists.

In preview mode a card that passes the Luhn check still shows the success frame (and is saved), so
the whole flow can be walked while the gateway rejects the call.

## New dependency

`react-native-qrcode-svg` (JS-only, renders through the already-installed `react-native-svg`) for
the loyalty and coupon QR codes.
