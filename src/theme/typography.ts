// theme/typography.ts — Inter Tight (400/500/600/700) + Manrope. Ship the .ttf files
// (assets-extracted/fonts) and link them; fall back to platform default until linked.

export const fontFamily = {
  regular: 'InterTight-Regular',
  medium: 'InterTight-Medium',
  semibold: 'InterTight-SemiBold',
  bold: 'InterTight-Bold',
  manrope: 'Manrope-Medium',
} as const;

/** Montserrat — the face of the client's 2026-11 welcome mocks (Onboarding, Welcome). Static files live in
 *  android/app/src/main/assets/fonts; use the family per weight and leave fontWeight unset (Android would fake it). */
export const montserrat = {
  regular: 'Montserrat-Regular',
  medium: 'Montserrat-Medium',
  semibold: 'Montserrat-SemiBold',
  bold: 'Montserrat-Bold',
  extrabold: 'Montserrat-ExtraBold',
} as const;

export const fontSize = {
  xxs: 9, xs: 10, s: 11, sm: 12, base: 13, md: 14, lg: 15, xl: 16, xxl: 18,
  title: 20, hero: 22, heroLg: 24, heroXl: 27, display: 28,
} as const;

// Verified auth text roles (fontWeight as string for RN TextStyle).
export const textRole = {
  loginTitle: { fontSize: 28, fontWeight: '700', color: '#111111' },
  onboardWelcome: { fontSize: 27, fontWeight: '700', color: '#FFFFFF' },
  languageTitle: { fontSize: 24, fontWeight: '700' },
  onboardTitle: { fontSize: 22, fontWeight: '700', color: '#111111' },
  screenTitle: { fontSize: 20, fontWeight: '700', color: '#111111' },
  otpDigit: { fontSize: 20, fontWeight: '700', color: '#111111' },
  sectionHeader: { fontSize: 16, fontWeight: '700', color: '#000000' },
  ctaLabel: { fontSize: 16, fontWeight: '600', color: '#FFFFFF' },
  ctaLabelSmall: { fontSize: 14, fontWeight: '600', color: '#FFFFFF' },
  body: { fontSize: 14, color: '#9B9B9B', lineHeight: 20 },
  input: { fontSize: 14, color: '#222222' },
  inputSignup: { fontSize: 16, color: '#000000' },
  caption: { fontSize: 13, color: '#A0A0A0' },
  chipLabel: { fontSize: 12, color: '#222222' },
  fine: { fontSize: 11, color: '#9B9B9B' },
} as const;
