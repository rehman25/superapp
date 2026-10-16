// screens/app/TransactionsScreen.tsx — History (portal: Transactions page — date, description,
// Credit/Debit, amount, status, running balance) from the portal session's GET /transactions,
// grouped by day with search and Credit / Debit / Pending filters.

import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute } from '@react-navigation/native';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import { EmptyState, shadow } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { humanize, isCredit, loadSession, money, prettyDate, primaryCurrency, txnTitle } from '../../store/sessionSlice';
import type { Transaction } from '../../services/portalApi';

type Filter = 'all' | 'credit' | 'debit' | 'pending';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'credit', label: 'Credit' },
  { key: 'debit', label: 'Debit' },
  { key: 'pending', label: 'Pending' },
];

function dayKey(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'Earlier';
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, today)) return 'Today';
  if (same(d, y)) return 'Yesterday';
  return prettyDate(iso);
}

export function TxnRow({ t, currency, onPress }: { t: Transaction; currency: string; onPress?: () => void }) {
  const credit = isCredit(t);
  const pending = /pending|processing/i.test(t.status || '');
  const failed = /fail|declin|revers|cancel/i.test(t.status || '');
  const color = failed ? colors.textTertiary : credit ? colors.success : colors.error;
  return (
    <TouchableOpacity style={[styles.row, shadow.card]} activeOpacity={0.8} onPress={onPress} disabled={!onPress}>
      <View style={styles.rowIcon}>
        <Icon name={credit ? 'receive' : 'send'} size={18} color={colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowName} numberOfLines={1}>
          {txnTitle(t)}
        </Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          {humanize(t.type)}
          {t.channel ? ` · ${humanize(t.channel)}` : ''}
          {pending ? ' · Pending' : failed ? ` · ${humanize(t.status)}` : ''}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={[styles.rowAmount, { color }]}>
          {credit ? '+' : '-'}
          {money(Math.abs(Number(t.amount) || 0), t.currency || currency)}
        </Text>
        {t.balance_after != null ? <Text style={styles.rowBal}>Bal {money(t.balance_after, t.currency || currency)}</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

export default function TransactionsScreen() {
  const route = useRoute<any>();
  const qrOnly = !!route.params?.qr; // portal "QR History"
  const dispatch = useAppDispatch();
  const { transactions, accounts, loading } = useAppSelector(s => s.session);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(false);
  const currency = primaryCurrency(accounts);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await dispatch(loadSession());
    setRefreshing(false);
  }, [dispatch]);

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const rows = transactions.filter(t => {
      if (qrOnly && !/qr/i.test(`${t.channel || ''} ${t.type || ''} ${t.description || ''}`)) return false;
      if (filter === 'credit' && !isCredit(t)) return false;
      if (filter === 'debit' && isCredit(t)) return false;
      if (filter === 'pending' && !/pending|processing/i.test(t.status || '')) return false;
      if (!needle) return true;
      return `${txnTitle(t)} ${t.type} ${t.reference} ${t.amount} ${t.counterparty_name || ''}`.toLowerCase().includes(needle);
    });
    const map = new Map<string, Transaction[]>();
    for (const t of rows) {
      const k = dayKey(t.created_at);
      map.set(k, [...(map.get(k) || []), t]);
    }
    return [...map.entries()];
  }, [transactions, q, filter, qrOnly]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>{qrOnly ? 'QR History' : 'Transactions'}</Text>
        <View style={{ width: 44 }} />
      </View>

      <View style={styles.search}>
        <Icon name="search" size={18} color={colors.textIconGrey} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search transactions" placeholderTextColor={colors.textHint} style={styles.searchInput} />
      </View>
      <View style={styles.chips}>
        {FILTERS.map(f => (
          <TouchableOpacity key={f.key} style={[styles.chip, filter === f.key && styles.chipOn]} onPress={() => setFilter(f.key)}>
            <Text style={[styles.chipText, filter === f.key && styles.chipTextOn]}>{f.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing || loading} onRefresh={refresh} tintColor={colors.primary} />}>
        {groups.length === 0 ? (
          <EmptyState icon="statement" title={qrOnly ? 'No QR payments yet' : 'No transactions yet'} sub={qrOnly ? 'Payments you make by scanning a QR will be listed here.' : 'Your payments, transfers and deposits will show up here.'} />
        ) : (
          groups.map(([day, rows]) => (
            <View key={day}>
              <Text style={styles.day}>{day}</Text>
              {rows.map(t => (
                <TxnRow key={t.id} t={t} currency={currency} />
              ))}
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, height: 46, borderRadius: radii.lg, backgroundColor: colors.surface, paddingHorizontal: spacing.base, marginHorizontal: spacing.base },
  searchInput: { flex: 1, fontSize: 14, color: colors.textInput, padding: 0 },
  chips: { flexDirection: 'row', gap: spacing.s, paddingHorizontal: spacing.base, paddingVertical: spacing.m },
  chip: { paddingHorizontal: spacing.base, height: 32, borderRadius: radii.chip, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.primary },
  chipText: { fontSize: 13, color: colors.textInput, fontWeight: '500' },
  chipTextOn: { color: colors.onPrimary },
  body: { paddingHorizontal: spacing.base, paddingBottom: spacing.giant2 },
  day: { fontSize: 12, fontWeight: '700', color: colors.textSecondary, marginTop: spacing.base, marginBottom: spacing.s, textTransform: 'uppercase', letterSpacing: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.m, marginBottom: spacing.s },
  rowIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  rowName: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  rowMeta: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  rowAmount: { fontSize: 14, fontWeight: '700' },
  rowBal: { fontSize: 10, color: colors.textTertiary, marginTop: 2 },
  empty: { alignItems: 'center', paddingTop: spacing.giant3, gap: spacing.m },
  emptyText: { color: colors.textSecondary, fontSize: 14 },
});
