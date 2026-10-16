// theme/colors.ts — AppoPay design tokens (extracted from com.cust_stuffers.superapp)
// Light-only: the reference app defines no dark-mode variants.

export const colors = {
  // ---- Brand ----
  primary: '#0062FF', // MAIN CTA (btn_color_blue = vibrant_blue = screenBgIntro)
  primaryAlt: '#1463F3', // onboarding-2 "Create New Wallet"
  primaryStrong: '#0A63F6', // OTP active box stroke, agree button
  primaryDisabled: '#78A8FF', // login CTA disabled state
  primaryDisabled2: '#7EA8FF', // phone/OTP CTA disabled
  primaryLegacy: '#3390FF', // splash bg / colorPrimary / bright_blue
  primaryDark: '#1C54B2',
  primarySoft: '#CEE8FF', // pin circle fill
  primaryTint: '#EBF3FD', // mpin box fill
  primaryTint2: '#E6EEF9', // pin digit bg
  onPrimary: '#FFFFFF',

  // ---- Backgrounds / surfaces ----
  background: '#FFFFFF',
  backgroundInvert: '#0062FF', // onboarding slide-2 root
  surface: '#FFFFFF',
  surfaceMuted: '#F5F5F5', // search box
  surfaceMuted2: '#F7F8FA',
  surfaceChip: '#FAFAFA', // language chip
  surfaceCircle: '#EFF2F8', // 44dp back button circle
  surfaceSelected: '#EAF2FF',
  surfaceCardTint: '#EEF4FF',
  surfaceDialog: '#F2F2F2',
  scrim: 'rgba(0,0,0,0.4)',
  scrimStrong: 'rgba(0,0,0,0.5)',
  toastBg: 'rgba(0,0,0,0.8)',
  glassWhite: 'rgba(255,255,255,0.2)',
  glassWhiteBorder: 'rgba(255,255,255,0.4)',

  // ---- Text ----
  textPrimary: '#111111',
  textBlack: '#000000',
  textInput: '#222222',
  textSecondary: '#9B9B9B',
  textSecondaryAlt: '#9A9A9A',
  textSecondaryOtp: '#98A2B3',
  textTertiary: '#A0A0A0',
  textMutedGrey: '#888888',
  textIconGrey: '#96A0AF',
  textHint: '#A7A7A7',
  textLink: '#1565F9',
  textOnBrandMuted: '#DDE6FF',

  // ---- Borders / dividers ----
  border: '#DCDCDC', // auth input border
  borderAlt: '#DADADA', // signup input border
  borderInactive: '#D9D9D9', // OTP inactive box
  borderChip: '#E8E8E8',
  borderList: '#DDDDDD',
  borderCard: '#E5E7EB',
  borderSubtle: '#EEEEEE',
  divider: '#D8D8D8',
  stepLine: '#C4C4C4',
  stepCircle: '#E0E0E0',

  // ---- Semantic ----
  success: '#21B87C',
  successAlt: '#4CAF50',
  warning: '#FF9201',
  warningAlt: '#F8A519',
  error: '#F44336',
  errorStrong: '#ED2525',
  errorBiometric: '#FF5722',
  errorDark: '#F11409',
  disabledText: '#999999',
  disabledBorder: '#CCCCCC',
} as const;

export const gradients = {
  homeHeader: { colors: ['#4F8FEF', '#0062FF'], angle: 270 },
  scanCircle: { colors: ['#4C8DF6', '#2F80ED'], angle: 270 },
  actionCardGlass: {
    colors: ['rgba(255,255,255,0.25)', 'rgba(255,255,255,0.06)'],
    angle: 270,
  },
} as const;

export type ColorToken = keyof typeof colors;
