// services/hce.ts — UnionPay tap-to-pay (HCE), the JS side of the native `AppoHce` module.
//
// The SDK (`android/app/libs/SDKenhancement2.08-pm.aar`, the same build the client's own Kotlin app
// ships) lives entirely on the device: it stores the tokens and the limited-use keys and answers the
// POS terminal from `com.appopay.hce.ApduService`. **The tap never comes through JS** — the terminal's
// window is ~300–500 ms and the native service handles it whether or not the app is even open.
//
// What JS is for is everything around it. The SDK does not talk to UnionPay itself; the app fetches
// from the Samilgo switch and feeds the SDK, so each call below has a switch counterpart:
//
//   fetch_umps_hce_card_info / umps_token_request → `provision(cardInfo)`
//   umps_replenish_token_luk                     → `replenishLuk(tokenId, keys)`
//   umps_token_state_update                      → `setTokenState(...)`
//   umps_additional_processing_result             → read locally with `transactions()`
//
// The switch bodies are in no document Moe has sent — they were read off the client's own Kotlin app
// and live in `services/umps.ts`. `provisionCard()` and `replenishIfNeeded()` at the bottom of this
// file string the two halves together, which is the whole provisioning flow.
//
// **Android only.** Apple does not allow third-party HCE payments, so every call resolves to an
// unavailable status on iOS rather than throwing.

import { NativeModules, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as umps from './umps';
import type { CardSummary, CustomerProfile } from '../api/types';

const Native = NativeModules.AppoHce as NativeHce | undefined;

interface NativeHce {
  status(): Promise<HceStatus>;
  init(walletId: string | null): Promise<HceStatus>;
  tokens(activeOnly: boolean): Promise<HceToken[]>;
  provision(cardInfo: string): Promise<string>;
  replenishLuk(tokenId: string, keys: LukKey[]): Promise<number>;
  lukCount(tokenId: string): Promise<number>;
  setDefaultToken(tokenId: string): Promise<boolean>;
  setTokenState(tokenId: string, state: TokenState, remote: boolean): Promise<boolean>;
  transactions(pendingOnly: boolean): Promise<HceTransaction[]>;
  setCardholderVerified(verified: boolean): Promise<boolean>;
  houseKeeping(): Promise<boolean>;
  sdkProperties(): Promise<string>;
  lukStatus(tokenId: string | null): Promise<LukStatus>;
  openDefaultPaymentSettings(): Promise<boolean>;
}

export interface LukStatus {
  tokenId: string | null;
  /** the token is out of, or nearly out of, limited-use keys */
  needReplenish: boolean;
  /** what umps_replenish_token_luk must carry — produced by the SDK, not the server */
  lukSecret: string | null;
}

export type TokenState = 'ACTIVE' | 'SUSPENDED' | 'DELETED';

export interface HceStatus {
  /** the phone has NFC hardware */
  nfc: boolean;
  /** …and it is switched on in Settings */
  nfcEnabled: boolean;
  /** …and it supports host card emulation */
  hce: boolean;
  /** the SDK initialised (false on x86_64 — the 2.08 AAR has no native library for it) */
  ready: boolean;
  /** why it did not, in the SDK's own words */
  error: string | null;
  sdkVersion: string | null;
  walletId: string | null;
  /** this app is the phone's selected contactless-payment app; without it a tap never arrives */
  defaultPaymentApp: boolean;
}

export interface HceToken {
  tokenId: string;
  maskedTokenPan: string | null;
  maskedRealPan: string | null;
  /** MMYY */
  expiry: string | null;
  state: TokenState | null;
  isDefault: boolean;
  /** limited-use keys left = roughly how many taps remain before a replenish is needed */
  luks: number;
}

/** One record as `umps_replenish_token_luk` returns it — passed straight through to the SDK. */
export interface LukKey {
  atc: string;
  limitedUseKey: string;
  limitedUseKey2?: string;
  derivationData?: string;
  dekID?: string;
  ttl?: number;
}

export interface HceTransaction {
  tokenId: string | null;
  maskedPan: string | null;
  /** minor units (cents) — divide by 100 to display */
  amount: number;
  currencyCode: string | null;
  dateTime: string | null;
  approved: boolean;
  cvm: string | null;
  cryptogram: string | null;
}

const UNSUPPORTED: HceStatus = {
  nfc: false,
  nfcEnabled: false,
  hce: false,
  ready: false,
  error: Platform.OS === 'ios' ? 'Tap to pay is not available on iPhone.' : 'Tap to pay is not built into this build.',
  sdkVersion: null,
  walletId: null,
  defaultPaymentApp: false,
};

/** true when the native module is present at all (Android build with the AAR linked). */
export const hceAvailable = Platform.OS === 'android' && !!Native;

/**
 * What this phone can do. Read this before showing any tap-to-pay UI — it is the difference between
 * an honest "turn NFC on in Settings" and a button that does nothing.
 */
export async function status(): Promise<HceStatus> {
  if (!hceAvailable) return UNSUPPORTED;
  try {
    return await Native!.status();
  } catch (e: any) {
    return { ...UNSUPPORTED, error: e?.message || 'Could not read the tap-to-pay status.' };
  }
}

/** Retry initialisation, or switch wallet id without a rebuild (`MainApplication` already tried). */
/**
 * Open the screen where the customer makes this app the default tap-to-pay app (old app's "Default NFC App"
 * dialog → ACTION_CHANGE_DEFAULT, or the NFC payment settings on Android 14+). A tap only reaches us when
 * we are the default — otherwise the terminal talks to another wallet, or to nobody, and shows an error.
 */
export async function openDefaultPaymentSettings(): Promise<boolean> {
  if (!hceAvailable || !Native?.openDefaultPaymentSettings) return false;
  try {
    return await Native.openDefaultPaymentSettings();
  } catch {
    return false;
  }
}

export async function init(walletId?: string): Promise<HceStatus> {
  if (!hceAvailable) return UNSUPPORTED;
  try {
    return await Native!.init(walletId ?? null);
  } catch (e: any) {
    return { ...UNSUPPORTED, error: e?.message || 'Tap to pay could not be started.' };
  }
}

/** Tokens provisioned on this device. Empty list when nothing is provisioned or HCE is unavailable. */
export async function tokens(activeOnly = true): Promise<HceToken[]> {
  if (!hceAvailable) return [];
  try {
    return (await Native!.tokens(activeOnly)) || [];
  } catch {
    return [];
  }
}

/**
 * Provision a card onto this device. `cardInfo` is the opaque string the switch returns at
 * `resp_info.resp_data.trxInfo.hceInfo.cardInfo` — pass it through untouched, it is the SDK's to
 * parse. Resolves the new token id; rejects with the SDK's own reason.
 */
export function provision(cardInfo: string): Promise<string> {
  if (!hceAvailable) return Promise.reject(new Error(UNSUPPORTED.error!));
  return Native!.provision(cardInfo);
}

/** Load limited-use keys so the token has taps left. Resolves how many the SDK stored. */
export function replenishLuk(tokenId: string, keys: LukKey[]): Promise<number> {
  if (!hceAvailable) return Promise.reject(new Error(UNSUPPORTED.error!));
  return Native!.replenishLuk(tokenId, keys);
}

/** Keys left on a token — what a "top up your card" prompt should be driven by. */
export async function lukCount(tokenId: string): Promise<number> {
  if (!hceAvailable) return 0;
  try {
    return await Native!.lukCount(tokenId);
  } catch {
    return 0;
  }
}

/** Which token a tap uses. */
export function setDefaultToken(tokenId: string): Promise<boolean> {
  if (!hceAvailable) return Promise.reject(new Error(UNSUPPORTED.error!));
  return Native!.setDefaultToken(tokenId);
}

/**
 * Suspend / resume / delete a token. `remote` true lets the SDK tell the host; false only mirrors a
 * change the switch already made through `umps_token_state_update`.
 */
export function setTokenState(tokenId: string, state: TokenState, remote = false): Promise<boolean> {
  if (!hceAvailable) return Promise.reject(new Error(UNSUPPORTED.error!));
  return Native!.setTokenState(tokenId, state, remote);
}

/** Tap history the SDK holds on this device. */
export async function transactions(pendingOnly = false): Promise<HceTransaction[]> {
  if (!hceAvailable) return [];
  try {
    return (await Native!.transactions(pendingOnly)) || [];
  } catch {
    return [];
  }
}

/**
 * Tell the SDK the customer just proved who they are **in the app** (PIN or biometric). The next tap
 * within 5 minutes then carries a real cardholder-verification result, so the terminal does not ask
 * for a PIN on its own keypad.
 *
 * Call this only right after a real, successful check — never speculatively. Claiming verification
 * that did not happen would let anyone who picks the phone up tap above the no-CVM floor limit.
 * `false` clears it (sign-out).
 */
export async function setCardholderVerified(verified: boolean): Promise<void> {
  if (!hceAvailable) return;
  try {
    await Native!.setCardholderVerified(verified);
  } catch {
    /* best effort — an unset flag only means the terminal asks for the PIN */
  }
}

/** Drop expired tokens and trim the local log. Cheap; fine to call on app start. */
export async function houseKeeping(): Promise<void> {
  if (!hceAvailable) return;
  try {
    await Native!.houseKeeping();
  } catch {
    /* best effort */
  }
}

/* ------------------------------------------------------------------ the two flows, end to end
   These are the only functions a screen should need. Both mirror the reference app's workers
   (`TokenWorker.kt`, `LukRequestWorker.java`) — see services/umps.ts for where each body came from.
   Both need a **Samilgo sign-in**, because every UMPS call carries the SEM Bearer token. */

/**
 * Put a card on this phone so it can be tapped. Four steps, in this order — the switch enforces it:
 *
 *   1. the SDK's properties blob (binds the token to this install)
 *   2. `decrypt_cms_card_num` → the clear PAN (the app only holds the CMS reference)
 *   3. `umps_token_request` → the opaque `cardInfo`
 *   4. the SDK's `cardProvision(cardInfo)` → the local token id, then make it the default
 *
 * Resolves the new token id. Rejects with the switch's or the SDK's own words — nothing is faked, and
 * a partial failure leaves no half-provisioned card, because the SDK only stores on step 4.
 */
/** The non-secret fields of the SDK's sdk_properties blob (base64 JSON) — never the keys themselves. */
function describeSdkProperties(props: string): string {
  try {
    const json = JSON.parse((globalThis as any).atob(String(props).replace(/\s/g, '')));
    return [
      `proID ${json.proID ?? '?'}`,
      `publicKeyID ${json.publicKeyID ?? '?'}`,
      `sdkVersion ${json.sdkVersion ?? '?'}`,
      `dekID ${json.dekID ?? '?'}`,
      `fpInfo ${String(json.fpInfo ?? '').length} chars`,
      `encryptedDEK ${String(json.encryptedDEK ?? '').length} chars`,
    ].join(' · ');
  } catch {
    return `not readable (${String(props || '').length} chars)`;
  }
}

export async function provisionCard(args: {
  /** CMS customer id */
  custId: string;
  /** the card's CMS reference number */
  cardRefNum: string;
  /** the customer's mobile, bare local digits */
  mobile: string;
  /** the card's expiry as the switch expects it (the reference passes the card list's `exp_date`) */
  expiryDate: string;
  /** false to leave the existing default alone */
  makeDefault?: boolean;
  /**
   * The switch's HCE token this card already carries, if any. Samilgo's "HCE SDK API" doc (Moe, 2026-10-08):
   * an uninstall wipes the SDK's tokens, so on a fresh install the old switch token must be DELETEd with
   * `umps_token_state_update` before a new one is requested — the old app's Confirm did the same.
   */
  staleCardToken?: string | null;
}): Promise<string> {
  if (!hceAvailable) throw new Error(UNSUPPORTED.error!);
  const s = await status();
  if (!s.ready) throw new Error(s.error || 'Tap to pay is not available on this phone.');

  // Each step names itself in the error, so "Error (99)" says WHO refused (2026-10-09: the switch's token
  // request and the phone's SDK provisioning can both answer 99, and the screen could not tell them apart).
  const step = async <T,>(label: string, run: () => Promise<T>): Promise<T> => {
    try {
      return await run();
    } catch (e: any) {
      throw new Error(`${label}: ${e?.message || 'failed'}`);
    }
  };

  // The live old app (AllCardsHostFragment.handleDefaultCardClick → deleteTokenResponse): when the card already
  // carries a token (`cardTokenInfo[0]`), DELETE it first and only on responseCode "00" go on to the token
  // request — any other answer shows the switch's message and STOPS. Same here (2026-10-09; it used to be ignored).
  const finish = async (tokenId: string) => {
    if (tokenId) await markKeysFresh(tokenId);
    if (args.makeDefault !== false && tokenId) await Native!.setDefaultToken(tokenId).catch(() => {});
    return tokenId;
  };

  // The switch already holds a token for this card but this phone's SDK does not (reinstall / cleared data /
  // a setup that finished on the switch only). First put THAT token back on the phone, the way the old app's
  // HceVirtualToken.getCardInfo does: fetch_umps_hce_card_info → resp_data.card_info → SDK cardProvision.
  // Only if that fails, the old Confirm path: DELETE the switch token, then request a new one.
  // (2026-10-10: Moe saw "Card Already Provisoned! (88)" and then "[UMPSTokenStateUpdate] req failed".)
  const reinstall = async (): Promise<string> => {
    const d = await umps.hceCardInfo(args.cardRefNum);
    const info = d?.card_info ?? d?.cardInfo;
    if (typeof info !== 'string' || !info) throw new Error('the switch returned no card_info for this card');
    return Native!.provision(info);
  };

  if (args.staleCardToken) {
    const stale = args.staleCardToken;
    let reinstallErr = '';
    try {
      return await finish(await reinstall());
    } catch (e: any) {
      reinstallErr = e?.message || 'failed';
    }
    try {
      await umps.tokenStateUpdate({ token: stale, action: 'DELETE' });
    } catch (e: any) {
      throw new Error(
        'This card already has tap to pay on the switch, and it could not be moved to this phone.\n\n' +
          `Reinstall (fetch_umps_hce_card_info): ${reinstallErr}\n` +
          `Delete old token (umps_token_state_update): ${e?.message || 'failed'}`,
      );
    }
  }
  const sdkProperties = await step('Phone SDK properties', () => Native!.sdkProperties());
  const cardNumber = await step('Card number (decrypt_cms_card_num)', () =>
    umps.clearCardNumber({ custId: args.custId, cardRefNum: args.cardRefNum, mobile: args.mobile }),
  );
  let cardInfo: string;
  try {
    cardInfo = await umps.tokenRequest({ cardNumber, expiryDate: args.expiryDate, sdkProperties });
  } catch (e: any) {
    // 88 "Card Already Provisioned" with no token visible in the card data: reinstall the switch's token instead
    if (!args.staleCardToken && /already\s*provision|\(88\)/i.test(String(e?.message || ''))) {
      try {
        return await finish(await reinstall());
      } catch (r: any) {
        throw new Error(
          'This card already has tap to pay on the switch, and it could not be moved to this phone.\n\n' +
            `Token request: ${e?.message || 'failed'}\n` +
            `Reinstall (fetch_umps_hce_card_info): ${r?.message || 'failed'}`,
        );
      }
    }
    // what was sent, minus anything secret: last 4 of the card, the expiry, and the public fields of
    // sdk_properties — to compare with the doc's approved sample (proID 44, publicKeyID 1, sdkVersion 2.08)
    throw new Error(
      `Switch token request (umps_token_request): ${e?.message || 'failed'}\n\n` +
        `Sent: card ••••${String(cardNumber).slice(-4)} · expiry ${args.expiryDate}\n` +
        `sdk_properties: ${describeSdkProperties(sdkProperties)}`,
    );
  }
  const tokenId = await step('Phone SDK provisioning (cardProvision)', () => Native!.provision(cardInfo));
  // a token request already carries a full set of keys; the default is best effort
  return finish(tokenId);
}

/**
 * Top a card up with limited-use keys if it is running out — one tap consumes one key, so without
 * this a provisioned card silently stops working.
 *
 * `cardToken` is the **switch's** card token (from the card list's `cardTokenInfo[].cardToken`), not
 * the SDK's local token id: the SDK is asked which local token needs keys and hands over the
 * `lukSecret`, and the switch is asked for the keys against its own token.
 *
 * Resolves how many keys were stored, or 0 when none were needed. Call it after provisioning, on app
 * start, and after a tap.
 */
export async function replenishIfNeeded(cardToken: string, tokenId?: string): Promise<number> {
  if (!hceAvailable) return 0;
  let luk: LukStatus;
  try {
    luk = await Native!.lukStatus(tokenId ?? null);
  } catch {
    return 0; // nothing provisioned yet — not an error worth surfacing
  }
  if (!luk.lukSecret || !luk.tokenId) return 0;
  // The doc: replenish when the SDK says so, OR at least once every 24 h (each key's ttl is 1440 min).
  if (!luk.needReplenish && !(await keysStale(luk.tokenId))) return 0;
  const keys = await umps.replenishLuk({ token: cardToken, lukSecret: luk.lukSecret });
  const n = await Native!.replenishLuk(luk.tokenId, keys);
  await markKeysFresh(luk.tokenId);
  return n;
}

/* When this phone last received keys, per SDK token id — only a timestamp, never a key. */
const KEYS_AT = 'appo_hce_keys_at_v1';
const KEY_TTL_MS = 24 * 60 * 60 * 1000;

async function keysAt(): Promise<Record<string, number>> {
  try {
    return JSON.parse((await AsyncStorage.getItem(KEYS_AT)) || '{}') || {};
  } catch {
    return {};
  }
}

async function markKeysFresh(tokenId: string): Promise<void> {
  try {
    const m = await keysAt();
    m[tokenId] = Date.now();
    await AsyncStorage.setItem(KEYS_AT, JSON.stringify(m));
  } catch {
    /* only a refresh hint — losing it just means one early refresh */
  }
}

/** No record (e.g. provisioned before this check existed) counts as stale, so the first open refreshes. */
async function keysStale(tokenId: string): Promise<boolean> {
  const at = (await keysAt())[tokenId];
  return !at || Date.now() - at >= KEY_TTL_MS;
}

/** Keys left / whether a top-up is due, straight from the SDK. */
export async function lukStatus(tokenId?: string): Promise<LukStatus | null> {
  if (!hceAvailable) return null;
  try {
    return await Native!.lukStatus(tokenId ?? null);
  } catch {
    return null;
  }
}

/**
 * Remove a card from this phone: the switch first (so it stops issuing keys), then the SDK's local
 * copy. `cardToken` is the switch's token, `tokenId` the SDK's local one.
 */
export async function removeCard(cardToken: string, tokenId: string): Promise<void> {
  if (!hceAvailable) throw new Error(UNSUPPORTED.error!);
  await umps.tokenStateUpdate({ token: cardToken, action: 'DELETE' });
  await Native!.setTokenState(tokenId, 'DELETED', false);
}

/* ------------------------------------------------------- the same two flows, from real app state
   Everything the flows need is already in the switch sign-in: `CustomerProfile` gives `cust_id` and
   `primary_mobile_num`, and each `CardSummary` gives `card_ref_num`, `exp_date` and (once tokenised)
   `card_token_info`. A screen therefore only has to hand over the profile and the chosen card. */

/** Has this card already been tokenised for tap-to-pay on the switch? */
export function isTokenised(card: CardSummary): boolean {
  return umps.hceCardToken(card) !== null;
}

/** [provisionCard] for a card straight out of `profile.card_list`. */
export function provisionFromCard(
  profile: Pick<CustomerProfile, 'cust_id' | 'primary_mobile_num'>,
  card: CardSummary,
  makeDefault = true,
): Promise<string> {
  if (!profile?.cust_id) throw new Error('Sign in again before adding a card to tap to pay.');
  return provisionCard({
    custId: profile.cust_id,
    cardRefNum: card.card_ref_num,
    mobile: String(profile.primary_mobile_num || '').replace(/\D/g, ''),
    expiryDate: card.exp_date,
    makeDefault,
    // the old app deletes cardTokenInfo[0] — whatever its use case — before asking for a new one
    staleCardToken: umps.firstCardToken(card),
  });
}

/**
 * [replenishIfNeeded] for a card out of `profile.card_list`. Resolves 0 when the card has no switch
 * token yet (it has not been provisioned) or when it still has keys — so it is safe to call blindly
 * on app start and after every tap.
 */
export async function syncKeysForCard(card: CardSummary, tokenId?: string): Promise<number> {
  const cardToken = umps.hceCardToken(card);
  if (!cardToken) return 0;
  return replenishIfNeeded(cardToken, tokenId);
}

/** [removeCard] for a card out of `profile.card_list`. */
export async function removeFromCard(card: CardSummary, tokenId: string): Promise<void> {
  const cardToken = umps.hceCardToken(card);
  if (!cardToken) throw new Error('This card is not set up for tap to pay.');
  return removeCard(cardToken, tokenId);
}
