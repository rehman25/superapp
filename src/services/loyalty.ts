// services/loyalty.ts — Moe's "Loyalty Integration — Mobile App (Option 2)", Nov 2026.
//
// After Samilgo confirms a payment, the app reports it to BaaS and BaaS awards the XP:
//   POST /api/v1/loyalty/award  { transaction_id, amount, currency, payment_type, merchant_name? }
//        → { success, xp_earned, total_xp, tier, tier_label, tier_changed, previous_tier?, new_tier?, … }
//        → a repeated transaction_id answers { success, duplicate: true } and awards nothing
//   GET  /api/v1/loyalty/balance → { success, loyalty: { tier, points_balance, badges, streak, … } }
// Both need the customer's BaaS Bearer token; the customer is taken from the token, never the body.
//
// Rules from the doc, kept here:
//   • only after a payment really succeeded; the payment is never blocked or delayed by loyalty;
//   • on a failed call retry once after 5 s, then give up silently;
//   • on success: "+N XP earned!" toast, a celebration when the tier changed, refresh the balance.
// XP amounts and tiers are worked out by BaaS — the app sends the payment, nothing else.
// With no BaaS token (a Samilgo-only sign-in that login-sync could not bridge) there is nobody to award
// to, so the call is skipped.

import { baas, baasToken } from '../api/baas';
import { showAlert, showToast } from '../components/AppModal';
import { store } from '../store';
import { setLoyalty } from '../store/sessionSlice';
import type { Loyalty } from './portalApi';

export type LoyaltyPaymentType = 'qr_payment' | 'card_payment' | 'transfer' | 'marketplace_purchase' | 'topup';

export interface AwardInput {
  /** the switch's id for this payment — BaaS uses it to refuse a second award */
  transactionId?: string | null;
  amount: number | string;
  currency?: string | null;
  paymentType: LoyaltyPaymentType;
  merchantName?: string | null;
}

export interface AwardResult {
  success: boolean;
  duplicate?: boolean;
  transaction_id?: string;
  xp_earned?: number;
  total_xp?: number;
  tier?: string;
  tier_label?: string;
  tier_changed?: boolean;
  previous_tier?: string;
  new_tier?: string;
  next_tier?: string;
  points_to_next_tier?: number;
  multiplier?: number;
  message?: string;
}

const RETRY_MS = 5000;
const label = (t?: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : '');

export const loyalty = {
  award: (body: Record<string, unknown>) => baas.post<AwardResult>('/api/v1/loyalty/award', body),
  balance: () => baas.get<any>('/api/v1/loyalty/balance').then(d => (d?.loyalty ?? d) as Loyalty),
};

/** Re-read the balance and put it in the session (Home chip, Rewards). Quiet on failure. */
export async function refreshLoyalty(): Promise<void> {
  if (!baasToken.get()) return;
  try {
    const l = await loyalty.balance();
    if (l && typeof l === 'object') store.dispatch(setLoyalty(l));
  } catch {
    /* the old figure stays */
  }
}

function celebrate(r: AwardResult) {
  if (r.tier_changed) {
    const tier = r.tier_label || label(r.new_tier || r.tier);
    const mult = r.multiplier ? ` You now earn ${r.multiplier}x XP on every payment.` : '';
    showAlert('🎉 Tier upgrade!', `Congratulations! You reached ${tier} tier.${mult}`);
  } else if (r.xp_earned && r.xp_earned > 0) {
    const total = typeof r.total_xp === 'number' ? ` Total: ${r.total_xp.toLocaleString()}` : '';
    showToast(`+${r.xp_earned} XP earned!${total}`);
  }
}

/**
 * Report a successful payment. Fire-and-forget: never throws, never awaited by the payment flow.
 * Skipped when there is no BaaS session or no transaction id (BaaS needs it to stay idempotent).
 */
export function awardXp(input: AwardInput): void {
  const amount = Math.round(Number(String(input.amount).replace(/,/g, '')) * 100) / 100;
  const transactionId = String(input.transactionId || '').trim();
  if (!transactionId || !Number.isFinite(amount) || amount <= 0) return;

  const body = {
    transaction_id: transactionId,
    amount,
    currency: (input.currency || 'USD').toUpperCase(),
    payment_type: input.paymentType,
    ...(input.merchantName ? { merchant_name: String(input.merchantName).trim() } : {}),
  };

  const attempt = async (retry: boolean) => {
    if (!baasToken.get()) return;
    try {
      const r = await loyalty.award(body);
      if (r?.success && !r.duplicate) {
        celebrate(r);
        refreshLoyalty();
      }
    } catch (e: any) {
      // a 4xx is the server's final word (bad token, missing field) — only a network / 5xx failure is retried
      const status = Number(e?.status);
      if (retry && !(status >= 400 && status < 500)) setTimeout(() => attempt(false), RETRY_MS);
    }
  };
  attempt(true);
}
