# AppO Financial — Extracted Assets

All app-owned assets pulled from `app-debug-super.apk` (`com.cust_stuffers.superapp`) for the React Native rebuild.
Library/framework assets (androidx, material, firebase, facebook…) were **excluded**. Highest-density raster was
kept for each drawable; vector drawables were converted to SVG; shape/background drawables were catalogued as
style values (they should be recreated with RN `View` styles, not imported as images).

## Folder map

| Folder | Count | What's inside | Use in RN |
|---|---|---|---|
| `images/` | 73 | App PNG/WEBP raster art — logos, robot mascot, card art, banners, dialog icons | drop into `assets/images/`, `require()` or `<Image>` |
| `flags/` | 247 | Country flag PNGs (`flag_*`) for the phone-country picker | feed the country-picker component |
| `svg/` | 36 | Icon vector drawables converted to SVG (eye, check, arrows, error, fingerprint…) | `react-native-svg` / `react-native-svg-transformer` |
| `vectors/` | ~100 | Raw decoded xmltree of every vector/shape drawable (source for the SVGs + shapes) | reference only |
| `tokens/` | — | `colors.txt` (68), `dimens.txt` (27), `shapes.md` (63 backgrounds) | build the RN theme |
| `fonts/` | 6 | **Inter Tight** (Regular/Medium/SemiBold/Bold) + **Manrope** (Medium/Variable) `.ttf` | link via `react-native.config.js` |
| `webp/` | 3 | `robot.webp`, launcher webp | mascot / icon |
| `raw/` | 39 | `ccp_*.xml` country-code-picker i18n data (38 languages) + `beep.mp3` (QR scan beep) | i18n / scanner |
| `launcher/` | 28 | App launcher icon in every density (mipmap) | app icon source |

## Key branding & auth art (`images/`)
- `financial_logo.png` — the "AppO FINANCIAL — Bank. Pay. QR. Grow" login logo
- `robot.webp` / `robot1.png` / `robot2.png` / `robot3.png` — AppO robot mascot (splash + onboarding)
- `appo_ai_pay.png`, `appo_ai_white.png`, `logo_ai.png` — AppO wordmark variants
- `appo_card.png`, `visa_card.png`, `union_card_62296497.png`, `back_card_bg.png`, `wallet_card_1.png` — card artwork
- `send_verification.png` — SMS-consent dialog illustration
- `fingerprint_dialog_error.png`, `ic_success.png`, `ic_failed.png`, `logo_tick.png` — status icons
- `banner1.png`, `*_card_add.png` (coupon/gift/discount/loyalty/bank) — home & rewards art

## Auth icons (`svg/`)
`ic_eye_off` / `ic_eye_on` (password toggle) · `ic_check` · `ic_back_arrow` / `keyboard_arrow_left` ·
`ccp_ic_arrow_drop_down` (country dropdown) · `error_icon` · `fingerprint_dialog_fp_icon` ·
`ic_clear_black_24` (search clear) · `ic_search_black_24`.

## Design tokens (`tokens/`)
- **Primary brand blue `#0062FF`** (CTA + onboarding), **`#3390FF`** (`colorPrimary`/screen bg).
- Ready-to-paste RN theme object is in [`../docs/01-auth-flow-login-signup.md`](../docs/01-auth-flow-login-signup.md) §7.
- `shapes.md` gives corner-radius / fill / stroke for every `bg_*` background (OTP boxes, PIN boxes, buttons, field borders).

> Note: some vector drawables use gradients or `@color` references that a flat SVG can't fully carry — check
> `vectors/<name>.txt` against `svg/<name>.svg` if a converted icon looks off. Shape backgrounds are intentionally
> **not** in `svg/`; use `tokens/shapes.md`.
