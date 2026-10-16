// screens/app/MarketingScreens.tsx — the three customer screens from Marketing_Instructions §5.1
// that the app was missing:
//   • Gift Cards      — GET /marketing/gift-cards, link a new card (number + PIN)
//   • Referral        — GET /marketing/referral/stats, share the code
//   • Cashback History— GET /marketing/transactions, the transactions that earned something
// All three endpoints answer on UAT (unlike the offer lists, which come back empty), so these
// screens show real data. Styled in the app's own design language, not the portal's.

import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { shadow } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import { useAppSelector } from '../../store';
import { money, num } from '../../store/sessionSlice';
import { GiftCard, OfferTxn, portal, ReferralStats } from '../../services/portalApi';
import { showAlert } from '../../components/AppModal';

/* ------------------------------------------------------------------ shell */

function Screen({ title, children, onRefresh, busy }: { title: string; children: React.ReactNode; onRefresh?: () => void; busy?: boolean }) {
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>{title}</Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!busy} onRefresh={onRefresh} tintColor={colors.primary} /> : undefined}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

function Empty({ icon, title, body }: { icon: any; title: string; body: string }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon name={icon} size={26} color={colors.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
    </View>
  );
}

/** one hook for "load a list on focus, show a spinner the first time" */
function useLoad<T>(load: () => Promise<T>, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState('');

  const run = useCallback(async () => {
    setBusy(true);
    try {
      setData(await load());
      setErr('');
    } catch (e: any) {
      setErr(e?.message || 'Could not load this right now.');
    } finally {
      setBusy(false);
    }
    // `load` is redefined every render by the callers; the focus effect below controls when it runs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFocusEffect(
    useCallback(() => {
      run();
    }, [run]),
  );

  return { data, busy, err, reload: run };
}

/* ------------------------------------------------------------- gift cards */

const cardLabel = (c: GiftCard) => {
  const n = String(c.card_number || c.cardNumber || '');
  const l4 = c.last4 || n.slice(-4);
  const net = c.network || (/^62/.test(n) ? 'UnionPay' : /^4/.test(n) ? 'Visa' : '');
  return `${net || 'Gift card'} •••• ${l4 || '••••'}`;
};

export function GiftCardsScreen() {
  const { data: cards, busy, err, reload } = useLoad<GiftCard[]>(() => portal.marketing.giftCards(), []);
  const [sheet, setSheet] = useState(false);
  const [number, setNumber] = useState('');
  const [pin, setPin] = useState('');
  const [linking, setLinking] = useState(false);

  const digits = number.replace(/\D/g, '');
  const canLink = digits.length >= 15 && pin.length >= 4;

  async function link() {
    setLinking(true);
    try {
      const r: any = await portal.marketing.linkGiftCard(digits, pin);
      if (r?.success === false) throw new Error(r?.error || 'Could not link this gift card.');
      setSheet(false);
      setNumber('');
      setPin('');
      await reload();
      showAlert('Gift card', 'Your gift card has been linked.');
    } catch (e: any) {
      showAlert('Gift card', e?.message || 'Could not link this gift card.');
    } finally {
      setLinking(false);
    }
  }

  const total = cards.reduce((s, c) => s + num(c.balance), 0);

  return (
    <Screen title="Gift Cards" onRefresh={reload} busy={busy}>
      <View style={[styles.hero, shadow.card]}>
        <Text style={styles.heroLabel}>Total gift card balance</Text>
        <Text style={styles.heroValue}>{money(total, cards[0]?.currency || 'USD')}</Text>
        <Text style={styles.heroNote}>{cards.length === 1 ? '1 card linked' : `${cards.length} cards linked`}</Text>
      </View>

      {busy && cards.length === 0 ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.giant }} />
      ) : cards.length === 0 ? (
        <Empty icon="gift" title="No gift cards yet" body={err || 'Link a gift card with its number and PIN to spend the balance in the AppO app.'} />
      ) : (
        cards.map((c, i) => (
          <View key={c.id || i} style={[styles.row, shadow.card]}>
            <View style={styles.rowIcon}>
              <Icon name="gift" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {cardLabel(c)}
              </Text>
              <Text style={styles.rowSub} numberOfLines={1}>
                {[c.status, c.expires_at ? `Expires ${String(c.expires_at).slice(0, 10)}` : null].filter(Boolean).join(' · ') || 'Active'}
              </Text>
            </View>
            <Text style={styles.rowValue}>{money(num(c.balance), c.currency || 'USD')}</Text>
          </View>
        ))
      )}

      <PrimaryButton title="Link a Gift Card" variant="signup" onPress={() => setSheet(true)} style={{ marginTop: spacing.xl }} />

      <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
        <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={() => setSheet(false)} />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Link a gift card</Text>
          <Text style={styles.sheetSub}>Enter the card number and the PIN printed on the card.</Text>
          <Text style={styles.label}>Card Number</Text>
          <TextInput
            value={number}
            onChangeText={v => setNumber(v.replace(/\D/g, '').slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 '))}
            keyboardType="number-pad"
            placeholder="6200 0000 0000 0005"
            placeholderTextColor={colors.textHint}
            style={styles.input}
            autoFocus
          />
          <Text style={styles.label}>PIN</Text>
          <TextInput
            value={pin}
            onChangeText={v => setPin(v.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            secureTextEntry
            placeholder="••••"
            placeholderTextColor={colors.textHint}
            style={styles.input}
          />
          <PrimaryButton title="Link Card" variant="signup" loading={linking} disabled={!canLink} onPress={link} style={{ marginTop: spacing.xl }} />
          <PrimaryButton title="Cancel" variant="ghost" onPress={() => setSheet(false)} style={{ marginTop: spacing.s }} />
        </View>
      </Modal>
    </Screen>
  );
}

/* ---------------------------------------------------------------- referral */

export function ReferralScreen() {
  const { user } = useAppSelector(s => s.session);
  const { data: stats, busy, err, reload } = useLoad<ReferralStats | null>(() => portal.marketing.referralStats(), null);

  const code = stats?.code || stats?.referral_code || '';
  const link = stats?.link || (code ? `https://appopay.com/r/${code}` : '');
  const invited = stats?.totalReferrals ?? stats?.total_referrals ?? stats?.referrals ?? 0;
  const active = stats?.activeReferrals ?? stats?.completed ?? 0;
  const earned = num(stats?.totalReward ?? stats?.total_earned);

  async function share() {
    if (!link && !code) return;
    const name = (user?.full_name || '').split(' ')[0];
    await Share.share({
      message: `${name ? `${name} ` : ''}invited you to AppO — pay, get cashback and shop with local merchants.${
        code ? `\n\nUse my code: ${code}` : ''
      }${link ? `\n${link}` : ''}`,
    }).catch(() => {});
  }

  return (
    <Screen title="Refer & Earn" onRefresh={reload} busy={busy}>
      {busy && !stats ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.giant }} />
      ) : !stats ? (
        <Empty icon="user" title="Referrals unavailable" body={err || 'We could not load your referral details right now.'} />
      ) : (
        <>
          <View style={[styles.hero, shadow.card]}>
            <Text style={styles.heroLabel}>Your referral code</Text>
            {code ? (
              <Text style={styles.code}>{code}</Text>
            ) : (
              <Text style={styles.codePending}>Not issued yet</Text>
            )}
            {code && stats?.reward_per_referral != null ? (
              <Text style={styles.heroNote}>You earn {money(num(stats.reward_per_referral), stats.currency || 'USD')} for every friend who joins and pays.</Text>
            ) : !code ? (
              <Text style={styles.heroNote}>Your referral code has not been issued yet. Your referral numbers below are live.</Text>
            ) : null}
          </View>

          <View style={styles.stats}>
            <Stat label="Invited" value={String(invited)} />
            <Stat label="Active" value={String(active)} />
            <Stat label="Earned" value={money(earned, stats?.currency || 'USD')} />
          </View>

          {code ? <PrimaryButton title="Share your code" variant="signup" onPress={share} style={{ marginTop: spacing.xl }} /> : null}
        </>
      )}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={[styles.stat, shadow.card]}>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

/* -------------------------------------------------------- cashback history */

export function CashbackHistoryScreen() {
  const { data: txns, busy, err, reload } = useLoad<OfferTxn[]>(() => portal.marketing.marketingTxns(), []);
  const total = txns.reduce((s, t) => s + num(t.amount), 0);

  return (
    <Screen title="Cashback History" onRefresh={reload} busy={busy}>
      <View style={[styles.hero, shadow.card]}>
        <Text style={styles.heroLabel}>Total earned</Text>
        <Text style={styles.heroValue}>{money(total, txns[0]?.currency || 'USD')}</Text>
        <Text style={styles.heroNote}>{txns.length === 1 ? '1 transaction' : `${txns.length} transactions`}</Text>
      </View>

      {busy && txns.length === 0 ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.giant }} />
      ) : txns.length === 0 ? (
        <Empty
          icon="coinsFill"
          title="Nothing earned yet"
          body={err || 'Pay a merchant that runs a cashback offer and it will show up here.'}
        />
      ) : (
        txns.map((t, i) => (
          <View key={t.id || t.orderId || i} style={[styles.row, shadow.card]}>
            <View style={styles.rowIcon}>
              <Icon name="coinsFill" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {t.merchant || 'Merchant'}
              </Text>
              <Text style={styles.rowSub} numberOfLines={1}>
                {[t.city, t.date ? String(t.date).slice(0, 10) : null, t.status].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Text style={[styles.rowValue, { color: colors.success }]}>+{money(num(t.amount), t.currency || 'USD')}</Text>
          </View>
        ))
      )}
    </Screen>
  );
}

/* ----------------------------------------------------------------- styles */

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 70, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },

  hero: { backgroundColor: colors.surface, borderRadius: radii.xxl, padding: spacing.xl, marginBottom: spacing.base },
  heroLabel: { fontSize: 13, color: colors.textSecondary },
  heroValue: { fontSize: 30, fontWeight: '700', color: colors.textBlack, marginTop: spacing.xs },
  heroNote: { fontSize: 12.5, color: colors.textSecondary, marginTop: spacing.s, lineHeight: 18 },
  code: { fontSize: 28, fontWeight: '700', color: colors.primary, letterSpacing: 2, marginTop: spacing.xs },
  codePending: { fontSize: 20, fontWeight: '700', color: colors.textHint, marginTop: spacing.xs },

  stats: { flexDirection: 'row', gap: spacing.m },
  stat: { flex: 1, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, alignItems: 'center' },
  statValue: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  statLabel: { fontSize: 11.5, color: colors.textSecondary, marginTop: 3 },

  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, marginBottom: spacing.m },
  rowIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 14.5, fontWeight: '700', color: colors.textPrimary },
  rowSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  rowValue: { fontSize: 14.5, fontWeight: '700', color: colors.textPrimary },

  empty: { alignItems: 'center', paddingVertical: spacing.giant },
  emptyIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.base },
  emptyBody: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.s, lineHeight: 19, paddingHorizontal: spacing.xl },

  scrim: { flex: 1, backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, padding: spacing.xl, paddingBottom: spacing.giant },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  sheetSub: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.xs, lineHeight: 18 },
  label: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.base, marginBottom: spacing.sm, fontWeight: '600' },
  input: { height: 50, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m, backgroundColor: colors.surface, fontSize: 15, color: colors.textInput },
});
