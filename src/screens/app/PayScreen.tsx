// screens/app/PayScreen.tsx — "Pay" tab: every money feature of the customer portal, grouped
// (Send & Receive · Money In & Out · Cards & More) with the available balance on top and the
// latest activity below.
//
// Look = Home: the same solid glyphs in the same tinted rounded squares (40 dp / radius 12),
// the same blue + navy, and the same compact tile (radius 14, label 10.5).
//
// Responsive: the tile grid picks its column count from the window width (3 under 340 dp,
// 4 otherwise) and tiles are sized in percentages, so labels never clip and no column is left
// empty — in landscape the same four columns simply get wider.

import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon, { IconName } from '../../components/Icon';
import GradientBg from '../../components/GradientBg';
import CurrencyFlag from '../../components/CurrencyFlag';
import { EmptyState, PressableScale, SectionHeader, shadow, SkeletonRows } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { balanceSummary, loadSession, money, primaryCurrency } from '../../store/sessionSlice';
import { TxnRow } from './TransactionsScreen';
import type { AppStackParamList } from '../../navigation/types';
import BackButton from '../../components/BackButton';

type Nav = NativeStackNavigationProp<AppStackParamList>;

// Home's palette (HomeScreen's BLUE / NAVY and the tints of its services grid)
const BLUE = '#1E6BFF';
const NAVY = '#0A1E5A';
const T = {
  blue: { bg: '#E4EEFF', fg: '#2E7CF6' },
  green: { bg: '#E2F7E9', fg: '#1FAE55' },
  purple: { bg: '#EEE6FF', fg: '#7B4DFF' },
  orange: { bg: '#FFEEDD', fg: '#FF7A00' },
  red: { bg: '#FFE4E2', fg: '#F03B2E' },
  amber: { bg: '#FFF3D6', fg: '#F5A300' },
};

interface Tile {
  key: string;
  label: string;
  icon: IconName;
  bg: string;
  fg: string;
  go: (n: Nav) => void;
}

/** grouped like the portal's money menu; each group is one row on a 4-column phone */
const GROUPS: { title: string; tiles: Tile[] }[] = [
  {
    title: 'Send & Receive',
    tiles: [
      { key: 'scan', label: 'Scan & Pay', icon: 'scanFill', ...T.blue, go: n => n.navigate('ScanQr') },
      { key: 'myqr', label: 'My QR', icon: 'qrFill', ...T.green, go: n => n.navigate('PayCode') },
      { key: 'transfer', label: 'Transfer', icon: 'sendFill', ...T.purple, go: n => n.navigate('SendMoney') },
      { key: 'invoices', label: 'Invoices', icon: 'receiptFill', ...T.amber, go: n => n.navigate('Invoices') },
    ],
  },
  {
    title: 'Money In & Out',
    tiles: [
      { key: 'cashin', label: 'Cash In', icon: 'piggyFill', ...T.green, go: n => n.navigate('Cash', { kind: 'cash-in' }) },
      { key: 'cashout', label: 'Cash Out', icon: 'cashFill', ...T.red, go: n => n.navigate('Cash', { kind: 'cash-out' }) },
      { key: 'visa', label: 'Visa Direct', icon: 'cardFill', ...T.blue, go: n => n.navigate('VisaDirect') },
      { key: 'wallets', label: 'Wallets', icon: 'walletFill', ...T.amber, go: n => n.navigate('Account') },
    ],
  },
  {
    title: 'Cards & More',
    tiles: [
      { key: 'cards', label: 'My Cards', icon: 'cardsFill', ...T.purple, go: n => n.navigate('Cards') },
      { key: 'link', label: 'Link Card', icon: 'linkFill', ...T.green, go: n => n.navigate('LinkCard') },
      { key: 'history', label: 'History', icon: 'historyFill', ...T.blue, go: n => n.navigate('Transactions') },
      { key: 'whatsapp', label: 'WhatsApp', icon: 'whatsappBrand', ...T.green, go: n => n.navigate('WhatsAppBanking') },
      { key: 'b2b', label: 'B2B', icon: 'briefcaseFill', ...T.orange, go: n => n.navigate('B2B') },
    ],
  },
];

export default function PayScreen() {
  const navigation = useNavigation<Nav>();
  const dispatch = useAppDispatch();
  const { width } = useWindowDimensions();
  const { accounts, cards, visaCards, transactions, loading } = useAppSelector(s => s.session);
  const [refreshing, setRefreshing] = useState(false);
  const summary = useMemo(() => balanceSummary(accounts), [accounts]);
  const currency = primaryCurrency(accounts);

  // responsive grid: every group holds 4 tiles, so 4 columns fill the row at any width
  // (3 on very narrow phones, where a 4th tile would clip its label)
  const cols = width < 340 ? 3 : 4;
  const tileW = `${100 / cols - 2.4}%`;
  const compact = width < 380;

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await dispatch(loadSession());
    setRefreshing(false);
  }, [dispatch]);

  const cardCount = cards.length + visaCards.length;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing || loading} onRefresh={refresh} tintColor={colors.primary} />}>
        <View style={styles.header}>
          <BackButton home />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title}>Pay</Text>
            <Text style={styles.subtitle}>Send, receive and manage your money</Text>
          </View>
          <TouchableOpacity style={[styles.roundBtn, shadow.card]} onPress={() => navigation.navigate('ScanQr')}>
            <Icon name="scanFill" size={18} color={BLUE} />
          </TouchableOpacity>
          <TouchableOpacity style={[styles.roundBtn, shadow.card]} onPress={() => navigation.navigate('PayCode')}>
            <Icon name="qrFill" size={18} color={BLUE} />
          </TouchableOpacity>
        </View>

        {/* available balance */}
        <View style={[styles.balanceWrap, shadow.float]}>
          <GradientBg colors={['#2A78FF', '#6FB0FF']} style={styles.balance} radius={20}>
            <View style={styles.balanceGlow} />
            <View style={styles.balanceHead}>
              <Text style={styles.balanceLabel}>Available Balance</Text>
              <View style={styles.currencyPill}>
                <CurrencyFlag currency={summary.currency} size={13} />
                <Text style={styles.currencyText}>{summary.currency}</Text>
              </View>
            </View>
            <Text style={[styles.balanceValue, compact && { fontSize: 22 }]} numberOfLines={1} adjustsFontSizeToFit>
              {money(summary.available, summary.currency)}
            </Text>
            <Text style={styles.balanceHint} numberOfLines={1}>
              {accounts.length} account{accounts.length === 1 ? '' : 's'} · {cardCount} card{cardCount === 1 ? '' : 's'}
              {summary.hold > 0 ? ` · ${money(summary.hold, summary.currency)} on hold` : ''}
            </Text>
          </GradientBg>
        </View>

        {/* grouped tiles */}
        {GROUPS.map(g => (
          <View key={g.title}>
            <Text style={styles.sectionTitle}>{g.title}</Text>
            <View style={styles.grid}>
              {g.tiles.map(t => (
                <PressableScale key={t.key} style={[styles.tile, shadow.card, { width: tileW }]} onPress={() => t.go(navigation)}>
                  <View style={styles.tileIcon}>
                    <Icon name={t.icon} size={29} color={t.fg} />
                  </View>
                  <Text style={styles.tileLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                    {t.label}
                  </Text>
                </PressableScale>
              ))}
              {/* keep the last row left-aligned when the group doesn't fill it */}
              {Array.from({ length: (cols - (g.tiles.length % cols)) % cols }).map((_, i) => (
                <View key={`s${i}`} style={{ width: tileW }} />
              ))}
            </View>
          </View>
        ))}

        <SectionHeader title="Latest Activity" action="View All" onAction={() => navigation.navigate('Transactions')} />
        {loading && transactions.length === 0 ? (
          <SkeletonRows rows={3} />
        ) : transactions.length === 0 ? (
          <View style={[styles.emptyCard, shadow.card]}>
            <EmptyState title="No transactions yet" sub="Your payments and transfers will show up here." />
          </View>
        ) : (
          transactions.slice(0, 5).map(t => <TxnRow key={t.id} t={t} currency={currency} />)
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F1F5FF' },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },

  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginBottom: spacing.m, paddingTop: spacing.s },
  title: { fontSize: 20, fontWeight: '800', color: NAVY, letterSpacing: -0.3 },
  subtitle: { fontSize: 11.5, color: colors.textSecondary, marginTop: 1 },
  roundBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },

  balanceWrap: { borderRadius: 20 },
  balance: { borderRadius: 20, paddingHorizontal: spacing.ml, paddingVertical: spacing.m, overflow: 'hidden' },
  balanceGlow: { position: 'absolute', right: -40, top: -50, width: 160, height: 160, borderRadius: 80, backgroundColor: 'rgba(255,255,255,0.12)' },
  balanceHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  balanceLabel: { color: colors.onPrimary, fontSize: 12.5, fontWeight: '600' },
  currencyPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: radii.chip, paddingHorizontal: 8, paddingVertical: 3 },
  currencyText: { color: colors.onPrimary, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  balanceValue: { color: colors.onPrimary, fontSize: 26, fontWeight: '800', marginTop: 2, letterSpacing: -0.5 },
  balanceHint: { color: 'rgba(255,255,255,0.9)', fontSize: 10.5, marginTop: 2 },

  // the white tile is the only surface — the glyph sits on it in its own colour, no tinted chip
  sectionTitle: { fontSize: 14.5, fontWeight: '800', color: NAVY, marginTop: spacing.ml, marginBottom: spacing.s, letterSpacing: -0.2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.s },
  tile: { backgroundColor: colors.surface, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 3, alignItems: 'center', gap: 1 },
  tileIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { fontSize: 9.5, color: NAVY, textAlign: 'center', fontWeight: '700' },

  emptyCard: { backgroundColor: colors.surface, borderRadius: radii.xl, paddingHorizontal: spacing.base },
});
