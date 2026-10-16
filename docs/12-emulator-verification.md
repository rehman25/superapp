# 12 — Emulator verification pass (2026-09-10)

Every screen of the release build was driven on the `Pixel_9_Pro_Fold` AVD (x86_64, API 36),
with screenshots taken after each step. The app talks to the real gateway; because the preview
account is not registered there, every server call ends in the labelled **"Preview mode"** alert and
the flow continues — which is exactly what `PREVIEW_MODE` is for.

## How to run it again

```
# one-off: the x86_64 split APK is only produced when x86_64 is in both lists
android/gradle.properties   reactNativeArchitectures=arm64-v8a,armeabi-v7a,x86_64
android/app/build.gradle    splits { abi { include "arm64-v8a", "armeabi-v7a", "x86_64" } }

emulator -avd Pixel_9_Pro_Fold -no-boot-anim
adb install -r android/app/build/outputs/apk/release/app-x86_64-release.apk
```

Two emulator-only gotchas hit on the way (neither is an app bug):

* The stock AVD's 6 GB `/data` was 95 % full (Play Store image) → `INSTALL_FAILED … not enough
  space`. Fixed by `disk.dataPartition.size=8G` in the AVD's `config.ini` + `-wipe-data`.
* Gboard's "Try out your stylus" tutorial opens on the first focused field and swallows typed
  text; cancel it once.

## Verified OK (no change needed)

Onboarding (2 slides) · Auth hub · Login (default / filled / server rejection) · Home · Account ·
Pay · Marketplace · Lifestyle · Add Money (amount, country step, source dropdown incl. USDX, card
form, processing, receipt) · Send Money (suggested list, live lookup, recipient + wallets, amount,
4-digit PIN, processing, receipt, Share the Receipt) · Pay Vendor code (QR + barcode, AppO NFC
panel with real NFC status) · Scan QR (camera permission, live scanner, Open Gallery → system photo
picker) · Add Cards (list, empty category, verify form, failed + successful dialogs, bank card art,
loyalty card + QR + fields) · Profile grid · Edit Profile · Card Status · Transaction Limit ·
Forgot Pin + "Please Set PIN to Activate your card" dialog · Request a Card · Transaction Report +
Filters panel · Terms & Condition (live page) · Notifications (both tabs) · History · Rewards.

`adb logcat` showed **no ReactNativeJS / AndroidRuntime errors** across the whole session.

## Bugs found and fixed during the pass

| Where | Symptom on the emulator | Fix |
|---|---|---|
| Home balance card | gradient painted only ~⅔ of the card; Available / Hold values were white-on-white | `GradientBg` now measures the container (`onLayout`) and gives the SVG pixel sizes instead of `100%` |
| Home VISA card | the AppO wordmark PNG looked broken on the navy card | text wordmark "AppO / FINANCIAL" |
| Home action tiles (reported by the client) | solid white tiles, white icons invisible | `rgba()` stop colours split into `stopColor` + `stopOpacity` |
| Card art | brand logo invisible on the black card | white backing behind the logo |
| Add Cards → Bank Cards | label read "Bank Card Card" | label derived from the category title |
| Profile | two headers (stack header + in-screen title) | stack header removed, in-screen bar got a back button |
| Edit Profile | DOB shown raw (`05051999`) | initial value formatted `DD/MM/YYYY` |
| History | no way back (stack header had been removed) | in-screen back button |

## Known, by design

* Recent Activity / History / Notifications → Payments are empty on the preview account (the
  mini-statement call is rejected for an unregistered number).
* `adb shell input text` types too fast for the auto-advancing PIN boxes; a real keyboard is
  one key per event and works — the boxes were verified with per-key events.
