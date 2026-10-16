// assets/index.ts — static image requires (Metro bundles these).

export const images = {
  logo: require('./images/financial_logo.webp'),
  /** same lockup with the empty canvas padding cropped off — use in tight bars */
  logoTrim: require('./images/financial_logo_trim.png'),
  logoWhite: require('./images/financial_logo_white.png'), // for dark card art
  // 2026-10-08 (user: "yeh old app ka robot hai logo hai, new wala lagao"): the Welcome robot is the NEW-logo one
  robot: require('./images/robot1.webp'),
  /** default profile picture shown for every customer (the portal has no avatar field) */
  avatar: require('./images/avatar_default.jpg'),
  robotPng: require('./images/robot1.webp'),
  /** the old app's second splash robot (holding the phone) — SplashScreen's second frame */
  robot2: require('./images/robot2.webp'),
  /** the old app's `right_top` sparkle marks, drawn in the splash corners */
  splashCorner: require('./images/splash_corner.webp'),
  // card backs from the old app (`back_copy_union` / `bank_626309`): the masked number, "***" CVV and MM/YY
  // are drawn over them, exactly as its My Cards and unmask sheet do
  cardBackUnion: require('./images/cards/union_back.webp'),
  cardBackBank: require('./images/cards/bank_back.webp'),
  wordmark: require('./images/appo_ai_pay.png'),
  /** the round robot emblem of the AppO Pay lockup (cut from appo_ai_pay.png) */
  appoEmblem: require('./images/appo_pay_emblem.png'),
  flagPanama: require('./images/flag_panama.png'),
  sendVerification: require('./images/send_verification.png'),
  success: require('./images/ic_success.png'),
  failed: require('./images/ic_failed.png'),
};
