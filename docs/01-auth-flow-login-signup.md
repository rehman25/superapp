# AppO Financial — Login & Sign-up Flow

> **App:** SuperApp / AppO Financial · package `com.cust_stuffers.superapp` · versionName `1.0` (versionCode 1)
> **Target rebuild:** React Native (customer mobile app)
> **Source of truth:**
> - **Login flow** — captured live on a physical device (Samsung SM-A042F, Android 14), screenshots in [`docs/flow-screens/`](flow-screens/). ✅ confirmed behaviour
> - **Sign-up flow** — reconstructed from the APK's decoded layouts, styles & string resources (per instruction, *not* driven on the device). 🟦 static-derived
> - The APK is **Bangcle-hardened** → all DEX code is encrypted. Every runtime detail (real API calls, response handling, timers, token storage) is **not statically knowable** and is marked ❓ below.

---

## 0. App identity & entry

| Item | Value |
|---|---|
| Launcher activity | `com.cust_stuffers.superapp.ui.activity.SplashActivity1` |
| Application class | `com.cust_stuffers.superapp.app.ApplicationCust` |
| Default country | **Panama (+507)** on login/phone screens; **Peru (+51)** on the alt "Create Account" dialog |
| Default language | **Spanish** (device showed `es`); English also present. 40+ locales bundled |
| Framework | Native Android (Java/Kotlin) — **not** React Native/Flutter |
| Payment network | **UnionPay International** (X.509 certs in `assets/`, NFC/HCE + QR) |
| Backend base URL | ❓ Not present in resources — lives inside encrypted DEX |

---

## 1. Top-level flow map

```mermaid
flowchart TD
    A[SplashActivity1<br/>branded splash] --> B[OnBoardingActivity1]
    B -->|slide 1 → Next| B2[Onboarding slide 2<br/>Welcome to AppO Financial]
    B2 -->|Create new wallet| SU[Sign-up wizard<br/>CustSignUpActivity]
    B2 -->|I already have a wallet| L[LoginActivity1]
    B2 -->|Skip| B2
    B2 -.language chip.-> LANG[Language selection]

    L -->|phone + password + Continue| OTP[OTP verification<br/>fragment_common_otp]
    SU --> OTP
    OTP -->|6-digit code verified| PIN[Create Mobile PIN<br/>fragment_mobile_pin / custom_pin]
    PIN --> TPIN[Create 4-digit Transaction PIN]
    TPIN --> HOME[HomeLandingActivity1]
    L -.Forgot Password?.-> FP[Password reset ❓]
    L -.Tap to Rebind Your Device.-> RB[Device rebind flow]

    classDef live fill:#e8f0ff,stroke:#0062ff;
    classDef static fill:#eef7ee,stroke:#2e7d32;
    class A,B,B2,L,HOME live;
    class SU,OTP,PIN,TPIN static;
```

**Auth hub** = onboarding slide 2. Two entry points: **Create new wallet** (sign-up) and **I already have a wallet** (login). Both converge on **OTP → Mobile PIN → Home**.

---

## 2. LOGIN flow  ✅ (live-confirmed)

Activity `LoginActivity1` hosts `fragment_login1`.

### 2.1 Screens observed
| Step | Screen | File |
|---|---|---|
| 1 | Splash (blue, robot logo) | `flow-screens/01-onboarding.png` (splash → onboarding) |
| 2 | Onboarding slide 1 "Smarter Pay starts now" | `flow-screens/01-onboarding.png` |
| 3 | Onboarding slide 2 / auth hub | `flow-screens/02-onboarding.png` |
| 4 | Login form "Welcome Back" | `flow-screens/03-login.png` |
| 5 | Country/region picker (full ISO list + search) | `flow-screens/04-country-picker.png` |
| 6 | Login with password typed | `flow-screens/06-login-typed.png` |

### 2.2 Login form fields (`fragment_login1`)
| id | widget | hint / prefill | inputType | notes |
|---|---|---|---|---|
| `ivLogo` | ImageView | — | — | `@drawable/financial_logo`, 100dp tall |
| `tvTitle` | TextView | **"Welcome Back"** | — | 28sp bold #111111 |
| `tvSubTitle` | TextView | "Good to see you again. Please sign in…" | — | 14sp #9b9b9b |
| `countryCodePicker` | com.hbb20.CountryCodePicker | default **+507** | — | opens "Select Country or Region" dialog |
| `etMobile` | EditText | hint `2XX-XXX-XXXX`; debug build **pre-filled `63516303`** | **phone** | maxLines 1 |
| `etPassword` | EditText | "Enter your password" | **textPassword** | toggle via `ivPasswordToggle` |
| `ivPasswordToggle` | ImageView | — | — | `ic_finger_print` — doubles as **biometric / show-password** |
| `tvForgotPassword` | TextView link | "Forgot Password?" | — | → reset flow ❓ |
| `btnCreateWallet` | TextView link | "Create new wallet" | — | → sign-up |
| `btnContinue` | MaterialButton | "Continue" | — | **starts disabled** |
| `tvTerms` / `tvPrivacy` | links | Terms / Privacy Policy | — | open WebView |
| `tvTapToRebind` | TextView | **"Tap to Rebind Your Device"** | — | single-device binding |

### 2.3 Confirmed behaviours (live)
- **Password visibility toggle works** — tapping `ivPasswordToggle` flips `etPassword` between masked and plain (`isPassword` true↔false).
- **Country picker**: title "Select Country or Region", live search field (`editText_search`) with a clear (✕) button; typing `pana` filters to **Panama (PA) +507** instantly. Full ISO list with flags + dial codes.
- **`Continue` stayed `enabled=false`** even with an 8-digit phone + 8-char password entered. → the enable condition needs **more than non-empty fields** (device not yet bound on this fresh install, and/or backend/format check). Note: the account itself logged in fine once the user drove it manually. ❓ exact gate is in DEX.
- After successful login the app lands on **`HomeLandingActivity1`** ("Good morning, Moe", country **Peru**, wallet + Mini Programs + Recent Activity, bottom tabs Home/History/Savings/Profile).

### 2.4 Login sequence (inferred from screens + strings)
```mermaid
sequenceDiagram
    participant U as User
    participant L as LoginActivity1
    participant O as OTP fragment
    participant P as Mobile PIN
    participant H as Home
    U->>L: enter phone (+507) + password
    L->>L: enable Continue (device-bound + valid) ❓
    U->>L: tap Continue
    L-->>O: "Appopay will send a One Time Password" → OTP screen ❓
    U->>O: enter 6-digit code
    O->>P: "Enter your 6 digit PIN to sign in"
    U->>P: enter Mobile PIN
    P->>H: HomeLandingActivity1
    Note over L: Biometric login string:<br/>"Fingerprint login is currently disabled.<br/>Please use your mobile PIN…"
```

---

## 3. SIGN-UP flow  🟦 (static-derived from APK layouts)

Activity `CustSignUpActivity` → layout `activity_cust_sign_up` with a **4-step indicator** (`step1..step4`, labels **Basic Info · Card Info · ID Info · Contact Info**) and a `registrationContainer` that swaps 4 step-fragments. After the wizard: OTP → Mobile PIN → Transaction PIN.

```mermaid
flowchart LR
    S1[Step 1<br/>Basic Info] --> S2[Step 2<br/>Card Info] --> S3[Step 3<br/>ID Info] --> S4[Step 4<br/>Contact Info]
    S4 --> V[dialog_send_verification<br/>SMS consent] --> O[OTP · 6 digits]
    O --> MP[Create + Confirm<br/>Mobile PIN · 6 digits]
    MP --> TP[Create + Confirm<br/>Transaction PIN · 4 digits]
    TP --> DONE[Registration complete → Home]
```

### 3.1 Step 1 — Basic Info (`fragment_basic_info`)
| id | widget | label / hint | inputType | required msg |
|---|---|---|---|---|
| `ivProfileImage` | ImageView picker | "Profile Image" | — | (image picker, camera perm) |
| `tvIdType` | picker | "ID Type" → "Please Select ID Type" | dialog | "Please Select ID Type" |
| `edtCustomerMobileNumber` | EditText | prefix flag+`PA`; hint `03004859583` | **phone** | "Mobile number is required" |
| `edtFirstName` | EditText | "Enter first name" | **personName** | "First name is required" |
| `edtLastName` | EditText | "Enter last name" | **personName** | "Last name is required" |
| `edtSecondLastName` | EditText | "Enter Second Last Name" | **personName** | — |
| `tvSourceOfIncome` | picker | "Source Of Income" → "Please Select Source" | dialog | "Please Select Source" |
| `btnNext` | MaterialButton | "Next" | — | — |

### 3.2 Step 2 — Card Info (`fragment_card_info`)
| id | widget | label / hint | inputType | validation |
|---|---|---|---|---|
| `radioGroupChen` (`rChecnYes`/`rChecnNo`) | RadioGroup | "Do you have appO Card?" Yes/No | — | Yes reveals `llYesChenCard` |
| `edCardNumber` | EditText | "Card Number" | **number** | **"Invalid card number. Must be 16 digits."** |
| `edExpiryDate` | EditText | "Expiry Date (MMYY)" | **date** | **"Invalid expiry date format. Use MMYY."** |
| `edCVV` | EditText | "Enter your cvv" | **number** | **"Invalid CVV. Must be 3 or 4 digits."** |
| `tvVirtualType` | picker | "Virtual Card Type" → "Please Select Virtual Card" | dialog | "Please select either Virtual Or Physical Card" |
| `edtNameOnCard` | EditText | "Enter name on card" | **personName** | — |
| `btnNext` | MaterialButton | "Next" | — | — |

### 3.3 Step 3 — ID Info (`fragment_identity_info`)
| id | widget | label / hint | inputType | required msg |
|---|---|---|---|---|
| `edtNationalId` | EditText | "ID Number" / "Enter Id number" | text | "National ID is required" |
| `radioGroupGender` (`radioMale`/`radioFemale`/`radioOthers`) | RadioGroup | "Gender" | — | "Please select gender" |
| `tvMarriedStatus` | picker | "Marital Status" | dialog | "Marital status is required" |
| `tvDob` | picker | "Date Of Birth" → "Select date of birth" | date dialog | "Date of Birth is required" |
| `btnNext` | MaterialButton | "Next" | — | — |

### 3.4 Step 4 — Contact Info (`fragment_contact_info`)
| id | widget | label / hint | inputType | validation |
|---|---|---|---|---|
| `edtEmail` | EditText | "Email-Id" / "Enter Email-id" | **textEmailAddress** | **"Enter a valid email address" / "Email is required"** |
| `radioGroupPEP` (`radioYesPEP`/`radioNoPEP`) | RadioGroup | "Are you a Politically Exposed Person (PEP) or were you two years ago?" | — | "Please select an option for PEP Statement" |
| `edtAddress` | EditText | "Address" | **textMultiLine** | "Address is required" |
| `btnSubmit` | MaterialButton | "Next" | — | — |

> **Alt path:** `dialog_create_account` is an all-in-one sign-up card (Customer Name, Mobile +51, Email, ID Number, DOB) — a condensed variant of the 4-step wizard. Country defaults to **Peru/+51** here.

### 3.5 SMS consent dialog (`dialog_send_verification`)
- Icon `send_verification`, title **"Send verification code?"**
- Body: *"By tapping "Agree", you agree that AppO may send a one-time SMS code to your phone number for verification purposes."*
- Actions: `tvCancel` **"No, Cancel"** (#0057ff text) · `btnAgree` **"Yes, I Agree"** (filled #0a63f6).

---

## 4. OTP verification (`fragment_common_otp`)  🟦
- Title **"Verify Your Phone Number"**, subtitle *"We've sent a 6-digit code to your phone. Enter it below to continue securely with AppO."*
- **6 separate single-char EditTexts** `etOtp1..etOtp6` — each `maxLength=1`, `inputType=number`, 44×52dp box. First box uses `bg_otp_box_active`, rest `bg_otp_box_inactive`. **Auto-advance is code-driven** (not in layout).
- Countdown timer `txtTimer` (shown as `04:52 s`) + `tvResend` ("Didn't received OTP? · Resend code").
- `btnContinue` **starts disabled**; enables when 6 digits entered ❓.
- Validation string: **"Code must be 6 digits"**. Masked-source string: *"A verification code has been sent to the number you registered with the bank (****%1$s)."*

---

## 5. PIN creation (two systems)  🟦

The app uses **two distinct PINs** — important for the RN model:

| PIN | Length | Purpose | Strings |
|---|---|---|---|
| **Mobile PIN** | **6 digits** | Sign-in / account access | "Please create a 6-digit Mobile PIN…", "Enter your 6 digit PIN to sign in", "Please enter 6-digit MPIN" |
| **Transaction PIN** | **4 digits** | Authorising payments | "For your safety, create your personal 4-digit PIN…", "Enter your 4-digit Transaction Pin", "PIN created successfully. You can now use it for transactions." |

Two layout variants exist for PIN entry (build picks one):
- **`fragment_mobile_pin`** — uses `com.chaos.view.PinView` (`itemCount=6`, itemRadius 8dp, 40dp boxes). `firstPinView` (create) + `secondPinView` (confirm). Submit = `tvSubmit` "Next".
- **`fragment_custom_pin`** — **12 single-digit EditTexts** (`etCreatePin1..6` + `etConfirmPin1..6`), `inputType=numberPassword`, per-row show/hide eye (`ivCreatePinEye`/`ivConfirmPinEye`, `ic_eye_off`).

Match rule: **"New PIN and Confirm PIN do not match."** · Reminder: **"DO NOT SHARE YOUR PIN WITH ANYONE AND KEEP IT IN A SAFE PLACE."**

---

## 6. Validation rules (each cites its string resource)

| Rule | Evidence string |
|---|---|
| Phone required + valid format | `info_mobile_number_is_required`, `info_enter_valid_phone_number` ("Please enter a valid phone no.") |
| Country code must be chosen first | `info_please_select_country_code_first` |
| Card number = **16 digits** | `info_invalid_card_number_must_be_16_digits` |
| CVV = **3 or 4 digits** | `info_invalid_cvv_must_be_3_or_4_digits` |
| Expiry = **MMYY** format | `info_invalid_expiry_date_format_use_mmyy` |
| Email valid + required | `info_invalid_email_id`, `info_email_is_required` |
| First/Last name required | `info_first_name_is_required`, `info_last_name_is_required` |
| National ID required | `info_national_id_is_required` |
| Gender / Marital / DOB / ID-Type / Source required | `info_please_select_gender`, `info_marital_status_is_required`, `info_date_of_birth_is_required`, `info_please_select_id_type`, `info_please_select_source` |
| PEP declaration mandatory (2-yr look-back) | `info_please_select_an_option_for_pep_statement` |
| Terms acceptance mandatory | `info_please_accept_terms_and_condition` |
| OTP = **6 digits** | `info_code_must_be_6_digits` |
| Mobile PIN = **6 digits** | `info_please_create_a_6_digit_mobile_pin...` |
| Transaction PIN = **4 digits** | `info_safety_desc`, `info_current_pin_must_be_4_digits` |
| PIN confirm must match | `info_new_pin_and_confirm_pin_do_not_match` |
| Single-device binding | `info_device_rebind_successfully` ("Now Login with your new device") |

> ❗ **No password-complexity string, no age-limit string, and no session-timeout string exist in resources** — if these rules exist they are enforced in DEX/backend.

---

## 7. Design tokens for the auth screens (real values)

Full token set: [`assets-extracted/tokens/colors.txt`](../assets-extracted/tokens/colors.txt), `dimens.txt`, `shapes.md`.

```js
// Brand palette (from res color resources)
export const colors = {
  brandBlue:      '#0062FF', // vibrant_blue / btn_color_blue / screenBgIntro  (primary CTA + onboarding bg)
  primary:        '#3390FF', // colorPrimary / screenBg / colorAccent
  primaryDark:    '#1C54B2', // primaryDark
  primaryAlt:     '#2E7DFF', // primaryColor
  ctaDisabled:    '#78A8FF', // btn_light_color (the disabled "Continue" tint seen live)
  agreeBlue:      '#0A63F6', // bg_agree_button tint / OTP active border
  linkBlue:       '#1463F3', // "Create new wallet" / Terms links
  success:        '#21B87C', // status_confirmed
  error:          '#F11409', // colorRedDark
  biometricError: '#FF5722', // biometric_error_color
  textPrimary:    '#100B20', // colortext
  textBody:       '#404547', // text_color
  textSub:        '#76818A', // textSub
  hint:           '#A7A7A7',
  white:          '#FFFFFF',
  black:          '#000000',
  fieldBorder:    '#DADADA', // edit_text_rounded4 stroke
  divider:        '#D8D8D8',
};

// Radii / sizes (from shapes.md + dimens)
export const radii   = { field: 12, otpBox: 10, mpinBox: 6, cta: 27, countrySelector: 35, chip: 18 };
export const sizes   = { fieldHeight: 60, ctaHeight: 54, otpBox: { w: 44, h: 52 }, pinBox: 40 };

// Typography (bundled fonts → assets-extracted/fonts/)
export const fonts = {
  primary: 'Inter Tight',   // Regular / Medium / SemiBold / Bold
  accent:  'Manrope',       // Medium + variable
  titleSize: 28, subtitleSize: 14, otpDigit: 20, pinDigit: 18,
};
```

Auth background shapes (recreate with `View` styles, not images):
| drawable | radius | fill | stroke |
|---|---|---|---|
| `bg_continue_button` | 25dp | `#0868F7` | — |
| `bg_edit_rounded` (field) | ~ | field bg | — |
| `edit_text_rounded4` | 12dp | none | `#DADADA` 1dp |
| `bg_otp_box_active` | 10dp | `#FFFFFF` | `#0A63F6` 1.5dp |
| `bg_otp_box_inactive` | 10dp | `#FFFFFF` | `#D9D9D9` 1dp |
| `bg_mpin_box` | 6dp | `#EBF3FD` | `#CCCCCC` 1dp |
| `bg_country_selector` | 35dp | none | `#FFFFFF` 2dp |

---

## 8. Screens & activities inventory (auth funnel)

| Activity / Fragment | Layout | Role |
|---|---|---|
| `SplashActivity1` | `activity_splash1` | Branded splash (blue `#3390FF`, robot) |
| `OnBoardingActivity1` | (onboarding) | Slides + auth hub (Create wallet / I have a wallet) |
| `LoginActivity1` | `activity_login1` + `fragment_login1` | Login form |
| `CustSignUpActivity` | `activity_cust_sign_up` | 4-step sign-up host |
| — Step 1 | `fragment_basic_info` | Name, phone, ID type, source |
| — Step 2 | `fragment_card_info` | Card number/expiry/CVV |
| — Step 3 | `fragment_identity_info` | National ID, gender, marital, DOB |
| — Step 4 | `fragment_contact_info` | Email, PEP, address |
| (shared) | `fragment_common_phone` | Standalone phone entry |
| (shared) | `fragment_common_otp` | 6-box OTP |
| (shared) | `fragment_mobile_pin` / `fragment_custom_pin` | Create/confirm PIN |
| (shared) | `dialog_send_verification` | SMS consent |
| (shared) | `dialog_create_account` | Condensed sign-up |
| (shared) | `fragment_term_condition` | Terms/Privacy WebView |
| (shared) | `activity_language_selection` | Language picker |

---

## 9. ❓ Must be confirmed at runtime (not knowable from a hardened APK)

1. Exact condition that enables the login **Continue** button (device-bind? backend precheck? phone-format regex?).
2. The real **backend base URL** and auth endpoints (`/login`, `/register`, `/otp`, `/verify`) — all in encrypted DEX.
3. OTP **length of validity / resend cooldown** (timer showed `04:52`), max attempts, lockout.
4. Whether login is **phone+password → OTP → MPIN**, or password *or* MPIN (both string sets exist).
5. Token/session storage & refresh; single-device binding mechanics ("Tap to Rebind").
6. Biometric enrolment/login (string says fingerprint login "currently disabled").
7. Order of Mobile-PIN vs Transaction-PIN creation, and whether both are set at sign-up.
8. Which PIN layout variant (`mobile_pin` PinView vs `custom_pin` 12-box) is actually shown.
9. Server-side field validation beyond the client strings (password rules, age, KYC doc checks).

---

_Login section verified live 2026-09-07. Sign-up/OTP/PIN sections reconstructed from decoded APK resources per instruction (not device-driven)._
