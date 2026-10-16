// screens/app/NotificationsScreen.tsx — Figma "Notifications" (68/69): two tabs — Payments
// (one entry per transaction, from the portal session) and All Notifications — the customer's
// real push history (GET /push/history/:user_id, Push Notification API v1.0); while that is
// empty the bundled AppO announcements are shown instead.

import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { portal, PushHistoryItem } from '../../services/portalApi';
import BackButton from '../../components/BackButton';
import Icon, { IconName } from '../../components/Icon';
import { EmptyState } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import { useAppSelector } from '../../store';
import { humanize, isCredit, money, prettyDate, primaryCurrency, txnTitle } from '../../store/sessionSlice';

type Tab = 'payments' | 'all';

/** icon per the push guide's notification types */
const TYPE_ICON: Record<string, IconName> = { badge: 'crown', reward: 'giftFill', payment: 'coinsFill', order: 'truck', streak: 'flameFill' };

export default function NotificationsScreen() {
  const { transactions, accounts, user } = useAppSelector(s => s.session);
  const [tab, setTab] = useState<Tab>('payments');
  const currency = primaryCurrency(accounts);
  const [history, setHistory] = useState<PushHistoryItem[]>([]);
  const [busy, setBusy] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!user?.id) return;
    setBusy(true);
    try {
      setHistory(await portal.push.history(user.id));
    } catch {
      /* the bundled announcements stay */
    } finally {
      setBusy(false);
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      loadHistory();
    }, [loadHistory]),
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>Notifications</Text>
        <View style={{ width: 44 }} />
      </View>
      <View style={styles.tabs}>
        {(
          [
            { key: 'payments', label: 'Payments' },
            { key: 'all', label: 'All Notifications' },
          ] as { key: Tab; label: string }[]
        ).map(t => (
          <TouchableOpacity key={t.key} style={[styles.tab, tab === t.key && styles.tabOn]} onPress={() => setTab(t.key)}>
            <Text style={[styles.tabText, tab === t.key && styles.tabTextOn]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <ScrollView contentContainerStyle={styles.body} refreshControl={<RefreshControl refreshing={busy && history.length > 0} onRefresh={loadHistory} tintColor={colors.primary} />}>
        {tab === 'payments' ? (
          transactions.length === 0 ? (
            <Text style={styles.empty}>No payment notifications yet.</Text>
          ) : (
            transactions.slice(0, 30).map(t => {
              const credit = isCredit(t);
              return (
                <View key={t.id} style={styles.item}>
                  <View style={styles.itemIcon}>
                    <Icon name={credit ? 'receive' : 'send'} size={18} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{txnTitle(t)}</Text>
                    <Text style={styles.itemBody}>
                      {credit ? 'Received' : 'Paid'} {money(Math.abs(Number(t.amount) || 0), t.currency || currency)} · {humanize(t.type)}
                      {t.status && t.status !== 'completed' ? ` · ${humanize(t.status)}` : ''}
                    </Text>
                    <Text style={styles.itemDate}>{prettyDate(t.created_at)}</Text>
                  </View>
                </View>
              );
            })
          )
        ) : history.length > 0 ? (
          history.map((n, i) => (
            <View key={String(n.id ?? i)} style={styles.item}>
              <View style={styles.itemIcon}>
                <Icon name={TYPE_ICON[String(n.notification_type || '').toLowerCase()] || 'bell'} size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle}>{n.title}</Text>
                <Text style={styles.itemBody}>{n.body}</Text>
                {n.created_at ? <Text style={styles.itemDate}>{prettyDate(n.created_at)}</Text> : null}
              </View>
            </View>
          ))
        ) : (
          // No bundled announcements: the list shows what /push/history returns, nothing else.
          <EmptyState
            icon="bell"
            title={busy ? 'Loading notifications…' : 'No notifications yet'}
            sub="Payment alerts, rewards and order updates from AppO will appear here."
          />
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
  tabs: { flexDirection: 'row', gap: spacing.s, paddingHorizontal: spacing.base, paddingBottom: spacing.m },
  tab: { flex: 1, height: 38, borderRadius: radii.chip, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.primary },
  tabText: { fontSize: 13, fontWeight: '600', color: colors.textInput },
  tabTextOn: { color: colors.onPrimary },
  body: { paddingHorizontal: spacing.base, paddingBottom: spacing.giant2 },
  empty: { color: colors.textSecondary, fontSize: 13, paddingVertical: spacing.xl, textAlign: 'center' },
  item: { flexDirection: 'row', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.base, marginBottom: spacing.s },
  itemIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  itemBody: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  itemDate: { fontSize: 11, color: colors.textTertiary, marginTop: 4 },
});
