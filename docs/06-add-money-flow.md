# 06 — Add Money flow (Figma frames 37–43 + reference Kotlin app)

* **Visuals:** Figma "AppO" file, *37. Add Money* (amount + source, plus the Visa Direct /
  crypto / country variants), *38* (amount validation), *39* (source dropdown open),
  *40* (card verification), *41* (processing), *42* (failed), *43* (receipt + share).
* **Logic / layout:** reference `AddMoneyActivity` → `AddMoneyFragment` →
  `AddMoneyCountryFragment` → `AddMoneyCardFragment`, `AddMoneyViewModel`,
  `fragment_add_money*.xml`, `layout_dropdown_popup.xml` / `item_dropdown.xml`.

## Screens

| Figma | RN screen | Notes |
|---|---|---|
| 37 / 38 | `AddMoneyScreen` | ATM-style amount (digits are cents → `$1000.00`), "From <source>" pill, Continue. `Amount must be greater than or equal to 1` is the reference string. |
| 37 (with logo + country) | `AddMoneyCountryScreen` | big source logo, amount, source dropdown, country dropdown, "Add Money". |
| 39 | `DropdownPopup` | 240-wide rounded card, 60-high rows with a 40dp logo (reference `item_dropdown.xml`); selected row highlighted. |
| 40 | `AddMoneyCardScreen` | Card Number (16, grouped by 4), Expiration date `MM / YY`, 3-digit CVV, helper lines; **Pay** enabled only when all three are valid (reference `validateForm`). |
| 41 | `ProcessingDialog` | "Your transaction is being processed. Please wait..." |
| 42 | failed dialog | red ✕, "Your Transaction Was Failed", "Please check your details and try again." |
| 43 | `AddMoneyReceiptScreen` | source logo, green tick, "Payment Successful", amount, Transaction ID / Payment Method / Payment Date / Amount, "Back to Home" + "Add money again"; the share icon opens the system share sheet. |

Sources and countries come straight from `AddMoneyViewModel`:
`Add more Bank`, **`Visa Direct` (default)**, `UnionPay`, `Pix`; Brazil, Peru, Colombia, Panama,
Dominican Republic (our own flag PNGs are reused).

## No top-up API yet

The reference `AddMoneyCardFragment.btnPay` ends at `// TODO: API call / next step` and the SEM
gateway exposes no card top-up `request_type`, so **the outcome is decided on the device**: the PAN
is checked with Luhn — valid → receipt (43), invalid → failed dialog (42). When the real endpoint
lands, replace that block in `AddMoneyCardScreen.onPay`.

## Scan Card

`ScanCardScreen` — dark full-screen preview with the ID-1 (1.586:1) card cut-out, the
"Please put your card in the frame" lead and the blur hint, a shutter and an "Enter card manually"
escape. Reached from the small camera button beside **Card Number** on frame 40.

* Preview + capture: **react-native-vision-camera 4.7.3**
  (`VisionCamera_disableFrameProcessors=true` in `android/gradle.properties` — only the preview
  and `takePhoto()` are used, so the worklets/skia peers are not needed). This is why
  `minSdkVersion` moved **24 → 26**.
* Reading the card: **@react-native-ml-kit/text-recognition** runs Google ML Kit on the captured
  photo *on the device*; `parseCardText()` pulls a 13–19 digit PAN and an `MM/YY` expiry out of the
  recognised text and hands them back through `data/scanBus.ts`, which the card form picks up on
  focus. The gateway's `OCR_BASE_URL` (`ocr/idcard_base64`) is for **ID documents**, not payment
  cards, and is unused by the reference app, so nothing is uploaded.

## Share the Receipt (frame 43b)

`ShareReceiptSheet` — "Share the Receipt" popup with a close ✕ and two rows: **Share Receipt**
(OS share sheet) and **Email Receipt** (`mailto:` draft). The two labels in the Figma frame are not
legible at the supplied resolution; these two need no extra native module. Replace them once the
frame can be read at full size.

## USDX (crypto source)

Added as a fifth funding source. `AddMoneyViewModel.sourceList` has no crypto entry and there is no
drawable to copy, so the mark is **drawn** (teal hexagon, `components/SourceLogo.tsx` → `CoinMark`)
and used everywhere a source logo appears (pill, dropdown row, big logo, receipt).
