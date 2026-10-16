// components/WalletCard.tsx — one Samilgo card as a "UnionPay Wallet" tile.
//
// Structure from the client's screenshot (2026-10-05): UnionPay logo · "UnionPay Wallet" · the masked
// card number with its last 4 · on the right "View 👁", the wallet balance and "PreAuth Bal", then a
// chevron. Styled in the app's own tokens (white surface card, NAVY text, primary blue), not as a pixel
// copy. Data is one `card_list` entry from `mobile_app_cust_enq` — every amount there is a string and the
// currency is ISO-4217 numeric ("840" = USD), so both go through the superapp readers.
//
// Amounts are shown (Moe 2026-10-05: "in the right side you should show the balance") and masked
// again after 5 minutes without a touch anywhere (`security/idle.ts`); "View" / "Hide" still toggles.
// The left side is always the UnionPay logo — "because that's a card" (Moe) — whatever the family;
// the family only names the tile (`walletTitle`).

import React, { useEffect, useState } from 'react';
import { useIdle } from '../security/idle';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import Icon from './Icon';
import { shadow } from './ui';
import { colors, spacing } from '../theme';
import { brandLogos } from '../assets/home';
import { money } from '../store/sessionSlice';
import { walletBalance, walletCurrency } from '../services/superapp';
import type { CardSummary } from '../api/types';

const NAVY = '#0A1E5A';
const TINT = '#E3EEFF';

/** "622964******1303" → "•••• •••• •••• 1303" */
export function maskedGroups(mask?: string | null): string {
  const last4 = String(mask || '').replace(/\D/g, '').slice(-4);
  return `•••• •••• •••• ${last4 || '••••'}`;
}

/** string amount from the switch → number (a missing or odd value is 0) */
function amount(v?: string | null): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

const title = (s: string) => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

/** Every card is UnionPay (Moe 2026-10-10), named after its product ("UnionPay Signature", "UnionPay Wallet"). No card yet keeps the screenshot's "UnionPay Wallet". */
export function walletTitle(card?: CardSummary | null): string {
  if (!card) return 'UnionPay Wallet';
  // every card is UnionPay (Moe 2026-10-10); the "UPI APPOPAY" product is the UnionPay wallet
  const product = String(card.product_name || card.bin_name || '').replace(/^UPI\s*/i, '').replace(/^appopay$/i, 'Wallet').trim();
  return product ? `UnionPay ${title(product)}` : 'UnionPay Card';
}

/** Sub-product + the switch's status word, e.g. "Bank Card · Active", "Upi Wallet · Active" */
function subtitle(card: CardSummary): string {
  const sub = String(card.subproduct_name || '').trim();
  return [sub ? title(sub) : '', card.card_status_desc || ''].filter(Boolean).join(' · ');
}

interface Props {
  /** null = the customer has no card yet: the same tile, with an empty number and $ 0.00 */
  card?: CardSummary | null;
  onPress?: () => void;
  /** smaller top margin when it sits inside a list */
  compact?: boolean;
  /** the server's default card (`default_card_data`) */
  isDefault?: boolean;
  /** an Inactive card: drawn at 45 % like the old Home (`relInactive.alpha = 0.45f`) */
  dimmed?: boolean;
  /** tap on "PreAuth Bal" — the old Home opens the card's pre-auth report */
  onPreAuth?: () => void;
}

function WalletCard({ card, onPress, compact, isDefault, dimmed, onPreAuth }: Props) {
  const [shown, setShown] = useState(true);
  const idle = useIdle(5 * 60 * 1000);
  useEffect(() => {
    if (idle) setShown(false);
  }, [idle]);
  const w = card?.wallet_info;
  const ccy = walletCurrency(w) || 'USD';
  const fmt = (v?: string | null) => {
    const s = money(amount(v), ccy);
    return shown ? s : s.replace(/-?[\d.,]+/, '***');
  };

  return (
    <TouchableOpacity
      activeOpacity={onPress ? 0.85 : 1}
      disabled={!onPress}
      onPress={onPress}
      style={[styles.card, shadow.card, compact && { marginTop: spacing.s }, dimmed && { opacity: 0.45 }]}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={card ? `${walletTitle(card)}, card ending ${maskedGroups(card.mask_card_num).slice(-4)}` : 'UnionPay Wallet, no card yet'}>
      {/* soft circles behind the right-hand side, the app's tint instead of the screenshot's pattern */}
      <View style={styles.decor} pointerEvents="none">
        <Svg width={150} height={92}>
          <Circle cx={118} cy={14} r={46} fill={TINT} />
          <Circle cx={66} cy={86} r={30} fill={TINT} opacity={0.7} />
        </Svg>
      </View>

      <Image source={brandLogos.unionClean} style={styles.logo} resizeMode="contain" />

      <View style={styles.mid}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>{walletTitle(card)}</Text>
          {isDefault ? (
            <View style={styles.pill}>
              <Text style={styles.pillText}>Default</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.number} numberOfLines={1}>{maskedGroups(card?.mask_card_num)}</Text>
        {card ? (
          subtitle(card) ? (
            <Text style={styles.status} numberOfLines={1}>{subtitle(card)}</Text>
          ) : null
        ) : (
          <Text style={styles.status} numberOfLines={1}>No card yet</Text>
        )}
      </View>

      <View style={styles.right}>
        <TouchableOpacity style={styles.view} onPress={() => setShown(v => !v)} hitSlop={10} accessibilityRole="button">
          <Text style={styles.viewText}>{shown ? 'Hide' : 'View'}</Text>
          <Icon name={shown ? 'eyeOff' : 'eye'} size={16} color={NAVY} strokeWidth={1.8} />
        </TouchableOpacity>
        <Text style={styles.balance} numberOfLines={1}>{fmt(String(walletBalance(w)))}</Text>
        {onPreAuth ? (
          <TouchableOpacity onPress={onPreAuth} hitSlop={8} accessibilityRole="button" accessibilityLabel="Pre-auth transactions">
            <Text style={[styles.preauth, styles.preauthLink]} numberOfLines={1}>PreAuth Bal: {fmt(w?.preauth_bal)} ›</Text>
          </TouchableOpacity>
        ) : (
          <Text style={styles.preauth} numberOfLines={1}>PreAuth Bal: {fmt(w?.preauth_bal)}</Text>
        )}
      </View>

      {onPress ? <Icon name="chevron" size={18} color={NAVY} strokeWidth={2.2} /> : null}
    </TouchableOpacity>
  );
}

export default React.memo(WalletCard);

const styles = StyleSheet.create({
  preauthLink: { textDecorationLine: 'underline' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.ms,
    backgroundColor: colors.surface,
    borderRadius: 18,
    paddingHorizontal: spacing.ml,
    paddingVertical: spacing.m,
    marginTop: spacing.m,
    overflow: 'hidden',
  },
  decor: { position: 'absolute', top: 0, right: 0, width: 150, height: 92 },
  logo: { width: 44, height: 30 },
  mid: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 14, fontWeight: '800', color: NAVY, flexShrink: 1 },
  pill: { backgroundColor: TINT, borderRadius: 9, paddingHorizontal: 7, paddingVertical: 1.5 },
  pillText: { color: colors.primary, fontSize: 9, fontWeight: '800' },
  number: { fontSize: 13, color: '#1F2A44', marginTop: 4, letterSpacing: 1.2, fontWeight: '600' },
  status: { fontSize: 10, color: '#6B7A99', marginTop: 2 },
  right: { alignItems: 'flex-end', gap: 2 },
  view: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  viewText: { fontSize: 12, fontWeight: '700', color: NAVY },
  balance: { fontSize: 15, fontWeight: '800', color: NAVY },
  preauth: { fontSize: 10, fontWeight: '600', color: '#1F2A44' },
});
