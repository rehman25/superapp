# 10 — Profile flow (Figma "Profile - Light" + reference Kotlin app)

* **Visuals:** *64. Profile*, *65. Profile - Edit Profile*, *Profile - Card Status*,
  *Profile - Transaction Limit*, *Profile - Forgot Pin*, *Profile - Request a Card*,
  *Profile - Manage Account*, and the four *Profile - Transaction Report* states.
* **Logic:** reference `ProfileActivity1` → `ProfileFragment` (+ `ProfileAdapter`),
  `EditProfileFragment`, `CardStatusFragment`, `TransactionLimitFragment`,
  `AddOnCardFragment`, `TransactionFragment`, `TermConditionFragment`.

## Screens

| Figma | RN screen | Backend |
|---|---|---|
| 64 | `ProfileScreen` — avatar / name / email + "Edit profile" and the three-column grid | — |
| 65 | `EditProfileScreen` — completeness banner, First/Last name, Email, Phone (read-only), Date of Birth, "Saved Changes" | `mobile_app_edit_cms_customer_data` |
| Card Status | `CardStatusScreen` — card + "Card Status: Active" + Active / Block | `mobile_app_set_card_status` (007 / 008) |
| Transaction Limit | `TransactionLimitScreen` — Domestic / International + daily and monthly limits + Submit | `..._get_entity_limit_info`, `..._edit_entity_limit_data` |
| Forgot Pin | `ForgotCardPinScreen` — card + the "Please Set PIN to Activate your card" dialog (Enter Pin / Confirm Pin, Cancel / Ok) | `decrypt_cms_card_num` → `mapp_forgotpin` |
| Request a Card | `RequestCardScreen` — phone + "Virtual Card" + Submit | `mobile_app_handle_cms_card_data_addon` |
| Transaction Report ×4 | `TransactionReportScreen` — Start/End date → Continue → results, plus the Filters panel (Today · This Week · This Month · Previous Month · This year, Select Period, Confirmed / Cancelled, "Show Results") | `transaction_report` |
| Terms & Condition | `TermsScreen` | WebView on `https://terms-conditions.appopay.com/en/terms.html` (the reference URL) |

The grid is the reference `ProfileFragment.setupRecycler()` list, in its order: Transaction History ·
Card Status · Transaction limit · Forgot Card pin · Request a card · Change Language · Fingerprints ·
Face Recognition · Privacy policy · Terms & Condition · Logout. The card screens share
`components/CardSummaryHeader` (card art + status + Balance / Transaction), which is also the
"Manage Account" frame.

## Notes

* **Fingerprints** and **Face Recognition** show "Coming soon" — that is exactly what the reference
  app does for both (`CustomToast.show(..., info_coming_soon)`); no biometric enrolment exists in
  the backend either. (The Figma face-scan frame is numbered *29* and belongs to the signup KYC,
  which Didit already covers.)
* **Change Language** says English is the only bundled language — the reference has a
  `LanguageSelectionActivity` with Spanish, but this app has no translation catalogue yet.
* The transaction-limit tile uses our own `sliders` glyph: the reference `ic_limit2` is a
  30-path multi-colour vector, not worth copying by hand.
* Profile completeness is computed from the eight profile fields the app knows
  (`data/profileMenu.ts` → `profileCompleteness`), so the banner reads "Need N% more…" honestly
  rather than the mocked 20 %.
