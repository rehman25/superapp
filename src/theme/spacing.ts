// theme/spacing.ts — Android dp == RN units (1:1). Derived from layout dp frequency.

export const spacing = {
  xxs: 2, xs: 4, sm: 6, s: 8, ms: 10, m: 12, ml: 14, base: 16,
  lg: 18, xl: 20, xxl: 24, xxxl: 28, huge: 32, huge2: 34,
  giant: 40, giant2: 48, giant3: 60,
} as const;

export const screenPadding = {
  login: 20,
  phoneOtp: 16,
  pin: 24,
  signup: 24,
  languageSelect: 24,
  onboardingCard: 18,
} as const;

export const radii = {
  xs: 6, // mpin box
  sm: 8, // input, PinView item, toast
  md: 10, // auth input + OTP box
  lg: 12, // signup input, search box
  xl: 16, // dialogs
  chip: 18,
  xxl: 20, // white card
  card: 22,
  cta: 24, // signup + PIN submit
  ctaLogin: 27,
  ctaPill: 28, // canonical CTA
  pillWide: 30,
  full: 999,
} as const;
