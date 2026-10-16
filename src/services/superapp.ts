// services/superapp.ts — the Samilgo **Super App** customer / card / wallet surface.
//
// Spec: `docs/19-samilgo-superapp-apis.md` (SEMAlgo "Mobile app Customer Kyc and Request For Card
// APIs" v1.0, sent by Mukesh Daipule 2026-09-30). Four request types, all on the SEM gateway:
//
//   mobile_superapp_cust_register          create the customer + wallet
//   mobile_superapp_cust_request_for_card  issue a card
//   mobile_superapp_cust_login             mobile + MPIN → tokens
//   mobile_superapp_cust_enq               cards, wallet balance, profile   (needs the Bearer)
//
// **Why this exists next to `authService.ts` rather than replacing it.** Samilgo has given us two
// different register APIs for the same job — Waseem's `mobile_app_cust_register` (carries
// `didit_session_info`, which is how KYC is bound) and this family's `mobile_superapp_cust_register`
// (carries `name_on_card`, no KYC field). The app's live signup still sends Waseem's. Nothing here is
// wired into a screen yet; which family the Super App should use is an open question with SEMAlgo
// (see the doc's "Open questions"). This file makes the new family available and correct, without
// silently moving the signup flow — switching the register would change where KYC binds.
//
// The bodies below are field-for-field, **in the doc's own order**, so a diff against the doc is easy.

import { callApi } from '../api/httpClient';
import { RequestType } from '../api/endpoints';
import { ENV } from '../config/env';
import { getDeviceNo } from '../utils/device';
import { ingestSession } from './authService';
import type { CardSummary, CardTokenInfo, CustomerProfile, WalletInfo } from '../api/types';

/**
 * This family is routed to its own host.
 *
 * Verified 2026-10-01: `mobile_superapp_cust_*` is live on **UAT** and **not mounted on production** —
 * every path shape on prod answers the bare `RCsystemerror`, identical to a request_type that does not
 * exist, while UAT does a real lookup. Moving `ENV.API_BASE_URL` to UAT instead would drag the whole
 * SEM surface (HCE/UMPS, Add Card, step-up OTP, forgot PIN, rebind) off production, and prod customers
 * do not exist on UAT — so only this family is redirected.
 *
 * `ENV.SUPERAPP_BASE_URL` empty → falls back to `API_BASE_URL`, which is what to do the day SEMAlgo
 * deploys the family to prod. Nothing else in the app changes.
 */
const HOST = { endpoint: ENV.SUPERAPP_BASE_URL };

/** Every call in this file goes through here, so the host is decided in exactly one place. */
function call<TRes>(requestType: string, requestData: Record<string, unknown>): Promise<TRes> {
  return callApi<Record<string, unknown>, TRes>(requestType, requestData, HOST);
}

/** What `mobile_superapp_cust_request_for_card` returns. `e_card_num` / `exp_date` are **encrypted**. */
export interface IssuedCard {
  card_ref_num: string;
  mask_card_num: string;
  card_status: string;
  card_status_desc: string;
  cust_id: string;
  cust_name: string;
  product_name: string;
  inst_id: string;
  /** shown once — never persist */
  cvv1?: string;
  cvv2?: string;
  icvv?: string;
  /**
   * Encrypted with the `dek` from `key_info`. **The algorithm is not in the doc** — these cannot be
   * decrypted until SEMAlgo supplies it, so do not try to render a PAN from them. `mask_card_num` is
   * the only number safe to show today.
   */
  e_card_num?: string;
  exp_date?: string;
}

export interface RegisterForm {
  custName: string;
  /** dial code with the plus, e.g. "+92" */
  phoneCc: string;
  /** country NAME, e.g. "India" — `country` below is the ISO-2 code */
  originCountry: string;
  isPep: boolean;
  identityType: string;
  /** bare local number, no country code */
  mobile: string;
  nameOnCard: string;
  email: string;
  address: string;
  /** DDMMYYYY */
  dob: string;
  nationalId: string;
  /** single letter: M | F | O */
  gender: string;
  /** single letter: M | S | D | W */
  maritalStatus: string;
  /** ISO-2, e.g. "IN" */
  country: string;
  /** 6 digits */
  mpin: string;
}

/**
 * 1 — create the customer and their wallet.
 *
 * The response carries `key_info` (dmk/dek) and `token_info`, both of which are absorbed straight
 * away, so a `request_for_card` right after this already has its Bearer.
 */
export async function register(form: RegisterForm): Promise<CustomerProfile> {
  const profile = await call<CustomerProfile>(RequestType.SUPERAPP_REGISTER, {
    inst_id: ENV.INST_ID,
    cust_name: form.custName.trim().replace(/\s+/g, ' '),
    phn_no_cc: form.phoneCc,
    origin_country: form.originCountry,
    is_pep: form.isPep,
    identity_type: form.identityType.replace(/[^a-zA-Z0-9 ]/g, ''),
    mobile: form.mobile,
    name_on_card: form.nameOnCard.trim().replace(/\s+/g, ' '),
    email: form.email.trim(),
    address: form.address.replace(/\s+/g, ' ').trim(),
    dob: form.dob,
    national_id: form.nationalId.replace(/[^a-zA-Z0-9]/g, ''),
    gender: (form.gender || 'O').charAt(0).toUpperCase(),
    marital_status: (form.maritalStatus || 'S').charAt(0).toUpperCase(),
    country: form.country,
    device_no: await getDeviceNo(),
    mpin: form.mpin,
    confirm_mpin: form.mpin,
  });
  ingestSession(profile);
  return profile;
}

/**
 * 2 — issue a card. `product_id` / `subproduct_id` default to the doc's sample pair
 * (`06` / `001` = UPI CONSUMER / UNION PAY WALLET); **which API lists the real options is an open
 * question**, so they are parameters rather than hardcoded.
 *
 * The card comes back `005 / InActive` — how it is activated is not in the doc either.
 */
export function requestCard(
  custId: string,
  productId = '06',
  subproductId = '001',
): Promise<IssuedCard> {
  return call<IssuedCard>(RequestType.SUPERAPP_REQUEST_FOR_CARD, {
    inst_id: ENV.INST_ID,
    cust_id: custId,
    product_id: productId,
    subproduct_id: subproductId,
  });
}

/**
 * 3 — sign in with mobile + MPIN. Absorbs `key_info` + `token_info`, so [enquiry] works right after.
 *
 * The JWT is bound to `device_no` (`TokenKey = cust_id|device_no|@CUSTOMER_APP`), which is why a
 * phone whose `device_no` does not match the binding is refused — see the device-binding note in
 * `docs/19-samilgo-superapp-apis.md`.
 */
export async function login(mobile: string, mpin: string): Promise<CustomerProfile> {
  const profile = await call<CustomerProfile>(RequestType.SUPERAPP_LOGIN, {
    device_no: await getDeviceNo(),
    inst_id: ENV.INST_ID,
    mobile,
    mpin,
  });
  ingestSession(profile);
  return profile;
}

/**
 * 4 — cards, wallet balances and profile. **Needs the Bearer** from [login] or [register];
 * `ingestSession` has already installed it, so there is nothing to pass here.
 */
export function enquiry(mobile: string): Promise<CustomerProfile> {
  return call<CustomerProfile>(RequestType.SUPERAPP_ENQ, {
    inst_id: ENV.INST_ID,
    mobile,
  });
}

/* ------------------------------------------------------------------ readers
   The switch's shapes are awkward in three specific ways. Read through these, never raw. */

/**
 * The card's UnionPay token, or null when it has none.
 *
 * `card_token_info` is **either an array or the bare string `"CARD TOKEN NOT FOUND"`** — the doc's own
 * sample shows the string, and the reference Kotlin app needed a custom Gson deserializer for exactly
 * this. Indexing it blindly throws.
 */
export function cardToken(card: Pick<CardSummary, 'card_token_info'>): string | null {
  const info = card?.card_token_info;
  if (!Array.isArray(info)) return null;
  const hce = info.find((t: CardTokenInfo) => String(t?.use_case_indicator || '').toUpperCase() === 'HCE' && t?.card_token);
  return (hce?.card_token || info.find((t: CardTokenInfo) => t?.card_token)?.card_token) ?? null;
}

/** Available balance as a number. Every amount on the switch is a **string**; a missing one is 0. */
export function walletBalance(w?: WalletInfo | null): number {
  const n = Number(w?.avail_bal);
  return Number.isFinite(n) ? n : 0;
}

/**
 * The wallet's currency as a letter code. The switch sends the ISO-4217 **numeric** code
 * (`"840"`), which no UI should print — this maps the ones the platform actually issues and falls
 * back to the raw value rather than inventing one.
 */
export function walletCurrency(w?: WalletInfo | null): string {
  const NUMERIC: Record<string, string> = {
    '840': 'USD',
    '978': 'EUR',
    '590': 'PAB',
    '604': 'PEN',
    '156': 'CNY',
    '356': 'INR',
  };
  const code = String(w?.wallet_currency || '').trim();
  return NUMERIC[code] || code;
}

/**
 * Is the card still in the un-activated state it is issued in?
 *
 * Deliberately phrased as "inactive", not "active": the only status code SEMAlgo documents is
 * **`005` = InActive**, and no "active" code is given anywhere. An earlier cut of this file asserted
 * `card_status === '001'` meant active — that value was invented, and it would have reported a
 * blocked or expired card as perfectly usable. This matches what the app already does elsewhere
 * (`RequestCardScreen`): trust the documented code, and fall back to the server's own wording.
 *
 * Asking SEMAlgo for the full status-code table is on the open-questions list in
 * `docs/19-samilgo-superapp-apis.md`.
 */
export function isInactive(card: Pick<CardSummary, 'card_status' | 'card_status_desc'>): boolean {
  return String(card?.card_status || '') === '005' || /inactive/i.test(card?.card_status_desc || '');
}

/** Status codes seen on real data (prod, Moe's own account, 2026-10-05): `007` = Active, `005` = InActive.
 *  Anything else: trust the switch's own `card_status_desc`. */
export function isActive(card: Pick<CardSummary, 'card_status' | 'card_status_desc'>): boolean {
  return String(card?.card_status || '') === '007' || /^active$/i.test(card?.card_status_desc || '');
}

/**
 * The customer's default card. `mobile_app_cust_enq` answers `default_card_data.card_ref_num` (the login
 * does not); `"NA"` means none is set. Falls back to the first card so Home is never empty.
 */
export function defaultCard(profile?: CustomerProfile | null): CardSummary | null {
  const list = profile?.card_list ?? [];
  const ref = profile?.default_card_data?.card_ref_num;
  return (ref && ref !== 'NA' && list.find(c => c.card_ref_num === ref)) || list[0] || null;
}

export type CardBrand = 'appopay' | 'unionpay';

/**
 * Which card family a switch card belongs to. Read from the product, not guessed from the logo:
 * `bin_name` / `product_name` **"UPI APPOPAY"** (bin 62296496, the virtual wallets) = AppoPay;
 * **"UPI SIGNATURE"** (bin 62630980, the physical cards) and anything else on the UnionPay rails = UnionPay.
 * Seen on Moe's prod account 2026-10-05: 5 AppoPay + 4 UnionPay Signature cards.
 */
// Moe 2026-10-10 (on My Account): "all the accounts what we have now is UnionPay" — every Samilgo card / wallet is
// UnionPay, including the "UPI APPOPAY" product, so no card is drawn or titled as an AppoPay card any more.
export function cardBrand(_card: Pick<CardSummary, 'bin_name' | 'product_name'>): CardBrand {
  return 'unionpay';
}

/** Is this the server's default card? */
export function isDefaultCard(profile: CustomerProfile | null | undefined, card: CardSummary): boolean {
  const ref = profile?.default_card_data?.card_ref_num;
  return !!ref && ref !== 'NA' && ref === card.card_ref_num;
}

/**
 * Drop what must never sit in app state: `mobile_app_cust_login` and `mobile_app_cust_enq` both return
 * every card's `cvv1` / `cvv2` / `icvv` inside `wallet_info` (seen on prod 2026-10-05). The app never
 * shows them, so they are removed before the profile is stored.
 */
export function stripCardSecrets<T extends Partial<CustomerProfile>>(profile: T): T {
  if (!profile?.card_list) return profile;
  return {
    ...profile,
    card_list: profile.card_list.map(c => {
      if (!c?.wallet_info) return c;
      const { cvv1, cvv2, icvv, ...wallet } = c.wallet_info;
      // the old app's "View Card Details" shows cvv2 after the transaction PIN is verified
      // (CardUnmaskManager → wallet_info.cvv2) — kept in memory only, never in Redux or on disk
      if (cvv2 && c.card_ref_num) cvvByCard.set(c.card_ref_num, String(cvv2));
      return { ...c, wallet_info: wallet };
    }),
  };
}

const cvvByCard = new Map<string, string>();

/** The card's CVV2 for the unmask sheet (PIN-gated there). Memory only; gone on logout. */
export function cardCvv(card: Pick<CardSummary, 'card_ref_num'>): string | undefined {
  return cvvByCard.get(card.card_ref_num);
}

export function forgetCardSecrets(): void {
  cvvByCard.clear();
}

/**
 * The BINs the old app lets onto Home and My Cards — `BINConstants.ALLOWED_BINS` /
 * `UNIONPAY_BIN_PREFIXES_LIST`, an **exact** match on `bin`: 62296496 UnionPay (the virtual wallets),
 * 62630984 GMoney, 62630980 bank-card instants.
 */
export const ALLOWED_BINS = ['62296496', '62630984', '62630980'];

export function allowedCards(profile?: CustomerProfile | null): CardSummary[] {
  return (profile?.card_list ?? []).filter(c => ALLOWED_BINS.includes(String(c?.bin || '')));
}

/**
 * The card Home shows — the old app's rule (HomeLandingActivity1.observeData): the server's default among
 * the allowed cards, else the first allowed one. `zeroIndex` = that fallback was used; the old app then
 * makes it the server default once its transaction PIN is set up.
 */
export function homeCard(profile?: CustomerProfile | null): { card: CardSummary | null; zeroIndex: boolean } {
  const list = allowedCards(profile);
  const ref = profile?.default_card_data?.card_ref_num;
  const def = ref && ref !== 'NA' ? list.find(c => c.card_ref_num === ref) : undefined;
  if (def) return { card: def, zeroIndex: false };
  return { card: list[0] || null, zeroIndex: !!list[0] };
}

/** `exp_date` is ddMMyyyy on the switch (old DateUtils.convetExpiryFormatWithOutExp): "31122027" → "12/27" */
export function expiryMMYY(exp?: string | null): string {
  const d = String(exp || '').replace(/\D/g, '');
  return d.length === 8 ? `${d.slice(2, 4)}/${d.slice(6, 8)}` : d.length === 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}` : '';
}

/** The YYMM the ISO fld14 wants (old Helper.getDateRequiredFormat): "31122027" → "2712" */
export function expiryYYMM(exp?: string | null): string {
  const d = String(exp || '').replace(/\D/g, '');
  return d.length === 8 ? `${d.slice(6, 8)}${d.slice(2, 4)}` : d.length === 4 ? `${d.slice(2, 4)}${d.slice(0, 2)}` : '';
}

/**
 * Which card back to draw (old ListCardAdapter / CardUnmaskBottomSheet): the black `bank_626309` art for
 * the 62630980 / 62630984 bank-card BINs, the white UnionPay back for everything else.
 */
export function cardArt(card: Pick<CardSummary, 'bin' | 'mask_card_num'>): 'bank' | 'union' {
  const bin = String(card?.bin || card?.mask_card_num || '');
  return /^62630(98[04]|9)/.test(bin) ? 'bank' : 'union';
}

/**
 * The old Send Money screen's card groups (SendMoneyFragment: GMoney / UnionPay / Bank / Gift / Loyalty / Other,
 * by `bin` prefix) and their display order (622964, 626309, 623305, 636782, then the rest).
 */
export function cardGroup(bin?: string | null): string {
  const b = String(bin || '');
  if (b.startsWith('62630984')) return 'GMoney Card';
  if (b.startsWith('622964')) return 'UnionPay Card';
  if (b.startsWith('626309')) return 'Bank Card';
  if (b.startsWith('623305')) return 'Gift Card';
  if (b.startsWith('636782')) return 'Loyalty Card';
  return 'Other Card';
}
export function cardGroupRank(bin?: string | null): number {
  const b = String(bin || '');
  return ['622964', '626309', '623305', '636782'].findIndex(p => b.startsWith(p)) + 1 || 9;
}

/** "6229641234561303" / "622964******1303" → "6229 64** **** 1303" (groups of 4, the old sheet's layout) */
export function groups4(num?: string | null): string {
  return String(num || '').replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ');
}

/** Total available balance across every wallet the customer holds. */
export function totalBalance(profile?: CustomerProfile | null): number {
  return (profile?.card_list ?? []).reduce((sum, c) => sum + walletBalance(c.wallet_info), 0);
}
