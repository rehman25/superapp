// screens/app/LifestyleScreen.tsx — "Lifestyle" tab, per the reference design:
// Travel / Lifestyle Services / Bill Payments icon rows + "Your Trips".
// PLACEHOLDER content — no lifestyle/travel API exists in the spec yet.

import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon, { IconName } from '../../components/Icon';
import { colors, radii, spacing } from '../../theme';
import { showAlert } from '../../components/AppModal';
import BackButton from '../../components/BackButton';

// solid glyphs in their own colour, like Home's services grid
type Item = { label: string; icon: IconName; bg: string; fg: string };
const T = {
  blue: { bg: '#E4EEFF', fg: '#2E7CF6' },
  green: { bg: '#E2F7E9', fg: '#1FAE55' },
  purple: { bg: '#EEE6FF', fg: '#7B4DFF' },
  orange: { bg: '#FFEEDD', fg: '#FF7A00' },
  red: { bg: '#FFE4E2', fg: '#F03B2E' },
  amber: { bg: '#FFF3D6', fg: '#F5A300' },
  pink: { bg: '#FFE3F1', fg: '#F0288C' },
  rose: { bg: '#FFE4EA', fg: '#FF3B6B' },
  grey: { bg: '#EEF1F7', fg: '#64748B' },
};
const TRAVEL: Item[] = [
  { label: 'Flights', icon: 'planeFill', ...T.blue }, { label: 'Hotels', icon: 'hotelFill', ...T.purple },
  { label: 'Trains', icon: 'trainFill', ...T.green }, { label: 'Bus', icon: 'busFill', ...T.orange },
  { label: 'Cabs', icon: 'taxiFill', ...T.amber },
];
const SERVICES: Item[] = [
  { label: 'Movies', icon: 'filmFill', ...T.pink }, { label: 'Events', icon: 'ticketFill', ...T.rose },
  { label: 'Gaming', icon: 'gamepadFill', ...T.purple }, { label: 'Wellness', icon: 'heartFill', ...T.rose },
  { label: 'More', icon: 'dotsFill', ...T.grey },
];
const BILLS: Item[] = [
  { label: 'Mobile', icon: 'topupFill', ...T.red }, { label: 'Electricity', icon: 'boltFill', ...T.amber },
  { label: 'Gas', icon: 'flameFill', ...T.orange }, { label: 'Water', icon: 'dropFill', ...T.blue },
  { label: 'More', icon: 'dotsFill', ...T.grey },
];

function IconRow({ title, items }: { title: string; items: Item[] }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.row}>
        {items.map(it => (
          <TouchableOpacity key={it.label} style={styles.item} activeOpacity={0.75}
            onPress={() => showAlert(it.label, 'Coming in the next build phase.')}>
            <View style={[styles.itemIcon, { backgroundColor: it.bg }]}>
              <Icon name={it.icon} size={26} color={it.fg} />
            </View>
            <Text style={styles.itemLabel}>{it.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

export default function LifestyleScreen() {
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.head}>
          <BackButton home />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title}>Lifestyle</Text>
            <Text style={styles.subtitle}>Everything you need, all in one place.</Text>
          </View>
        </View>

        <View style={styles.search}>
          <Icon name="search" size={18} color={colors.textIconGrey} />
          <Text style={styles.searchText}>Search flights, hotels, movies…</Text>
        </View>

        <IconRow title="Travel" items={TRAVEL} />
        <IconRow title="Lifestyle Services" items={SERVICES} />
        <IconRow title="Bill Payments" items={BILLS} />

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Your Trips</Text>
          <TouchableOpacity style={styles.trip} activeOpacity={0.85}>
            <View style={styles.tripIcon}>
              <Icon name="planeFill" size={22} color="#2E7CF6" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.tripRoute}>Panama City → Miami</Text>
              <Text style={styles.tripMeta}>Flight · 12 Sep 2026 · 08:45 AM</Text>
            </View>
            <Icon name="chevron" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        </View>
        <Text style={styles.note}>Sample data — lifestyle/travel APIs not yet provided in the spec.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  title: { fontSize: 22, fontWeight: '700', color: colors.textPrimary },
  subtitle: { fontSize: 13, color: colors.textSecondary, marginTop: 2, marginBottom: spacing.base },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, height: 46, borderRadius: radii.lg, backgroundColor: colors.surface, paddingHorizontal: spacing.base },
  searchText: { color: colors.textHint, fontSize: 14 },
  section: { marginTop: spacing.xl },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.m },
  row: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.m },
  item: { alignItems: 'center', width: 58, gap: spacing.s },
  itemIcon: { width: 46, height: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  itemLabel: { fontSize: 10.5, color: colors.textInput, textAlign: 'center' },
  trip: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base },
  tripIcon: { width: 44, height: 44, borderRadius: 13, backgroundColor: '#E4EEFF', alignItems: 'center', justifyContent: 'center' },
  tripRoute: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  tripMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  note: { textAlign: 'center', fontSize: 11, color: colors.textTertiary, marginTop: spacing.xl },
});
