# 09 — QR & Barcode flow (Figma "QR & Barcode - Light" + reference Kotlin app)

* **Visuals:** *66. Scan QR*, *67. Barcode* (Pay Vendor), *40. Pay to Merchant* (plain, tip sheet,
  wallet picker), *50* (processing), *51* (failed), *52* (Payment Successfull receipt + barcode).
* **Logic:** reference `PayActivity` + `AppoCodeFragment` / `AppoNfcFragment`,
  `ui/fragment/purchase/ScanFragment` (`analyze_qrc_data`), `PurchaseActivity` ("Pay to Merchant"),
  `SemAPIInterface.payingToMerchantByScanning` → **`mapp_card_purchase`**
  (`mapp_merchant_qr_purchase` is marked "No Need" in the reference interface).

## Screens

| Figma | RN screen | Notes |
|---|---|---|
| 66 | `ScanQrScreen` | Dark camera, scan window with corner brackets + green line, bottom bar **Enter NFC · Scan QR · Open Gallery**. Scanning uses VisionCamera's built-in MLKit code scanner (`VisionCamera_enableCodeScanner=true`), code types qr / ean-13 / code-128 / code-39 / pdf-417. |
| 67 | `PayCodeScreen` | "Pay Vendor" card: QR + Code128 barcode, the NFC panel ("Tap to Pay") and the paying card; **AppO Code / AppO NFC** switch. Code from `umps_cpqrc_generation`. |
| 40 | `PayMerchantScreen` | Merchant card (name · city · MID · TID), "Enter Amount USD:", wallet picker sheet, and the tip sheet (10/15/20 % · "Enter Coupons/Cashback" · "Final Amount"). |
| 50 / 51 | `PayPinScreen` | 4-digit Transaction Pin → processing → "Your Transaction Was Failed". |
| 52 | `PayReceiptScreen` | Green tick, "Payment Successfull", `USD: $x`, the 14-row detail list (Transaction No/Time/Date, Currency, Sender, Merchant Id, Terminal Id, Transaction Type "Merchant Presented QR", Card No, Voucher No, Trade Reference No, Tracing No, Billing Amount, Amount), the card-number barcode, "Back to home" / "Pay again". |

Entry points: **Pay tab → Scan & Pay** (`ScanQr`) and **My QR** (`PayCode`); the Pay tab's
Transfer / Add Money / Add Cards tiles now open their flows too.

## Reading the QR

`analyze_qrc_data { qrc_data, mobile_num }` (reference `ScanFragment.makeRequest`) returns
`resp_info.resp_data.qr_code_info { channel_name, qrc_mode, qrc_type }` plus a `fields` object.
Because that object's keys are not pinned down, the merchant strings shown on frame 40 are parsed
from the **EMV MPM payload itself** (`utils/emvQr.ts`: tag 59 name, 60 city, 54 amount,
26–51 merchant id, 62-07 terminal) and anything the API does return overrides them.

## Paying

`decrypt_cms_card_num` → **`mapp_card_purchase`** with `fld3` = `000000`, `fld4` = amount (tip
included), `fld43` = merchant name, `fld52` = PIN block of the 4-digit transaction PIN.

## Open Gallery

`react-native-image-picker` opens the gallery and `@react-native-ml-kit/barcode-scanning` reads the
QR/barcode out of the chosen picture **on the device** (the MLKit barcode model is already in the
APK for the live scanner, so this costs almost nothing extra). The decoded payload goes through the
same `analyze_qrc_data` + EMV path as a live scan.

## NFC / Tap to Pay — what is and is not there

*Built:* `AppoApduService` (a `HostApduService`) is registered with the PPSE + UnionPay AIDs from
the reference `apduservice.xml`, and the `NfcPay` native module reports the real NFC state
(chip present / switched on / HCE support) so the panel can say "Turn on NFC" and open the settings
screen.

*Not built — and not buildable from the design:* completing a contactless payment. The reference
app does it through **UnionPay's licensed HCE SDK** (`com.upi.hcesdk`, shipped as
`app/libs/SDKenhancement2.08-release.aar`) driven by a card token provisioned with
`umps_token_request` / `umps_replenish_token_luk` / `umps_token_state_update`. Without that SDK,
the tokenization flow and UnionPay's certification for this package, a terminal tap cannot be
answered — so the service deliberately registers under category **"other"** (never `"payment"`) and
replies `6985`, which guarantees it can never take over the phone's real tap-to-pay app.

## APK size

| | before | after |
|---|---|---|
| APK (arm64-v8a) | 82 MB | **51 MB** |
| APK (armeabi-v7a) | — | 40 MB |

* **Per-ABI splits** (`splits { abi }` in `android/app/build.gradle`): each APK carries only its own
  native libraries — the MLKit / VisionCamera / Hermes `.so` files were being shipped twice.
* **WebP**: the reference banners plus the robot and logo art (5.6 MB of PNG → 0.6 MB); packaged
  resources went from 7.3 MB to 1 MB.
* Still available: turning on R8 (`enableProguardInReleaseBuilds`) should take roughly 10 MB more
  off the 21 MB of dex — left off because it can only be signed off after testing the build on a
  device.

## New dependencies

`react-native-barcode-svg` (JS-only) for the Code128 barcodes on frames 67 and 52;
`react-native-image-picker` + `@react-native-ml-kit/barcode-scanning` for Open Gallery.
