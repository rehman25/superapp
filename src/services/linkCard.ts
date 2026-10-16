// services/linkCard.ts — the live old app's "Add Card" (Home → linearAddCard → ui/activity/LinkCardActivity →
// AddCardsFragment) and "Request a card" (Profile → REQUEST_CARD → zaku AddOnCardFragment), on production Samilgo.
// User 2026-10-07: *"baas ko choro live semalgo waly endpoint use karo Add card / link card, add bank account, add
// wallet"*. Every body is the old app's, field for field and in its order:
//
//   Bank card   AddBankCardInfoFragment.makeOtpRequest  → mobile_app_addon_card_validation
//                 {inst_id, device_no, mobile_num, card_num, expiry_date (MMYY), cvv, card_type "BANK_CARD", phn_no_cc "+<cc>"}
//               VerifyCardFragment.makeCardRequest      → mobile_app_exist_cust_instcard_register
//                 {inst_id, device_no, mobile_num, card_num, expiry_date, cvv, otp, card_type "BANK_CARD", phn_no_cc}
//               success = resp_code "0" ("Success")
//   Gift / Loyalty / Coupon / Discount  Add*CardsFragment → mobile_app_exist_cust_instcard_register (no OTP)
//                 {inst_id, device_no, mobile_num, card_num, expiry_date, cvv, card_type, phn_no_cc} → "Card Saved"
//                 card_type GIFT_CARD / LOYALTY_CARD / COUPON_CARD; the old Discounts screen also sends LOYALTY_CARD.
//   Request a card (= a new virtual wallet)  AddOnCardFragment
//                 mobile_app_card_product_type {inst_id} → products whose bin starts 62296496 (that BIN first)
//                 → fee dialog (addon_card_fee_amount) → decrypt_cms_card_num of the default card → 4-digit PIN
//                 → mobile_app_handle_cms_card_data_addon {inst_id, cust_id, product_id, subproduct_id, card_num, pin_block}
//
// All on the login's host (`gatewayTarget()`) with its Bearer, header-carrying sem_mapp envelope. The card the
// customer types is sent to Samilgo (as the old app does) and is never stored on the phone. These calls link
// **AppO-issued** cards (the switch looks them up in its own CMS), not an outside bank's card.

import { ApiError, callApiRaw } from '../api/httpClient';
import { RequestType } from '../api/endpoints';
import { ENV } from '../config/env';
import { getDeviceNo } from '../utils/device';
import { gatewayTarget } from './authBackend';
import { paymentPinBlock } from './merchantPay';
import type { CardSummary, CustomerProfile } from '../api/types';

const inst_id = ENV.INST_ID;

export type LinkKind = 'BANK' | 'GIFT' | 'DISCOUNT' | 'LOYALTY' | 'COUPON';

/** The old AddCardsViewModel list: title, card_type sent, and the BIN its "Added(n)" count is read from. */
export const LINK_KINDS: { kind: LinkKind; title: string; cardType: string; bin: string | null }[] = [
  { kind: 'BANK', title: 'Bank cards', cardType: 'BANK_CARD', bin: '626309' },
  { kind: 'GIFT', title: 'Gift cards', cardType: 'GIFT_CARD', bin: '623305' },
  { kind: 'DISCOUNT', title: 'Discounts', cardType: 'LOYALTY_CARD', bin: null },
  { kind: 'LOYALTY', title: 'Loyalty', cardType: 'LOYALTY_CARD', bin: '636782' },
  { kind: 'COUPON', title: 'Coupons', cardType: 'COUPON_CARD', bin: null },
];

export function linkKind(kind: LinkKind) {
  return LINK_KINDS.find(k => k.kind === kind)!;
}

/** The customer's cards of one kind (old `card.bin?.startsWith(prefix)`); kinds without a BIN have none. */
export function cardsOfKind(profile: CustomerProfile | null | undefined, kind: LinkKind): CardSummary[] {
  const bin = linkKind(kind).bin;
  if (!bin) return [];
  return (profile?.card_list ?? []).filter(c => String(c.bin || '').startsWith(bin));
}

function who(profile: CustomerProfile) {
  const cc = String(profile.phn_no_cc || '').replace(/\D/g, '');
  return {
    custId: String(profile.cust_id || ''),
    mobile: String(profile.primary_mobile_num || '').replace(/\D/g, ''),
    /** old `"+" + Prefs COUNTRY_CODE` */
    phnNoCc: cc ? `+${cc}` : '',
  };
}

function words(ri: any, fallback: string): string {
  return String(ri?.app_err_desc || ri?.app_corrective_action || ri?.resp_desc || ri?.reject_short_desc || fallback);
}

function refusal(e: any, fallback: string): Error {
  const ri = e instanceof ApiError ? e.respInfo : e?.respInfo;
  return new Error(ri ? words(ri, fallback) : e?.message || fallback);
}

const okCode = (ri: any) => !ri || String(ri.resp_code) === '0' || String(ri.resp_code) === '00';

export interface CardInput {
  /** 16 digits, no spaces */
  cardNum: string;
  /** MMYY */
  expiry: string;
  cvv: string;
}

/** Bank card, step 1: validate and send the OTP. Resolves the switch's `resp_data.message` (old toast). */
export async function validateBankCard(profile: CustomerProfile, c: CardInput): Promise<string> {
  const { mobile, phnNoCc } = who(profile);
  try {
    const r = await callApiRaw<Record<string, unknown>, any>(
      RequestType.ADDON_CARD_VALIDATION,
      {
        inst_id,
        device_no: await getDeviceNo(),
        mobile_num: mobile,
        card_num: c.cardNum,
        expiry_date: c.expiry,
        cvv: c.cvv,
        card_type: 'BANK_CARD',
        phn_no_cc: phnNoCc,
      },
      gatewayTarget(),
    );
    const ri: any = r.respInfo || r.data?.resp_info;
    if (!okCode(ri)) throw new ApiError(ri, undefined, r.status);
    return String(ri?.resp_data?.message || 'OTP sent to your registered mobile number');
  } catch (e) {
    throw refusal(e, 'The card could not be validated.');
  }
}

/**
 * Link the card: `mobile_app_exist_cust_instcard_register`. A bank card carries the OTP from step 1; the other
 * kinds go straight here. Resolves on `resp_code "0"`, otherwise throws with the switch's words.
 */
export async function registerCard(profile: CustomerProfile, kind: LinkKind, c: CardInput, otp?: string): Promise<void> {
  const { mobile, phnNoCc } = who(profile);
  const cardType = linkKind(kind).cardType;
  const body: Record<string, unknown> = {
    inst_id,
    device_no: await getDeviceNo(),
    mobile_num: mobile,
    card_num: c.cardNum,
    expiry_date: c.expiry,
    cvv: c.cvv,
  };
  if (kind === 'BANK') body.otp = otp || '';
  body.card_type = cardType;
  body.phn_no_cc = phnNoCc;
  try {
    const r = await callApiRaw<Record<string, unknown>, any>(RequestType.EXIST_CUST_INSTCARD_REGISTER, body, gatewayTarget());
    const ri: any = r.respInfo || r.data?.resp_info;
    if (!okCode(ri)) throw new ApiError(ri, undefined, r.status);
  } catch (e) {
    throw refusal(e, 'The card could not be added.');
  }
}

/* ------------------------------------------------------------------ Request a card (new virtual wallet) */

export interface CardProduct {
  product_id: string;
  subproduct_id: string;
  subproduct_name?: string;
  product_name?: string;
  bin?: string;
  bin_name?: string;
  addon_card_fee_amount?: string;
  card_issuance_type?: string;
  [k: string]: unknown;
}

const WALLET_BIN = '62296496';

/** `mobile_app_card_product_type {inst_id}` → the virtual-wallet products (bin 62296496…), that BIN first. */
export async function walletProducts(): Promise<CardProduct[]> {
  let r;
  try {
    r = await callApiRaw<Record<string, unknown>, any>(RequestType.CARD_PRODUCT_TYPE, { inst_id }, gatewayTarget());
  } catch (e) {
    throw refusal(e, 'Card products could not be loaded.');
  }
  const ri: any = r.respInfo || r.data?.resp_info;
  const list: CardProduct[] = Array.isArray(ri?.resp_data) ? ri.resp_data : [];
  const mine = list.filter(p => String(p.bin || '').startsWith(WALLET_BIN));
  const i = mine.findIndex(p => p.bin === WALLET_BIN);
  if (i > 0) mine.unshift(mine.splice(i, 1)[0]);
  return mine;
}

/**
 * `mobile_app_handle_cms_card_data_addon` — request the new card, paid from (and PIN-checked against) the
 * customer's default card: `card_num` is that card's clear PAN, `pin_block` its 4-digit transaction PIN as ISO-0.
 */
export async function requestWalletCard(args: { profile: CustomerProfile; product: CardProduct; pan: string; pin: string }): Promise<void> {
  const { custId } = who(args.profile);
  const pin_block = paymentPinBlock(args.pin, args.pan);
  try {
    const r = await callApiRaw<Record<string, unknown>, any>(
      RequestType.ADDON_CARD,
      {
        inst_id,
        cust_id: custId,
        product_id: args.product.product_id,
        subproduct_id: args.product.subproduct_id,
        card_num: args.pan,
        pin_block,
      },
      gatewayTarget(),
    );
    const ri: any = r.respInfo || r.data?.resp_info;
    if (!okCode(ri)) throw new ApiError(ri, undefined, r.status);
  } catch (e) {
    throw refusal(e, 'The card could not be requested.');
  }
}
