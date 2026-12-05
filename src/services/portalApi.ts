// services/portalApi.ts — the customer portal's API surface, one function per call the
// portal bundle (https://baas.appopay.com/customer_portal.js) makes. Paths, methods and
// request bodies are copied from that bundle so the app behaves exactly like the portal.
//
//   base `/api/v1` (+ `/api/v2/register`; sign-in is `/api/v1/auth/login` for both e-mail and
//   phone — the legacy `/api/login` is 404 on UAT since cleanup-uat-v7), JWT stored as `cp_token`,
//   errors `{ error }` with the HTTP status, lists sometimes wrapped ({ accounts: [...] }).

import { baas, BaasError, pickFirst } from '../api/baas';
import { countryByCode } from '../data/countries';
import { ENV } from '../config/env';

/* ------------------------------------------------------------------ types */

/** One row of GET /push/history/:user_id */
export interface PushHistoryItem {
  id?: string | number;
  title: string;
  body: string;
  notification_type?: string;
  data?: Record<string, unknown> | null;
  created_at?: string;
}

export interface PortalUser {
  id: string;
  email: string;
  phone?: string | null;
  full_name?: string | null;
  kyc_status?: string | null;
  kyc_reference?: string | null;
  created_at?: string;
  role: string;
}

export interface Account {
  id: string;
  user_id?: string;
  account_number: string;
  account_type: string; // savings | checking | …
  currency: string; // PEN | USD | …
  balance: string | number;
  available_balance?: string | number;
  status: string; // active | …
  iban?: string | null;
  swift?: string | null;
  created_at?: string;
}

/** GET /wa-pay/cards/{phone} → cards[] (tokenized external cards). */
export interface LinkedCard {
  id: string;
  scheme?: string; // visa | unionpay | mastercard
  network_provider?: string;
  card_last4?: string; // what the API actually returns
  last4?: string; // tolerated alias
  card_holder?: string;
  expiry_month?: string;
  expiry_year?: string;
  tokenized?: boolean;
  status?: string;
  created_at?: string;
}

/** GET /wa-pay/cards/{phone} → bank_accounts[]. */
export interface LinkedBankAccount {
  id: string;
  bank_name?: string;
  account_last4?: string; // what the API actually returns
  last4?: string; // tolerated alias
  account_holder?: string;
  account_type?: string;
  country?: string;
  tokenized?: boolean;
  status?: string;
}

/** GET /cards (UnionPay / AppO-issued cards). */
export interface Card {
  id: string;
  card_number_last4?: string;
  card_number?: string;
  last4?: string;
  card_holder?: string;
  card_type: string; // virtual | physical
  network: string; // unionpay | visa
  expiry_month?: string;
  expiry_year?: string;
  expiry?: string;
  status: string; // active | frozen | blocked | …
  spending_limit?: string | number;
  nfc_enabled?: boolean;
  online_payments_enabled?: boolean;
  created_at?: string;
}

/** GET /visa-issuing/cards/{userId} → cards, normalised like the portal's `Ca()`. */
export interface VisaCard {
  id: string;
  card_number?: string;
  masked_number?: string;
  last4?: string;
  expiry?: string; // MM/YY
  cvv?: string;
  cardholder_name?: string;
  balance?: string | number;
  currency?: string;
  status?: string;
  created_at?: string;
  raw?: any;
}

export interface Transaction {
  id: string;
  account_id?: string | null;
  card_id?: string | null;
  type: string; // deposit | withdrawal | transfer | payment | …
  amount: string | number;
  fee?: string | number;
  balance_after?: string | number;
  description?: string | null;
  counterparty_account?: string | null;
  counterparty_name?: string | null;
  channel?: string | null;
  status: string; // completed | pending | failed
  reference?: string;
  created_at: string;
  currency?: string;
}

export interface Loyalty {
  user_id: string;
  tier: string;
  tier_label: string;
  points_balance: number;
  points_earned: number;
  points_redeemed: number;
  multiplier: number;
  next_tier?: string | null;
  points_to_next_tier?: number;
  redeem_value?: string;
  transactions?: any[];
}

export interface Wallet {
  code: string;
  name: string;
  nfc?: boolean;
  wearable?: boolean;
  qr?: boolean;
  online?: boolean;
  networks?: string[];
  status?: string;
  bound_at?: string;
}

export interface CardPricing {
  card_type: string; // Virtual Card | Physical Card | Gift Card | Prepaid Card
  issuance_fee: string;
  monthly_fee: string;
  actual_fee: string;
  is_free: boolean;
  free_reason?: string | null;
}

export interface Country {
  code: string;
  name: string;
}

/** "PA" → 🇵🇦 (regional-indicator pair) */
function flagEmoji(code: string): string {
  return /^[A-Za-z]{2}$/.test(code)
    ? String.fromCodePoint(...code.toUpperCase().split('').map(ch => 0x1f1e6 + ch.charCodeAt(0) - 65))
    : '';
}

/**
 * The countries that have partner banks, in the order the server lists them (Panama first),
 * labelled like the old /available-countries did ("🇵🇦 Panama").
 */
export function countriesOf(list: Institution[]): Country[] {
  const codes = [...new Set(list.map(i => (i.country || '').toUpperCase()).filter(Boolean))];
  return codes.map(code => ({ code, name: `${flagEmoji(code)} ${countryByCode(code)?.name ?? code}`.trim() }));
}

export interface Institution {
  code: string;
  name: string;
  license?: string;
  currency?: string;
  country?: string;
}

export interface Invoice {
  id: string;
  invoice_number?: string;
  amount: string | number;
  currency?: string;
  status: string;
  description?: string;
  due_date?: string;
  created_at?: string;
}

export interface QrCode {
  id: string;
  qr_type?: string;
  qr_data?: string;
  qr_string?: string;
  linked_method?: string;
  account_id?: string | null;
  card_id?: string | null;
  amount?: string | number | null;
  status?: string;
  created_at?: string;
}

export interface Offer {
  id: string;
  name: string;
  type?: string;
  offer_type?: string;
  value?: string;
  description?: string;
  merchant_name?: string | null;
  merchant_id?: string | null;
  city?: string | null;
  country_code?: string | null;
  min_amount?: string;
  max_discount?: string;
  status?: string;
  start_date?: string;
  end_date?: string | null;
  code?: string;
  funded_by?: string | null;
  used?: number;
  used_count?: number;
  max_uses?: number;
  /** portal card/table fields */
  redemptions?: number | string;
  redeemed?: number | string;
  uses?: number | string;
  qr_code?: string;
  summary?: string | null;
  budget?: string | number;
  total_volume?: string | number;
  valid_until?: string | null;
}

/** one row of an offer list's "Recent … transactions" */
export interface OfferTxn {
  id?: string;
  merchant?: string;
  city?: string;
  amount?: number | string;
  currency?: string;
  status?: string;
  date?: string;
  orderId?: string;
}

/* ------------------------------------------------------------- signup types
   Sept-22 Mobile App handoff. Registration is mobile-only, so every signup call carries this. */
const MOB = { 'x-api-channel': 'mob' } as const;

/** Headers for signup `send-otp` / `verify-otp` — the only two calls behind the API-key gate (v7 doc;
 *  probed 2026-10-04: enforced on **prod** as well as UAT, `401 "API key or Bearer token required"`).
 *  `ENV.BAAS_API_KEY` is empty until Moe supplies one, in which case the header is simply omitted and
 *  the server's own 401 reaches the screen. */
const OTP_GATE = (): Record<string, string> =>
  ENV.BAAS_API_KEY ? { ...MOB, 'x-api-key': ENV.BAAS_API_KEY } : { ...MOB };

export interface SignupCheckPhone {
  success?: boolean;
  exists?: boolean;
  next_step?: string; // 'send_otp' when exists is false
  redirect?: string; // 'login' when exists is true
  kyc_status?: string;
  message?: string;
}

export interface SignupCreatePin {
  phone: string;
  country_code: string;
  pin: string;
  confirm_pin: string;
  full_name?: string;
  email?: string;
  dob?: string;
  national_id?: string;
  gender?: string;
  marital_status?: string;
  address?: string;
  country?: string;
  name_on_card?: string;
  is_pep?: boolean;
  identity_type?: string;
  device_no?: string;
}

/** create-pin response — the same token pair as /auth/login, plus the Samilgo (SEM) linkage
 *  that BaaS establishes on our behalf. `samilgo_*` may be null when the switch is unreachable
 *  on UAT; per the handoff the API continues rather than hanging. */
export interface SignupSession {
  success?: boolean;
  user_id?: string;
  samilgo_customer_id?: string | null;
  samilgo_status?: string | null;
  samilgo_tokens?: any;
  token?: string;
  refresh_token?: string;
  expires_in?: number;
  next_step?: string;
  error?: string;
  redirect?: string;
}

/** `POST /signup/login-sync` — the BaaS sign-in for mobile + 6-digit PIN (doc v5.0 §"Login").
 *  Per the doc it also migrates an old Samilgo customer, rebinds the device and syncs
 *  accounts/cards/balance, reporting what it moved in `synced`. Only read when
 *  `ENV.USE_BAAS_AUTH` is true — see `services/authBackend.ts`. */
export interface SignupLoginSync extends SignupSession {
  user?: PortalUser;
  synced?: { accounts?: number; cards?: number; balance?: number | string } | null;
  message?: string;
}

export interface SignupKycStatus {
  success?: boolean;
  /** v5.0 / live prod 2026-09-24 sent `kyc_status`; the v7 doc prints `status`. Read both. */
  kyc_status?: 'verified' | 'pending' | 'declined' | string;
  status?: 'verified' | 'pending' | 'declined' | string;
  kyc_data?: {
    full_name?: string;
    date_of_birth?: string;
    document_number?: string;
    nationality?: string;
    gender?: string;
    face_match?: any;
    liveness?: any;
    aml?: any;
    ip_analysis?: any;
  };
  error?: string;
}

export interface SignupCardProduct {
  product_id: string;
  subproduct_id: string;
  subproduct_name?: string;
  bin?: string;
  bin_name?: string;
  card_type?: string;
  card_issuance_type?: string;
  max_wallet?: string | number;
  reloadable?: boolean | string;
  status?: string;
}

/** request-card response. **`cvv2` is shown once — display it and never persist it.** */
export interface SignupIssuedCard {
  card_ref_num?: string;
  masked_number?: string;
  /** the v7 doc's name for the same thing (`"622964******3663"`) */
  mask_card_num?: string;
  card_status?: string; // '005' = InActive, must be activated separately (v7 prints "InActive")
  card_status_desc?: string;
  product_name?: string;
  cvv2?: string;
  exp_date?: string;
  icvv?: string;
}

/** GET /marketing/gift-cards — "list purchased gift cards, balance, link new card". */
export interface GiftCard {
  id?: string;
  card_number?: string;
  cardNumber?: string;
  last4?: string;
  network?: string; // UnionPay (BIN 62) | Visa (BIN 4)
  balance?: number | string;
  currency?: string;
  status?: string;
  loads_used?: number;
  created_at?: string;
  expires_at?: string;
}

/** GET /marketing/referral/stats. UAT answers camelCase and carries **no referral code**:
 *  `{ success, totalReferrals, totalReward, activeReferrals }` — the snake_case / `code` fields are
 *  what the spec describes, kept here so the screen works once the backend issues them. */
export interface ReferralStats {
  code?: string;
  referral_code?: string;
  link?: string;
  totalReferrals?: number;
  activeReferrals?: number;
  totalReward?: number | string;
  total_referrals?: number;
  referrals?: number;
  pending?: number;
  completed?: number;
  total_earned?: number | string;
  currency?: string;
  reward_per_referral?: number | string;
}

/** raw /marketing/{offers|cashback-offers|coupons} response — the portal reads all of it */
export interface OfferList {
  success?: boolean;
  offers?: Offer[];
  coupons?: Offer[];
  transactions?: OfferTxn[];
  count?: number;
}

/* ---------------------------------------------------------------- helpers */

/** portal `na(e, key)`: bare list or `{ [key]: [...] }`. */
export function list<T = any>(d: any, key: string): T[] {
  if (Array.isArray(d)) return d as T[];
  if (d && Array.isArray(d[key])) return d[key] as T[];
  return [];
}

function pick(o: any, keys: string[]) {
  for (const k of keys) {
    const v = o?.[k];
    if (v != null && v !== '') return v;
  }
  return undefined;
}

/** portal `Ca()` — tolerate the many spellings the Visa issuer returns. */
export function normaliseVisaCard(e: any): VisaCard {
  const t = e ?? {};
  const number = pick(t, ['card_number', 'cardNumber', 'pan', 'full_pan', 'number']);
  const masked = pick(t, ['masked_number', 'maskedNumber', 'masked_pan', 'maskedPan', 'masked_card_number']);
  const last4 = pick(t, ['last4', 'last_four', 'lastFour', 'last_4']);
  const mm = pick(t, ['expiry_month', 'expiryMonth', 'exp_month', 'expMonth']);
  const yy = pick(t, ['expiry_year', 'expiryYear', 'exp_year', 'expYear']);
  let expiry = pick(t, ['expiry', 'expiry_date', 'expiryDate', 'expiration', 'exp']);
  if (!expiry && mm != null && yy != null) expiry = `${String(mm).padStart(2, '0')}/${String(yy).slice(-2)}`;
  const l4 = last4 ?? (number ? String(number).slice(-4) : masked ? String(masked).slice(-4) : undefined);
  return {
    id: String(pick(t, ['id', 'card_id', 'cardId', 'uuid']) ?? ''),
    card_number: number != null ? String(number) : undefined,
    masked_number: masked ?? (l4 ? `**** **** **** ${l4}` : undefined),
    last4: l4 != null ? String(l4) : undefined,
    expiry,
    cvv: pick(t, ['cvv', 'cvc', 'cvv2']),
    cardholder_name: pick(t, ['cardholder_name', 'cardholderName', 'card_holder', 'cardHolder', 'holder_name', 'name']),
    balance: pick(t, ['balance', 'available_balance', 'availableBalance', 'current_balance']),
    currency: pick(t, ['currency', 'currency_code', 'currencyCode']),
    status: pick(t, ['status', 'state', 'card_status', 'cardStatus']),
    created_at: pick(t, ['created_at', 'createdAt']),
    raw: t,
  };
}

export function cardLast4(c: Card): string {
  return c.card_number_last4 || c.last4 || (c.card_number || '').replace(/\D/g, '').slice(-4) || '••••';
}

export function cardExpiry(c: Card): string {
  if (c.expiry) return c.expiry;
  if (c.expiry_month && c.expiry_year) return `${String(c.expiry_month).padStart(2, '0')}/${String(c.expiry_year).slice(-2)}`;
  return '--/--';
}

const VISA = '/api/v1/visa-issuing';

/* ---------------------------------------------------------------- calls */

export const portal = {
  /* auth */
  /** Sign in with e-mail — POST /api/v1/auth/login { email, password }. The legacy `/api/login`
   *  route is gone from UAT since the `cleanup-uat-v7` image (404 "Cannot POST /api/login",
   *  2026-09-23); the Sept-22 handoff §7 names this route for e-mail sign-in. */
  login: (email: string, password: string) =>
    baas.post<{ success?: boolean; token: string; refresh_token?: string; expires_in?: number; user: PortalUser }>(
      '/api/v1/auth/login',
      { email, password },
    ),
  /**
   * Sign in with a mobile number — POST /api/v1/auth/login { phone, password }.
   * `phone` is digits only with the country code and no "+" (50763516303); "+507…" or the
   * local number alone come back 401 "Invalid credentials".
   */
  /** `refresh_token` + `expires_in` (access 7 days, refresh 30) — see `refreshSession` in api/baas.ts. */
  loginWithPhone: (phone: string, password: string) =>
    baas.post<{ success?: boolean; token: string; refresh_token?: string; expires_in?: number; user: PortalUser }>(
      '/api/v1/auth/login',
      { phone, password },
    ),
  register: (body: Record<string, any>) =>
    baas.post<{ success?: boolean; token: string; user: PortalUser }>('/api/v2/register', body),
  me: () => baas.get<PortalUser>('/api/v1/me'),

  /* ---------------------------------------------------------------- signup
     The Sept-22 Mobile App handoff replaces the old SEM signup entirely: every step is a BaaS
     endpoint under /api/v1/signup/*, and BaaS talks to Samilgo (the SEM switch) internally —
     `create-pin` returns `samilgo_customer_id` / `samilgo_tokens`. The app never calls SEM for
     signup, so there is no cust_id to fetch and no device binding to deal with.

     Registration is mobile-only: every call carries `x-api-channel: mob`.
     Flow: check-phone → send-otp → verify-otp → create-pin → kyc-session → kyc-status →
           card-product → request-card                                                        */
  signup: {
    checkPhone: (phone: string, country_code: string) =>
      baas.post<SignupCheckPhone>('/api/v1/signup/check-phone', { phone, country_code }, MOB),
    /** OTP is delivered over **WhatsApp**, not SMS — the screen copy must say so. */
    sendOtp: (phone: string, country_code: string) =>
      baas.post<{ success?: boolean; message?: string; channel?: string; expires_in?: string; error?: string; retry_in_minutes?: number }>(
        '/api/v1/signup/send-otp',
        { phone, country_code },
        OTP_GATE(),
      ),
    verifyOtp: (phone: string, country_code: string, otp: string) =>
      baas.post<{ success?: boolean; message?: string; error?: string }>(
        '/api/v1/signup/verify-otp',
        { phone, country_code, otp },
        OTP_GATE(),
      ),
    /** Creates the customer and returns the session — same token shape as /auth/login. */
    createPin: (body: SignupCreatePin) => baas.post<SignupSession>('/api/v1/signup/create-pin', body, MOB),
    /** Sign in with mobile + 6-digit PIN. `phone` is the **bare local number** and `country_code`
     *  carries the plus — the pair is part of the lookup, a concatenated "+923002522885" answers
     *  404 "Customer not found". Only used when `ENV.USE_BAAS_AUTH` is true. */
    loginSync: (body: { phone: string; country_code: string; pin: string; device_no?: string }) =>
      baas.post<SignupLoginSync>('/api/v1/signup/login-sync', body, MOB),
    /* Forgot PIN & Device Rebinding API v2.0 (Moe, 2026-09-25): BaaS wraps Samilgo. The OTP is a
     * Samilgo **Twilio SMS** (not WhatsApp) — Samilgo sends and verifies it; BaaS then resets the
     * PIN / swaps the device on Samilgo AND in its own DB. `device_no` is the same UUID as
     * create-pin. validate → 404 {error:"Customer not found"}; verify-otp → 400 {error:"Invalid or
     * expired OTP"}; reset/execute answer { success, message, samilgo_status }. */
    forgotPin: {
      validate: (phone: string, country_code: string) =>
        baas.post<{ success?: boolean; exists?: boolean; message?: string; error?: string }>('/api/v1/signup/forgot-pin/validate', { phone, country_code }, MOB),
      sendOtp: (phone: string, country_code: string) =>
        baas.post<{ success?: boolean; message?: string; phone?: string; channel?: string; expires_in?: string; error?: string }>('/api/v1/signup/forgot-pin/send-otp', { phone, country_code }, MOB),
      verifyOtp: (phone: string, country_code: string, otp: string) =>
        baas.post<{ success?: boolean; message?: string; error?: string }>('/api/v1/signup/forgot-pin/verify-otp', { phone, country_code, otp }, MOB),
      reset: (body: { phone: string; country_code: string; new_pin: string; confirm_pin: string; device_no: string }) =>
        baas.post<{ success?: boolean; message?: string; samilgo_status?: string; error?: string }>('/api/v1/signup/forgot-pin/reset', body, MOB),
    },
    rebind: {
      validate: (phone: string, country_code: string) =>
        baas.post<{ success?: boolean; exists?: boolean; message?: string; error?: string }>('/api/v1/signup/rebind/validate', { phone, country_code }, MOB),
      sendOtp: (phone: string, country_code: string) =>
        baas.post<{ success?: boolean; message?: string; phone?: string; channel?: string; expires_in?: string; error?: string }>('/api/v1/signup/rebind/send-otp', { phone, country_code }, MOB),
      verifyOtp: (phone: string, country_code: string, otp: string) =>
        baas.post<{ success?: boolean; message?: string; error?: string }>('/api/v1/signup/rebind/verify-otp', { phone, country_code, otp }, MOB),
      /** step 4 — BaaS swaps the device on Samilgo and in its own DB */
      execute: (body: { phone: string; country_code: string; device_no: string }) =>
        baas.post<{ success?: boolean; message?: string; samilgo_status?: string; error?: string }>('/api/v1/signup/rebind/execute', body, MOB),
    },
    /* Old Samilgo-only customer → Super App. Restored 2026-09-30 (user: "migration bhi waisy chalao
     * login per check karwao phir login karo") after being deleted on 09-29, when the app briefly ran
     * auth on the switch directly and there was nothing to migrate *to*. Bodies are Moe's own table
     * (2026-09-27) and were proved live on `+91 7782801780`. The OTP is a Samilgo **SMS**. The `pin`
     * on `execute` is the **NEW** PIN the customer picks, not their old app one. */
    migrate: {
      check: (phone: string, country_code: string) =>
        baas.post<{
          success?: boolean;
          exists?: boolean;
          can_migrate?: boolean;
          already_migrated?: boolean;
          customer_name?: string | null;
          message?: string;
          redirect?: string;
          error?: string;
        }>('/api/v1/signup/migrate/check', { phone, country_code }, MOB),
      sendOtp: (phone: string, country_code: string) =>
        baas.post<{ success?: boolean; message?: string; channel?: string; expires_in?: string; error?: string }>(
          '/api/v1/signup/migrate/send-otp',
          { phone, country_code },
          MOB,
        ),
      verifyOtp: (phone: string, country_code: string, otp: string) =>
        baas.post<{ success?: boolean; message?: string; error?: string }>(
          '/api/v1/signup/migrate/verify-otp',
          { phone, country_code, otp },
          MOB,
        ),
      /** Validates in Samilgo → rebinds the device (old one deactivated) → creates the BaaS user. */
      execute: (body: { phone: string; country_code: string; pin: string; device_no: string }) =>
        baas.post<SignupLoginSync>('/api/v1/signup/migrate/execute', body, MOB),
    },
    kycSession: () =>
      baas.get<{ success?: boolean; session_id?: string; session_url?: string; session_token?: string; status?: string; instructions?: string }>(
        '/api/v1/signup/kyc-session',
        undefined,
        MOB,
      ),
    kycStatus: () => baas.get<SignupKycStatus>('/api/v1/signup/kyc-status', undefined, MOB),
    cardProducts: () =>
      baas.get<{ success?: boolean; card_products?: SignupCardProduct[] }>('/api/v1/signup/card-product', undefined, MOB)
        .then(r => r?.card_products ?? []),
    /** 403 if KYC is not verified. `cvv2` is shown **once** — never persist it. */
    requestCard: (product_id: string, subproduct_id: string) =>
      baas.post<{ success?: boolean; card?: SignupIssuedCard; message?: string; error?: string } & Partial<SignupIssuedCard>>(
        '/api/v1/signup/request-card',
        { product_id, subproduct_id },
        MOB,
      ),
  },

  twoFactor: {
    status: (token?: string) =>
      baas.get<{ enabled: boolean; message?: string }>('/api/v1/2fa/status', undefined, token ? { Authorization: `Bearer ${token}` } : undefined),
    enable: () => baas.post<{ enabled?: boolean; secret?: string; qr?: string; otpauth_url?: string; backup_codes?: string[] }>('/api/v1/2fa/enable', {}),
    verify: (token: string) => baas.post<{ verified: boolean; error?: string }>('/api/v1/2fa/verify', { token }),
    disable: (token: string) => baas.post<{ disabled?: boolean; success?: boolean }>('/api/v1/2fa/disable', { token }),
    checkDevice: (email: string, device_id: string) =>
      baas.post<{ needs_2fa: boolean; trusted?: boolean }>('/api/v1/2fa/check-device', { email, device_id }, { Authorization: '' }),
    loginVerify: (body: { email: string; token?: string; backup_code?: string }) =>
      baas.post<{ verified: boolean; error?: string }>('/api/v1/2fa/login-verify', body, { Authorization: '' }),
    trustDevice: (device_id: string, token?: string) =>
      baas.post<{ trusted?: boolean }>('/api/v1/2fa/trust-device', { device_id }, token ? { Authorization: `Bearer ${token}` } : undefined),
  },

  /* accounts + money */
  accounts: () => baas.get('/api/v1/accounts').then(d => list<Account>(d, 'accounts')),
  transactions: () => baas.get('/api/v1/transactions').then(d => list<Transaction>(d, 'transactions')),
  /**
   * Every partner bank with its `country` — GET /api/v1/institutions (58 banks in 10 countries on
   * UAT). This replaced GET /available-countries, which now 404s; derive the country list with
   * `countriesOf()`.
   */
  allInstitutions: () => baas.get<any>('/api/v1/institutions').then(d => (d?.institutions ?? []) as Institution[]),
  institutions: (country: string) =>
    baas.get<any>(`/api/v1/institutions/${country}`).then(d => (d?.institutions ?? []) as Institution[]),
  openAccount: (institution: string, account_type: string, initial_deposit: number) =>
    baas.post<any>(`/api/v1/institutions/${institution}/open-account`, { account_type, initial_deposit }),
  transfer: (to: string, amount: number, description?: string) =>
    baas.post<any>('/api/v1/transfer', { to, amount, description }),

  /* Transfer, the 3-step advanced-banking flow from the Transaction Flows guide. The guide names
     the body key `recipient`, but UAT answers 400 "Missing recipient email or phone" for that and
     only accepts **`to`** — both are sent so either server shape works. Step 2 returns
     `{ step, verified, recipient: { name, email, kyc_status }, recipient_account, sender, message }`. */
  verifyRecipient: (to: string) =>
    baas.post<{
      verified?: boolean;
      valid?: boolean;
      recipient?: { name?: string; email?: string; kyc_status?: string };
      recipient_name?: string;
      message?: string;
      error?: string;
    }>('/api/v1/advanced-banking/transfer/verify-recipient', { to, recipient: to }),

  /** Step 4 — sends the transfer OTP. */
  transferRequestOtp: (to: string, amount: number, description?: string) =>
    baas.post<{ otp_sent?: boolean; message?: string; error?: string }>(
      '/api/v1/advanced-banking/transfer/request-otp',
      { to, recipient: to, amount, description },
    ),

  /** Step 5 — verifies the OTP *and* performs the transfer. */
  transferConfirm: (otp: string, to: string, amount: number, description?: string) =>
    baas.post<any>('/api/v1/advanced-banking/transfer/confirm', { otp, to, recipient: to, amount, description }),

  advancedBanking: {
    initiate: (method: string) => baas.get<any>(`/api/v1/advanced-banking/${method}/initiate`),
    validateAccount: (method: string, body: Record<string, any>) =>
      baas.post<any>(`/api/v1/advanced-banking/${method}/validate-account`, body),
    requestOtp: (method: string, body: Record<string, any>) =>
      baas.post<any>(`/api/v1/advanced-banking/${method}/request-otp`, body),
    confirm: (method: string, body: Record<string, any>) => baas.post<any>(`/api/v1/advanced-banking/${method}/confirm`, body),
  },

  /* cards (UnionPay / AppO issued) */
  cards: () => baas.get('/api/v1/cards').then(d => list<Card>(d, 'cards')),
  cardPricing: () => baas.get<any>('/api/v1/cards/pricing').then(d => (d?.pricing ?? []) as CardPricing[]),
  requestCard: (card_type: 'virtual' | 'physical', network: 'unionpay' | 'visa' = 'unionpay') =>
    baas.post<any>('/api/v1/cards/request', { card_type, network }),
  /** portal `Ga`: freeze / unfreeze. */
  setCardStatus: (id: string, status: 'active' | 'frozen' | 'blocked') => baas.patch<any>(`/api/v1/cards/${id}`, { status }),
  /** PATCH /cards/{id} — spending limit and card controls (the fields GET /cards returns). */
  updateCard: (id: string, body: { spending_limit?: number | null; nfc_enabled?: boolean; online_payments_enabled?: boolean; international_enabled?: boolean; notifications_enabled?: boolean }) =>
    baas.patch<any>(`/api/v1/cards/${id}`, body),

  /* Visa issuing */
  visa: {
    cards: async (userId: string): Promise<VisaCard[]> => {
      const d = await baas.get<any>(`${VISA}/cards/${userId}`);
      const cards = (d?.cards ?? []).map(normaliseVisaCard);
      return Promise.all(
        cards.map(async (c: VisaCard) => {
          if (c.balance != null || !c.id) return c;
          try {
            const b = await baas.get<any>(`${VISA}/cards/${c.id}/balance`);
            if (b?.balance != null) return { ...c, balance: b.balance, currency: c.currency ?? b.currency };
          } catch {
            /* balance optional */
          }
          return c;
        }),
      );
    },
    card: async (id: string): Promise<VisaCard | undefined> => {
      const d = await baas.get<any>(`${VISA}/card/${id}`);
      const t = d?.card ?? (d?.id || d?.card_number || d?.cardNumber ? d : undefined);
      return t ? normaliseVisaCard(t) : undefined;
    },
    /** Issuing spec: card program (BIN) + cardholder name + currency (USD / PEN / BRL). */
    create: (userId: string, cardholderName: string, cardProgram: string = 'virtual_prepaid', currency: string = 'USD') =>
      baas.post<any>(`${VISA}/cards/create`, { userId, cardholderName, cardProgram, currency }),
    /** The issuing spec's "Block Card — button to block card with reason input". */
    block: (id: string, reason?: string) => baas.post<any>(`${VISA}/cards/${id}/block`, reason ? { reason } : {}),
    unblock: (id: string) => baas.post<any>(`${VISA}/cards/${id}/unblock`, {}),
    setPin: (id: string, pin: string) => baas.post<any>(`${VISA}/cards/${id}/pin`, { pin }),
    activate: (id: string) => baas.post<any>(`${VISA}/cards/${id}/activate`, {}),
    fund: (id: string, body: Record<string, any>) => baas.post<any>(`${VISA}/cards/${id}/fund`, body),
    balance: (id: string) => baas.get<any>(`${VISA}/cards/${id}/balance`),
  },
  visaEligibility: (body: Record<string, any>) => baas.post<any>('/api/v1/visa/eligibility/check', body),
  visaAftPayIn: (body: Record<string, any>) => baas.post<any>('/api/v1/visa/aft/payin', body),

  /* QR */
  qrGenerate: (amount: number, currency: string, type = 'dynamic') =>
    baas.post<any>('/api/v1/qr/generate', { amount, currency, type }).then(d => ({
      ...d,
      qr: pickFirst<string>(d, 'qr_string', 'qrCode', 'qr_code', 'qr_data') || '',
    })),
  qrCodes: () => baas.get('/api/v1/qr-codes').then(d => list<QrCode>(d, 'qr_codes')),
  createQrCode: (body: Record<string, any>) => baas.post<any>('/api/v1/qr-codes', body),

  /* wallets */
  wallets: () => baas.get('/api/v1/wallets').then(d => list<Wallet>(d, 'wallets')),
  supportedWallets: () => baas.get<any>('/api/v1/wallets/supported').then(d => (d?.wallets ?? []) as Wallet[]),
  bindWallet: (code: string) => baas.post<any>('/api/v1/wallets/bind', { code }),

  /* invoices */
  invoices: () => baas.get<any>('/api/v1/invoices').then(d => (d?.invoices ?? []) as Invoice[]),
  createInvoice: (body: Record<string, any>) => baas.post<any>('/api/v1/invoices', body),
  payInvoice: (id: string) => baas.post<any>(`/api/v1/invoices/${id}/pay`, {}),

  /* marketing */
  marketing: {
    // raw responses, like the portal: it needs `success`, the list and `transactions`.
    // (the portal has no /marketing/discounts call — discounts are /offers minus cashback + coupons)
    cashbackOffers: () => baas.get<OfferList>('/api/v1/marketing/cashback-offers'),
    coupons: () => baas.get<OfferList>('/api/v1/marketing/coupons'),
    offers: () => baas.get<OfferList>('/api/v1/marketing/offers'),
    loyalty: () => baas.get<any>('/api/v1/marketing/loyalty').then(d => d?.loyalty ?? d),
    /** the customer's own loyalty: Moe's GET /loyalty/balance (Nov 2026), else the older per-user marketing route */
    userLoyalty: (userId: string) =>
      baas
        .get<any>('/api/v1/loyalty/balance')
        .then(d => (d?.loyalty ?? d) as Loyalty)
        .catch(() => baas.get<any>(`/api/v1/marketing/loyalty/user/${userId}`).then(d => (d?.loyalty ?? d) as Loyalty)),
    activateOffer: (id: string) => baas.post<any>(`/api/v1/marketing/offers/${id}/activate`, {}),
    /** the portal's Offers tab management (New offer · Pause · Delete) */
    createOffer: (body: {
      offer_type: string;
      name: string;
      merchant_name: string;
      budget: number;
      duration_days: number;
      summary: string;
      notes?: string;
    }) => baas.post<any>('/api/v1/marketing/offers', body),
    updateOffer: (id: string, body: Record<string, any>) => baas.put<any>(`/api/v1/marketing/offers/${encodeURIComponent(id)}`, body),
    deleteOffer: (id: string) => baas.delete<any>(`/api/v1/marketing/offers/${encodeURIComponent(id)}`),
    /** the portal sends the points as a string */
    redeem: (points: number) => baas.post<any>('/api/v1/marketing/loyalty/redeem', { points: String(points) }),

    /* Marketing_Instructions §5.1 "Customer Portal Screens" — Gift Cards, Referral, Cashback
       History. All three are live on UAT (unlike the offer lists, which come back empty). */
    giftCards: () =>
      baas.get<any>('/api/v1/marketing/gift-cards').then(d => {
        for (const k of ['gift_cards', 'giftCards', 'cards', 'data']) {
          const v = list<GiftCard>(d, k);
          if (v.length) return v;
        }
        return Array.isArray(d) ? (d as GiftCard[]) : [];
      }),
    linkGiftCard: (card_number: string, pin: string) =>
      baas.post<any>('/api/v1/marketing/gift-cards/link', { card_number, pin }),
    referralStats: () => baas.get<ReferralStats>('/api/v1/marketing/referral/stats'),
    /** Transactions that had cashback / a discount / points applied — the Cashback History list. */
    marketingTxns: () => baas.get<any>('/api/v1/marketing/transactions').then(d => list<OfferTxn>(d, 'transactions')),
  },
  /** AppO merchant marketplace items (GET /marketing/marketplace) and, when the storefront
   *  service is up, the product catalogue with images (GET /marketplace/products). */
  marketplace: {
    products: () => baas.get<any>('/api/v1/marketplace/products').then(d => list<any>(d, 'products')),
    categories: () => baas.get<any>('/api/v1/marketplace/categories').then(d => list<any>(d, 'categories')),
    items: () => baas.get<any>('/api/v1/marketing/marketplace').then(d => list<any>(d, 'products')),
  },

  promotions: {
    all: (country: string) => baas.get<any>(`/api/v1/promotions/all/${country}`),
    /**
     * POST /promotions/coupons/validate { code } → { success, valid, coupon } — the body key is
     * `code` (`coupon_code` is rejected with 400 "Coupon code required"). An unknown code answers
     * 200 { success: false, valid: false, error }, which the client raises as an error.
     */
    validateCoupon: (code: string, amount?: number) =>
      baas.post<{ success?: boolean; valid?: boolean; coupon?: Offer; discount?: number | string; final_amount?: number | string; error?: string }>(
        '/api/v1/promotions/coupons/validate',
        amount != null ? { code, amount } : { code },
      ),
    /** POST /promotions/loyalty/earn — award points for a completed payment (called only after success). */
    earnLoyalty: (body: { merchant_id: string; amount: number; user_id: string }) =>
      baas.post<{ status?: string; points?: number | string; amount?: number | string }>('/api/v1/promotions/loyalty/earn', body),
  },

  /** Linked (tokenized) bank cards and bank accounts — Mobile API changes report, sections 4–5.
   *  Keyed by the customer's phone as bare digits with the country code (50763516303). */
  linked: {
    list: async (phone: string): Promise<{ cards: LinkedCard[]; bank_accounts: LinkedBankAccount[] }> => {
      const d: any = await baas.get<any>(`/api/v1/wa-pay/cards/${encodeURIComponent(phone)}`);
      return { cards: list<LinkedCard>(d, 'cards'), bank_accounts: Array.isArray(d?.bank_accounts) ? d.bank_accounts : [] };
    },
    linkCard: (body: { phone: string; card_number: string; card_holder: string; expiry_month: string; expiry_year: string; cvv: string }) =>
      baas.post<{ success?: boolean; card_id?: string; scheme?: string; last4?: string; tokenized?: boolean; error?: string }>('/api/v1/wa-pay/cards/link', body),
    unlinkCard: (id: string) => baas.post<any>(`/api/v1/wa-pay/cards/${encodeURIComponent(id)}/unlink`, {}),
    linkBank: (body: { phone: string; bank_name: string; account_number: string; account_holder: string; account_type: string; country: string }) =>
      baas.post<{ success?: boolean; bank_id?: string; bank_name?: string; account_last4?: string; last4?: string; tokenized?: boolean; error?: string }>(
        '/api/v1/wa-pay/bank-accounts/link',
        body,
      ),
    unlinkBank: (id: string) => baas.post<any>(`/api/v1/wa-pay/bank-accounts/${encodeURIComponent(id)}/unlink`, {}),
  },

  push: {
    /** POST /push/register (Push Notification API v1.0, 2026-09-23) — after login and on every
     *  token refresh. Replaces the older /marketing/push/register. */
    register: (body: { user_id: string; fcm_token: string; device_type: 'android' | 'ios'; app_version: string }) =>
      baas.post<{ success?: boolean; message?: string; error?: string }>('/api/v1/push/register', body),
    /** GET /push/history/:user_id — the customer's last 50 notifications. */
    history: (userId: string) =>
      baas
        .get<{ success?: boolean; notifications?: PushHistoryItem[] }>(`/api/v1/push/history/${encodeURIComponent(userId)}`)
        .then(r => r?.notifications ?? []),
  },

  /* B2B */
  b2b: {
    cardAcquiring: () => baas.get<any>('/api/v1/b2b/card-acquiring').then(d => d?.acquisitions ?? []),
    createCardAcquiring: (body: Record<string, any>) => baas.post<any>('/api/v1/b2b/card-acquiring', body),
    payouts: () => baas.get<any>('/api/v1/b2b/payouts').then(d => d?.payouts ?? []),
    createPayout: (body: Record<string, any>) => baas.post<any>('/api/v1/b2b/payout', body),
    virtualCards: () => baas.get<any>('/api/v1/b2b/virtual-cards').then(d => d?.cards ?? []),
    createVirtualCard: () => baas.post<any>('/api/v1/b2b/virtual-cards', {}),
    setVirtualCardStatus: (id: string, status: string) => baas.patch<any>(`/api/v1/b2b/virtual-cards/${id}`, { status }),
    borderTrades: () => baas.get<any>('/api/v1/b2b/border-trades').then(d => d?.trades ?? []),
    createBorderTrade: (body: Record<string, any>) => baas.post<any>('/api/v1/b2b/border-trade', body),
  },

  /* WhatsApp banking */
  whatsapp: {
    balance: () => baas.post<any>('/api/v1/whatsapp/balance', {}),
    paymentLink: (body: Record<string, any>) => baas.post<any>('/api/v1/whatsapp/payment-link', body),
    billPay: (body: Record<string, any>) => baas.post<any>('/api/v1/whatsapp/bill-pay', body),
    transfer: (body: Record<string, any>) => baas.post<any>('/api/v1/whatsapp/transfer', body),
  },
};

export { BaasError };

/* ------------------------------------------------------------ QR scan & pay */

/** Parse a scanned QR: POST /appo-qr/parse + /appo-qr/validate { qrCode } (the routes UAT
 *  serves; the documented /appo-qr/scan is tried first). Result is flattened to the merchant
 *  field names utils/emvQr.merchantFromResponse understands. */
export async function qrParse(qr: string): Promise<Record<string, any>> {
  let parsed: any;
  try {
    parsed = await baas.post<any>('/api/v1/appo-qr/scan', { qr_string: qr });
  } catch (e) {
    if (!(e instanceof BaasError && e.status === 404)) throw e;
    const [p, v] = await Promise.all([
      baas.post<any>('/api/v1/appo-qr/parse', { qrCode: qr }),
      baas.post<any>('/api/v1/appo-qr/validate', { qrCode: qr }).catch(() => null),
    ]);
    if (v && v.valid === false) throw new BaasError('This QR code is not valid.', 400);
    parsed = { ...p, ...(p?.parsed || {}), serviceType: v?.serviceType };
  }
  const m = parsed?.merchant && typeof parsed.merchant === 'object' ? parsed.merchant : parsed?.merchantAccount || {};
  return {
    ...parsed,
    merchant_name: m.name || m.merchant_name || parsed?.merchantName,
    merchant_city: m.city || parsed?.merchantCity,
    merchant_id: m.id || m.mid || m['6'] || parsed?.merchantId,
    terminal_id: m.tid || parsed?.terminalId,
    amount: parsed?.amount != null ? String(parsed.amount) : undefined,
    appo_user_id: typeof m['6'] === 'string' && m['6'].length > 20 ? m['6'] : undefined,
    linked_method: m['7'] === 'internal' ? undefined : parsed?.linked_method,
  };
}

/** Pay a scanned QR: POST /appo-qr/pay { qr_string, amount }; when that route is missing
 *  (UAT) and the QR is an AppO p2p QR (tag 26: "UP" + user id), POST /transfer to that user. */
export async function qrPay(qr: string, amount: number, description?: string): Promise<any> {
  try {
    return await baas.post<any>('/api/v1/appo-qr/pay', { qr_string: qr, amount });
  } catch (e) {
    if (!(e instanceof BaasError && e.status === 404)) throw e;
  }
  const m = qr.match(/26\d{2}0002UP01(\d{2})([0-9a-f-]{36})/i) || qr.match(/0152([0-9a-f-]{36})/i);
  const userId = m ? m[m.length - 1] : undefined;
  if (!userId) throw new BaasError('QR payment is not available on this server yet.', 404);
  return portal.transfer(userId, amount, description || 'QR payment');
}
