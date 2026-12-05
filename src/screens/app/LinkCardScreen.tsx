// screens/app/LinkCardScreen.tsx — Pay → "Link Card" (user 2026-11-01: "link card ka alag sy icon lagao aur wahan
// per add card aur add … ana chaiye"; My Cards keeps only the cards). Everything that ADDS a card or an account lives
// here now: Add Card (Samilgo LinkCardActivity flow / BaaS link), Add Bank Account, Request a card.
// Samilgo has no "add bank account" API (the old app has none either — see CLAUDE.md), so on a Mobile PIN session
// that row says so honestly instead of opening a BaaS form that would answer 401.

import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon, { IconName } from '../../components/Icon';
import BackButton from '../../components/BackButton';
import { shadow } from '../../components/ui';
import { showAlert } from '../../components/AppModal';
import { colors, radii, spacing } from '../../theme';
import { useAppSelector } from '../../store';
import { useT } from '../../i18n';
import type { AppStackParamList } from '../../navigation/types';

type Nav = NativeStackNavigationProp<AppStackParamList>;
const NAVY = '#0A1E5A';

interface Row {
  key: string;
  icon: IconName;
  bg: string;
  fg: string;
  title: string;
  sub: string;
  go: () => void;
}

export default function LinkCardScreen() {
  const navigation = useNavigation<Nav>();
  const semOnly = useAppSelector(s => s.auth.semOnly);
  const baasLinked = useAppSelector(s => s.auth.baasLinked);
  const t = useT();

  const add: Row[] = [
    {
      key: 'card',
      icon: 'cardFill',
      bg: '#EEE6FF',
      fg: '#7B4DFF',
      title: t('Add Card'),
      sub: semOnly ? t('Bank · Gift · Discount · Loyalty · Coupon') : t('Link a debit or credit card'),
      go: () => navigation.navigate('AddCard', { kind: 'card' }),
    },
    {
      key: 'bank',
      icon: 'bankFill',
      bg: '#E4EEFF',
      fg: '#2E7CF6',
      title: t('Add Bank Account'),
      sub: t('Link your bank account to pay and top up'),
      go: () =>
        semOnly && !baasLinked
          ? showAlert(t('Add Bank Account'), t('Linking a bank account is coming soon.'))
          : navigation.navigate('AddCard', { kind: 'bank' }),
    },
  ];
  const request: Row[] = semOnly
    ? [
        {
          key: 'wallet',
          icon: 'walletFill',
          bg: '#FFF3D6',
          fg: '#F5A300',
          title: t('Request a card'),
          sub: t('A new AppO virtual wallet card'),
          go: () => navigation.navigate('RequestWallet'),
        },
      ]
    : [
        {
          key: 'apply',
          icon: 'cardsFill',
          bg: '#FFF3D6',
          fg: '#F5A300',
          title: t('Apply for a Card'),
          sub: t('Your AppO card, after KYC'),
          go: () => navigation.navigate('RequestCard'),
        },
        {
          key: 'virtual',
          icon: 'shieldFill',
          bg: '#E2F7E9',
          fg: '#1FAE55',
          title: t('Get a Virtual Card'),
          sub: t('Visa virtual card for online payments'),
          go: () => navigation.navigate('GetCard'),
        },
      ];

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>{t('Link Card')}</Text>
        <View style={{ width: 42 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={[styles.hero, shadow.card]}>
          <View style={styles.heroIcon}>
            <Icon name="linkFill" size={26} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.heroTitle}>{t('Link a card or account')}</Text>
            <Text style={styles.heroSub}>{t('Add the cards and accounts you want to pay with. Your cards are in My Cards.')}</Text>
          </View>
        </View>

        <Text style={styles.section}>{t('Add')}</Text>
        <Menu rows={add} />

        <Text style={styles.section}>{t('Get a new card')}</Text>
        <Menu rows={request} />

        <TouchableOpacity style={styles.myCards} onPress={() => navigation.navigate('Cards')} activeOpacity={0.8}>
          <Icon name="cardsFill" size={18} color={colors.primary} />
          <Text style={styles.myCardsText}>{t('Go to My Cards')}</Text>
          <Icon name="chevron" size={14} color={colors.primary} strokeWidth={2.2} />
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function Menu({ rows }: { rows: Row[] }) {
  return (
    <View style={[styles.card, shadow.card]}>
      {rows.map((r, i) => (
        <TouchableOpacity key={r.key} style={[styles.row, i > 0 && styles.line]} onPress={r.go} activeOpacity={0.7}>
          <View style={[styles.rowIcon, { backgroundColor: r.bg }]}>
            <Icon name={r.icon} size={20} color={r.fg} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.rowTitle} numberOfLines={1}>{r.title}</Text>
            <Text style={styles.rowSub} numberOfLines={2}>{r.sub}</Text>
          </View>
          <Icon name="chevron" size={16} color={colors.textTertiary} strokeWidth={2.2} />
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { height: 62, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.base },
  barTitle: { fontSize: 18, fontWeight: '800', color: NAVY },
  body: { paddingHorizontal: spacing.base, paddingBottom: spacing.giant },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: '#1E6BFF',
    borderRadius: radii.xxl,
    padding: spacing.base,
    marginTop: spacing.xs,
  },
  heroIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  heroTitle: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '800' },
  heroSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 3, lineHeight: 16 },
  section: { fontSize: 14, fontWeight: '800', color: NAVY, marginTop: spacing.xl, marginBottom: spacing.s },
  card: { backgroundColor: colors.surface, borderRadius: radii.xl, paddingHorizontal: spacing.base },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.ml },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E3E7EF' },
  rowIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 14.5, fontWeight: '700', color: NAVY },
  rowSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  myCards: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.s, marginTop: spacing.xl, paddingVertical: spacing.m },
  myCardsText: { color: colors.primary, fontSize: 14, fontWeight: '700' },
});
