// services/gamification.ts — AppO Social gamification (Complete API doc v3.0, §3/§9/§10).
// Base /api/v1/social/gamification. Customer-facing only: badges, track, profile, redeem,
// leaderboard. `settings` is admin-only and deliberately not wrapped.
//
// Response shapes are not in the doc, so every reader is defensive and every field optional.
// The constants below are the doc's published tiers / thresholds / rates — use them to draw the
// UI (tier colours, "next badge at N"), never to invent a customer's own XP or balance.

import { baas } from '../api/baas';

const API = '/api/v1/social/gamification';

export type BadgeTier = 'bronze' | 'silver' | 'gold' | 'platinum' | 'sapphire';
export type BadgeCategory = 'marketplace' | 'payments' | 'travel' | 'streaks';
export type RedeemType = 'cash' | 'merchandise';

/** §3.1 */
export const TIERS: { key: BadgeTier; label: string; color: string }[] = [
  { key: 'bronze', label: 'Bronze', color: '#CD7F32' },
  { key: 'silver', label: 'Silver', color: '#C0C0C0' },
  { key: 'gold', label: 'Gold', color: '#FFD700' },
  { key: 'platinum', label: 'Platinum', color: '#E5E4E2' },
  { key: 'sapphire', label: 'Sapphire', color: '#1A73E8' },
];

/** §3.2 — thresholds per category, in tier order (bronze → sapphire). */
export const THRESHOLDS: Record<BadgeCategory, { label: string; unit: string; steps: number[] }> = {
  marketplace: { label: 'Marketplace', unit: 'items', steps: [3, 10, 25, 50, 100] },
  payments: { label: 'Payments', unit: 'payments', steps: [10, 50, 100, 250, 500] },
  travel: { label: 'Travel', unit: 'trips', steps: [1, 5, 10, 15, 25] },
  streaks: { label: 'Streaks', unit: 'days', steps: [10, 30, 60, 180, 300] },
};

/** §3.3 — shown as "how to earn", not computed client-side. */
export const XP_RULES: { action: string; xp: string }[] = [
  { action: '$1 marketplace spend', xp: '1 XP' },
  { action: '$1 payment / QR', xp: '0.5 XP' },
  { action: 'Daily login + action', xp: '5 XP' },
  { action: 'KYC completion', xp: '100 XP (one-time)' },
  { action: 'Referral signup', xp: '50 XP' },
];

/** §3.4 defaults — admin-configurable, so the server's numbers win when it sends them. */
export const REDEEM_RATES: Record<RedeemType, { perXp: number; pct: string }> = {
  cash: { perXp: 0.006, pct: '60%' },
  merchandise: { perXp: 0.007, pct: '70%' },
};

/** Where a count sits on a category ladder: current tier (or none) and the next threshold. */
export function tierFor(category: BadgeCategory, count: number) {
  const steps = THRESHOLDS[category].steps;
  let idx = -1;
  steps.forEach((s, i) => {
    if (count >= s) idx = i;
  });
  const next = idx + 1 < steps.length ? steps[idx + 1] : null;
  return { tier: idx >= 0 ? TIERS[idx] : null, next, progress: next ? Math.min(1, count / next) : 1 };
}

export interface GamiBadge {
  category?: string;
  tier?: string;
  earned_at?: string;
  [k: string]: any;
}

export interface GamiReward {
  id?: string | number;
  reward_id?: string | number;
  name?: string;
  title?: string;
  xp_cost?: number;
  cost?: number;
  type?: string;
  [k: string]: any;
}

/** Verified on prod 2026-09-24 (GET /profile?user_id=, new customer):
 *  `{ success, xp:{total,daily}, badges:[], streak:{current,longest,freezes},
 *     available_rewards:[], vip:{is_vip} }`. No per-category counts are returned. */
export interface GamiProfile {
  user_id?: string | number;
  xp?: number | { total?: number; daily?: number };
  total_xp?: number;
  level?: number | string;
  badges?: GamiBadge[];
  streak?: { current?: number; longest?: number; freezes?: number; freezes_left?: number } | number;
  available_rewards?: GamiReward[];
  rewards?: GamiReward[];
  vip?: boolean | { is_vip?: boolean; active?: boolean; since?: string; [k: string]: any };
  counts?: Partial<Record<BadgeCategory, number>>;
  [k: string]: any;
}

export interface LeaderRow {
  user_id?: string | number;
  name?: string;
  full_name?: string;
  xp?: number;
  total_xp?: number;
  rank?: number;
  [k: string]: any;
}

const unwrap = <T>(d: any, ...keys: string[]): T => {
  if (d && d.data !== undefined) d = d.data;
  for (const k of keys) if (d && d[k] !== undefined) return d[k];
  return d;
};

export const gamification = {
  /** GET /badges (public). Verified on prod 2026-09-23:
   *  `{ tiers:[{name,level}], thresholds:{marketplace,payments,travel,streaks: number[]},
   *     reward_thresholds: number[] }` — thresholds match §3.2 exactly. */
  badges: () =>
    baas
      .get<{
        tiers?: { name: string; level: number }[];
        thresholds?: Partial<Record<BadgeCategory, number[]>>;
        reward_thresholds?: number[];
      }>(`${API}/badges`)
      .then(d => ({
        tiers: d?.tiers ?? [],
        thresholds: d?.thresholds ?? {},
        rewardThresholds: d?.reward_thresholds ?? [],
      })),

  /** GET /profile?user_id= — XP, badges, streak, rewards, VIP (needs a token). */
  profile: (userId: string | number) =>
    baas.get<any>(`${API}/profile`, { user_id: userId }).then(d => unwrap<GamiProfile>(d, 'profile')),

  /** GET /leaderboard?limit= (public). */
  leaderboard: (limit = 10) =>
    baas.get<any>(`${API}/leaderboard`, { limit }).then(d => {
      const rows = unwrap<LeaderRow[] | undefined>(d, 'leaderboard', 'users', 'items');
      return Array.isArray(rows) ? rows : [];
    }),

  /** POST /track { user_id, category, action_type, amount } → XP + streak. */
  track: (body: { user_id: string | number; category: string; action_type: string; amount?: number }) =>
    baas.post<any>(`${API}/track`, body),

  /** POST /redeem { reward_id, redeem_type } — a real redemption (write); fees apply per §3.4. */
  redeem: (reward_id: string | number, redeem_type: RedeemType) =>
    baas.post<any>(`${API}/redeem`, { reward_id, redeem_type }),
};

/** The server's field names are not documented — read the obvious aliases. */
export const xpOf = (p: GamiProfile | null | undefined) => {
  const x: any = p?.xp;
  return Number(p?.total_xp ?? (x && typeof x === 'object' ? x.total : x) ?? 0) || 0;
};
export const dailyXpOf = (p: GamiProfile | null | undefined) => {
  const x: any = p?.xp;
  return Number(x && typeof x === 'object' ? x.daily : 0) || 0;
};
export const freezesOf = (p: GamiProfile | null | undefined) => {
  const s: any = p?.streak;
  return s && typeof s === 'object' ? Number(s.freezes ?? s.freezes_left ?? 0) || 0 : 0;
};
export const rewardsOf = (p: GamiProfile | null | undefined): GamiReward[] =>
  (p?.available_rewards ?? p?.rewards ?? []).filter(Boolean);
export const streakOf = (p: GamiProfile | null | undefined) =>
  typeof p?.streak === 'number' ? p.streak : Number((p?.streak as any)?.current ?? 0) || 0;
export const isVip = (p: GamiProfile | null | undefined) =>
  typeof p?.vip === 'boolean' ? p.vip : !!((p?.vip as any)?.is_vip ?? (p?.vip as any)?.active);
