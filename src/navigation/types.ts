
/**
 * Signup — Sept-22 Mobile App handoff, all on BaaS `/api/v1/signup/*`:
 *   PhoneEntry (check-phone → send-otp) → Otp (verify-otp) → SignupDetails (collect)
 *   → CreatePin (create-pin = register + session) → KycDocType → KycReady(id/face)
 *   → KycWebView (Didit) → KycVerifying (kyc-status) → signed in
 * The card is no longer part of signup — it has its own `RequestCard` screen.
 */
export type AuthStackParamList = {
  Onboarding: undefined;
  AuthHub: undefined;
  Login: undefined;
  PhoneEntry: { mode?: 'signup' | 'rebind' } | undefined;
  Otp: { flow: 'signup' | 'reset' | 'rebind' | 'migrate'; mobile: string; cc: string; countryCode: string };
  /** reset = Forgot PIN v2.0: needs the bare number + the dial code with its plus for /signup/forgot-pin/reset */
  CreatePin:
    | { flow: 'signup' }
    | { flow: 'reset'; mobile: string; cc: string }
    /** migrate = the customer picks a **new** PIN, which /signup/migrate/execute then sets */
    | { flow: 'migrate'; mobile: string; cc: string };
  KycDocType: undefined;
  KycReady: { step: 'id' | 'face' };
  /** the Didit session_url from GET /signup/kyc-session */
  KycWebView: { url: string };
  KycVerifying: { preview?: boolean; callbackStatus?: string };
  SignupDetails: undefined;
  ForgotPin: undefined;
};

export type VasTab = 'cashback' | 'discount' | 'coupon' | 'offers' | 'loyalty';

/** bottom tabs: Home · Profile · Scan & Pay (Pay) · VAS · Lifestyle */
export type AppTabParamList = {
  Home: undefined;
  /** personal information, security, logout */
  Profile: undefined;
  Pay: undefined;
  /** Value Added Services (portal /my-offers): cashback, discount, coupon, offers, loyalty */
  VAS: { tab?: VasTab } | undefined;
  Lifestyle: undefined;
};

export type AppStackParamList = {
  Tabs: { screen?: keyof AppTabParamList; params?: AppTabParamList[keyof AppTabParamList] } | undefined;
  /** My Account — accounts, cards, wallets (opened from Profile and Pay → Wallets) */
  Account: undefined;
  // Marketplace left the tab bar for Profile — opened from Home (search, Featured "See All", promo)
  Marketplace: undefined;
  // marketplace shopping: store → product → cart → checkout → placed → tracking
  Store: { merchantId: number };
  Product: { productId: number; merchantId: number };
  Cart: undefined;
  Checkout: undefined;
  OrderPlaced: { orderId: number; orderNumber: string; paid: boolean; method: string; paymentUrl?: string };
  TrackOrder: { orderId: number };
  // AppO Social — the merchant-discovery mini app; its own tabs live inside `Social`
  Social: { tab?: 'discover' | 'merchants' | 'collection' | 'profile' } | undefined;
  /** one post inside AppO Social (takes a post id); `comments` jumps to the comments section */
  Merchant: { id: string; comments?: boolean };
  // each value-added service on its own screen (the VAS tab still shows them together)
  Cashback: undefined;
  Discounts: undefined;
  Coupons: undefined;
  Offers: { id?: string } | undefined;
  Loyalty: undefined;
  /** Marketing_Instructions §5.1 customer screens: gift cards, referral, cashback history */
  GiftCards: undefined;
  Referral: undefined;
  CashbackHistory: undefined;
  /** AppO Rewards — badges, XP, streaks, rewards, VIP (gamification) */
  Achievements: undefined;
  Leaderboard: undefined;
  Transactions: { qr?: boolean } | undefined;
  /** `brand` = open My Cards showing only that card family (Home card strip's AppoPay / UnionPay logos) */
  Cards: { brand?: 'appopay' | 'unionpay' } | undefined;
  // Home services grid → one Marketplace category expanded (e.g. Food Delivery → restaurants)
  MarketCategory: { category: string };
  // My Cards / My Account (portal: cards, visa-card, open-account)
  /** `appo` = the customer's UnionPay card shown as the AppO card (AppO Pay mark, same actions) */
  CardDetail: { kind: 'unionpay' | 'visa' | 'appo'; id: string };
  /** `appo` = the AppO card (UnionPay rails, AppO Pay emblem on the preview) — the Home strip's robot */
  GetCard: { network?: 'unionpay' | 'visa' | 'appo' } | undefined;
  /** Sept-22 handoff: KYC and the card are separate, so applying is its own screen */
  RequestCard: undefined;
  /** Samilgo session: old AddOnCardFragment — request a new virtual wallet card */
  RequestWallet: undefined;
  // Pay → Link Card: Add Card · Add Bank Account · Request a card (2026-11-01)
  LinkCard: undefined;
  // AppO Travel — step 01 Discover of the client's travel concept; Home's services grid opens it on a tab (2026-11-01)
  Travel: { tab?: import('../screens/app/TravelScreen').TravelTab } | undefined;
  TravelSelect: { id: string };
  TravelPay: { id: string; option: string };
  TravelDone: { id: string; option: string; method: 'card' | 'appo' | 'other'; ref: string; at: number };
  // AppO Travel · Hotels on the live booking API (Moon's handover 2026-12-01) — the search is Travel {tab:'hotels'}
  HotelResults: { q: import('../services/travel').HotelQuery };
  HotelRooms: { q: import('../services/travel').HotelQuery; code: string };
  HotelReview: { q: import('../services/travel').HotelQuery; code: string; bookingCode: string; name: string };
  HotelBooking: { conf: string; fresh?: boolean; charged?: number };
  HotelBookings: { tab?: 'hotels' | 'flights' } | undefined;
  // Flights on the travel API (`GET /travel/flights`, `POST /travel/book`) — the search is Travel {tab:'flights'}
  FlightResults: { from: string; to: string; date: string; travelers: number };
  FlightReview: { flight: import('../services/travel').Flight; date: string; travelers: number };
  FlightDone: {
    flight: import('../services/travel').Flight;
    date: string;
    travelers: number;
    ref: string;
    amount: number;
    currency: string;
    status?: string;
    xp?: number;
  };
  /** old ProfileDetailsActivity (Samilgo session); edit=true opens in edit mode */
  ProfileDetails: { edit?: boolean } | undefined;
  CardStatus: undefined;
  ForgotCardPin: undefined;
  PreAuth: { cardRef?: string } | undefined;
  TransactionLimit: undefined;
  OpenAccount: undefined;
  // portal money features
  Cash: { kind: 'cash-in' | 'cash-out' } | undefined;
  VisaDirect: undefined;
  Invoices: undefined;
  WhatsAppBanking: undefined;
  B2B: undefined;
  TwoFactor: undefined;
  // Add Money (Figma frames 37-43 / reference AddMoneyActivity)
  // Profile (Figma frames 64/65 + card screens / reference ProfileActivity1)
  Terms: undefined;
  Notifications: undefined;
  // QR & Barcode (Figma frames 66, 67, 40, 50-52 / reference PayActivity + PurchaseActivity)
  ScanQr: undefined;
  PayCode: { tab?: 'code' | 'nfc' } | undefined;
  /** Samilgo session: old PurchaseFragment — a scanned merchant QR already sorted by analyze_qrc_data */
  MerchantPay: { scanText: string; qr: import('../services/merchantPay').AnalyzedQr };
  /** Samilgo session: old QRUrlFragment — UnionPay "UPI_STANDARD" URL QR in the H5 checkout */
  MerchantPayWeb: { url: string };
  PayMerchant: {
    payload: string;
    merchantName: string;
    city?: string;
    mid?: string;
    tid?: string;
    presetAmount?: string;
  };
  PayReceipt: {
    amount: number;
    merchantName: string;
    mid?: string;
    tid?: string;
    cardNumber: string;
    /** coupon applied before paying */
    couponCode?: string;
    discount?: number;
    /** real points from POST /promotions/loyalty/earn (undefined = not awarded) */
    pointsEarned?: number;
  };
  // Add Card (Figma frame 56 + 40-42 / reference LinkCardActivity1) — link an existing bank card
  // or bank account (tokenized via /wa-pay/cards/link, /wa-pay/bank-accounts/link)
  AddCard: { kind?: 'card' | 'bank' } | undefined;
  // Transfer Money (Figma frames 44-52 / reference SendMoneyActivity)
  SendMoney: { prefillMobile?: string } | undefined;
  TransferAmount: {
    receiverName: string;
    receiverMobile?: string;
    receiverCardRef?: string;
    receiverMask?: string;
    receiverDetail?: string;
    /** the name came back from POST /advanced-banking/transfer/verify-recipient */
    verified?: boolean;
    /** Samilgo session (old-app Send Money): the receiver's cust_id + the chosen card's bin, from mobile_app_cust_enq */
    receiverCustId?: string;
    receiverBin?: string;
  };
  TransferReceipt: {
    digits: string;
    recipient: string;
    detail?: string;
    transactionId: string;
    date: string;
    notes?: string;
  };
};

export type RootStackParamList = {
  Auth: undefined;
  App: undefined;
};
