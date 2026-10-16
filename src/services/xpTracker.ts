// services/xpTracker.ts — tells the gamification service that the customer did something, so XP
// and the daily streak move (Complete API doc v3.0 §3: POST /gamification/track, "Track action →
// XP + streak", Auth: No). XP rules (§3.3) are applied by the server: $1 marketplace = 1 XP,
// $1 payment/QR = 0.5 XP, daily login + action = 5 XP, KYC = 100 XP (once).
//
// Rules for callers:
//   • Only call after the action really succeeded (payment went through, order is PAID, KYC is
//     verified) — never on a pending/prepared state.
//   • It is fire-and-forget: it never throws and never delays the flow that called it.
//   • `once` keys make one-off events (daily login, KYC, a given order) count a single time on this
//     phone; the server also caps XP per day (`daily_xp_cap`).
//
// The doc does not list the accepted `category` / `action_type` values and the server does not
// validate them (checked on prod 2026-09-24: any value is accepted). The values below follow the
// doc's badge categories and settings keys; they are UNCONFIRMED — keep them all here so a correction
// from the backend is a one-line change.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { gamification } from './gamification';

export type XpEvent = 'daily_login' | 'payment' | 'qr_payment' | 'marketplace' | 'kyc';

export const XP_EVENTS: Record<XpEvent, { category: string; action_type: string }> = {
  daily_login: { category: 'login', action_type: 'daily_login' },
  payment: { category: 'payments', action_type: 'payment' },
  qr_payment: { category: 'payments', action_type: 'qr_payment' },
  marketplace: { category: 'marketplace', action_type: 'purchase' },
  kyc: { category: 'kyc', action_type: 'kyc_completion' },
};

const ONCE = 'xp_once_';
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Report one action. `once` (optional) makes it count a single time for this user on this phone.
 * Returns nothing and never throws.
 */
export function trackXp(userId: string | null | undefined, event: XpEvent, amount?: number, once?: string): void {
  if (!userId) return;
  const amt = Number(amount);
  (async () => {
    const key = once ? `${ONCE}${userId}_${once}` : null;
    try {
      if (key && (await AsyncStorage.getItem(key))) return;
      await gamification.track({
        user_id: userId,
        ...XP_EVENTS[event],
        ...(Number.isFinite(amt) && amt > 0 ? { amount: Math.round(amt * 100) / 100 } : {}),
      });
      if (key) await AsyncStorage.setItem(key, '1');
    } catch {
      /* XP is best effort — the customer's action already succeeded */
    }
  })();
}

/** The daily "login + action" tick — at most once per calendar day per user on this phone. */
export const trackDailyLogin = (userId: string | null | undefined) => trackXp(userId, 'daily_login', undefined, `daily_${today()}`);
