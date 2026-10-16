# 04 — Login flow (Figma "Login - Light" + reference Kotlin app)

* **Visuals / states:** Figma "AppO" file, frames *6. Sign in – Default*, *7. Sign in – Error*,
  *7. Sign in – correct* (screenshot supplied by the client on 2026-09-09).
* **Logic / API contract:** reference app `CustCheChen-master` —
  `zaku/ui/fragments/login/LoginFragment1.kt` + `res/layout/fragment_login1.xml`,
  `IsExistInSwitchViewModel.getLoginDetails(mobile, mpin)`,
  `CommonPhoneFragment` / `CommonOtpFragment` with `isFromReBinding` / `isFromReset`.

## Screen

| Figma | RN | Backend |
|---|---|---|
| 6. Sign in – Default | `LoginScreen` | — |
| 7. Sign in – Error | same screen, inline field errors | — |
| 7. Sign in – correct | same screen, Continue enabled | `mobile_app_cust_login` |
| Forgot Password? | `ForgotPinScreen` → `Otp{flow:'reset'}` → `CreatePin{flow:'reset'}` | `mobile_app_send_otp`, `mobile_app_verify_otp`, `mobile_app_forgot_mpin` |
| Tap to Rebind Your Device | `PhoneEntry{mode:'rebind'}` → `Otp{flow:'rebind'}` | `mobile_app_cust_validation`, `mobile_app_send_otp`, `mobile_app_verify_otp`, `mobile_app_change_device_id` |

## Layout (fragment_login1.xml, 1 dp = 1 RN unit)

* Round back button + "English" chip (`SignupHeader` with no title), logo centred.
* Title "Welcome Back" 28 bold `#111111`; subtitle
  "Good to see you again. Please sign in to continue by entering your phone number & password"
  14 `#9B9B9B`.
* Phone row: 60 high, radius 12, country picker + 1px `#D8D8D8` divider + hint `2XX-XXX-XXXX`
  (`inputType=phone`). Default country **Panama / +507** (`ccp_defaultPhoneCode="507"`), and the
  last used number + country are restored (reference `setSavedLoginData()`).
* Password row: same 60-high box (lock icon + hint "Enter your password") **plus a separate
  50-wide box on the right** holding `ic_finger_print` — that box is `ivPasswordToggle`, i.e. it
  toggles password visibility (reference `LoginFragment1.onViewCreated`). The "password" is the
  **6-digit MPIN**: `pin.length == 6 && pin.matches("^[0-9]{6}$")` gates the CTA
  (`btn_color_blue` #0062FF when valid, `btn_light_color` #78A8FF when not).
* Field borders: grey default, blue when focused or valid-and-filled, red + "Invalid phone number
  format." / "Invalid password." under the field in the error state (Figma 7).
* "Forgot Password?" 12 `#9B9B9B`, Continue, terms footer, then "Tap to Rebind Your Device"
  15 bold `#9B9B9B` centred.
* The reference layout also has a "Create new wallet" link next to "Forgot Password?"; the Figma
  frames do not show it, so it is not on this screen — signup is reached from the `AuthHub` screen.

## Re-binding (reference `makeDeviceBinding`)

Same phone + OTP screens as signup, with a flag: the number **must** exist in the switch
(`mobile_app_cust_validation` 200), then `mobile_app_send_otp` → `mobile_app_verify_otp` →
`mobile_app_change_device_id { inst_id, device_no, mobile, app_type "@CUSTOMER_APP" }` → back to
sign-in. `device_no` is the type-3 UUID of the Android ID (see doc 03).

## Preview mode

`ENV.PREVIEW_MODE` still applies: if `mobile_app_cust_login` is rejected, a **"Preview mode"** alert
shows the server reason and opens the app with the preview account; with it off, the same rejection
shows the reference's "Login Error" dialog instead.
