// screens/app/TrackOrderScreen.tsx — tracking in the app's own design: the store with what was
// ordered, status + ETA, the four steps (received → preparing → picked up → delivered), the
// payment state and the driver when one is assigned.
// Live: GET /marketplace/orders/:id, re-read every 20 s while the screen is open (pull to refresh too).

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Icon from '../../components/Icon';
import { Chip, shadow } from '../../components/ui';
import { RoundButton } from '../../components/market';
import { colors, radii, spacing } from '../../theme';
import { marketplace, money2, MpOrder, storeName, storeThumb, TRACK_STEPS, trackIndex } from '../../services/marketplace';
import type { AppStackParamList } from '../../navigation/types';
import { awardXp } from '../../services/loyalty';
import BackButton from '../../components/BackButton';

type Props = NativeStackScreenProps<AppStackParamList, 'TrackOrder'>;

const POLL_MS = 20_000;

const STATUS_LABEL: Record<string, string> = {
  new: 'Order received',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  ready: 'Ready for pickup',
  out_for_delivery: 'On the way',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};
const PAY_LABEL: Record<string, string> = { pending: 'Pending', paid: 'Paid', failed: 'Failed', refunded: 'Refunded' };
const METHOD_LABEL: Record<string, string> = { cash: 'Cash on delivery', visa: 'Visa card', unionpay: 'UnionPay card', appo_wallet: 'AppO wallet' };

export default function TrackOrderScreen({ navigation, route }: Props) {
  const { orderId } = route.params;
  const [order, setOrder] = useState<MpOrder | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  /** orders already reported on this screen — the 20 s poll must not report the same order again */
  const awarded = useRef(new Set<string>());

  // loyalty XP once the order is really paid — never for a pending order (BaaS also refuses a repeat)
  useEffect(() => {
    if (order?.payment_status !== 'paid') return;
    const txn = `MKT-${order.order_number || order.id}`;
    if (awarded.current.has(txn)) return;
    awarded.current.add(txn);
    awardXp({ transactionId: txn, amount: order.total, currency: (order as any).currency, paymentType: 'marketplace_purchase', merchantName: (order as any).merchant_name });
  }, [order]);

  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) setError('');
      try {
        setOrder(await marketplace.order(orderId));
      } catch (e: any) {
        if (!quiet) setError(e?.message || 'Could not load this order.');
      }
    },
    [orderId],
  );

  useEffect(() => {
    load();
    const t = setInterval(() => load(true), POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  async function refresh() {
    setRefreshing(true);
    await load(true);
    setRefreshing(false);
  }

  const cancelled = order?.order_status === 'cancelled';
  const delivered = order?.order_status === 'delivered';
  const step = order ? trackIndex(order.order_status) : 0;
  const eta = !order ? '' : delivered ? 'Delivered' : cancelled ? 'Cancelled' : order.order_status === 'out_for_delivery' ? '10–15 min' : order.delivery_method === 'pickup' ? 'Ready for pickup soon' : '25–35 min';
  const when = order?.created_at ? new Date(order.created_at) : null;
  const paid = order?.payment_status === 'paid';
  const tone = cancelled ? 'danger' : delivered ? 'success' : 'primary';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Marketplace'))} />
        <View style={{ alignItems: 'center' }}>
          <Text style={styles.barTitle}>Track Order</Text>
          {order ? <Text style={styles.barSub}>{order.order_number}</Text> : null}
        </View>
        <RoundButton icon="rotate" onPress={refresh} label="Refresh" />
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}>
        {!order ? (
          <View style={styles.center}>
            {error ? (
              <>
                <Text style={styles.error}>{error}</Text>
                <TouchableOpacity onPress={() => load()} hitSlop={8} style={{ marginTop: spacing.m }}>
                  <Text style={styles.link}>Retry</Text>
                </TouchableOpacity>
              </>
            ) : (
              <ActivityIndicator color={colors.primary} />
            )}
          </View>
        ) : (
          <>
            {/* store + items */}
            <View style={[styles.card, shadow.card]}>
              <View style={styles.storeRow}>
                <Image source={storeThumb(order.merchant_id)} style={styles.storeImg} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.storeName}>{storeName(order.merchant_id)}</Text>
                  <Text style={styles.meta}>
                    Ordered {when ? when.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : ''}
                    {when ? ` at ${when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}` : ''}
                  </Text>
                </View>
              </View>
              <View style={styles.items}>
                {order.items.map((it, i) => (
                  <View key={`${it.product_id}-${i}`} style={styles.itemRow}>
                    <Text style={styles.item} numberOfLines={1}>
                      {it.quantity}x {it.description}
                    </Text>
                    <Text style={styles.itemPrice}>{money2(it.unit_price * it.quantity)}</Text>
                  </View>
                ))}
              </View>
            </View>

            {/* status + steps */}
            <View style={[styles.card, shadow.card]}>
              <View style={styles.statusRow}>
                <View>
                  <Text style={styles.label}>{delivered || cancelled ? 'Status' : 'Estimated time'}</Text>
                  <Text style={styles.eta}>{eta}</Text>
                </View>
                <Chip label={STATUS_LABEL[order.order_status] || order.order_status} tone={tone} />
              </View>
              {cancelled ? (
                <Text style={styles.cancelText}>This order was cancelled by the store.</Text>
              ) : (
                <View style={styles.steps}>
                  {TRACK_STEPS.map((s, i) => {
                    const done = i < step || delivered;
                    const current = i === step && !delivered;
                    const last = i === TRACK_STEPS.length - 1;
                    return (
                      <View key={s.key} style={styles.step}>
                        <View style={styles.stepRail}>
                          <View style={[styles.dot, (done || current) && styles.dotOn, current && styles.dotNow]}>
                            {done ? <Icon name="check" size={12} color={colors.onPrimary} strokeWidth={3} /> : current ? <View style={styles.dotInner} /> : null}
                          </View>
                          {!last ? <View style={[styles.rail, done && styles.railOn]} /> : null}
                        </View>
                        <Text style={[styles.stepText, (done || current) && styles.stepTextOn]}>{s.label}</Text>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>

            {/* payment */}
            <View style={[styles.card, shadow.card]}>
              <Row k="Total" v={money2(order.total)} />
              <Row k="Method" v={METHOD_LABEL[order.payment_method || ''] || order.payment_method || '—'} />
              <View style={[styles.row, { borderBottomWidth: 0 }]}>
                <Text style={styles.rowKey}>Payment</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.s }}>
                  <Chip label={PAY_LABEL[order.payment_status] || order.payment_status} tone={paid ? 'success' : order.payment_status === 'failed' ? 'danger' : 'warning'} />
                  {!paid && order.payment_link_url && order.payment_method !== 'cash' ? (
                    <TouchableOpacity onPress={() => Linking.openURL(order.payment_link_url!).catch(() => {})} hitSlop={8}>
                      <Text style={styles.link}>Pay now</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            </View>

            {/* driver */}
            {order.delivery_driver_name ? (
              <View style={[styles.card, styles.driver, shadow.card]}>
                <View style={styles.driverIcon}>
                  <Icon name="user" size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.storeName}>{order.delivery_driver_name}</Text>
                  <Text style={styles.meta}>Your delivery driver</Text>
                </View>
                {order.delivery_driver_phone ? (
                  <TouchableOpacity style={styles.callBtn} onPress={() => Linking.openURL(`tel:${order.delivery_driver_phone}`).catch(() => {})} accessibilityLabel="Call driver">
                    <Icon name="phone" size={18} color={colors.onPrimary} strokeWidth={2.2} />
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}

            {order.customer_address ? (
              <View style={styles.addrRow}>
                <Icon name="home" size={14} color={colors.textSecondary} />
                <Text style={styles.addr}>{order.customer_address}</Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowKey}>{k}</Text>
      <Text style={styles.rowVal}>{v}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, paddingHorizontal: spacing.base },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  barSub: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  body: { padding: spacing.base, paddingTop: spacing.s, paddingBottom: spacing.giant2 },
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  card: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, marginBottom: spacing.s },
  storeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  storeImg: { width: 56, height: 56, borderRadius: radii.lg, backgroundColor: '#EEF2F8' },
  storeName: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  meta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  items: { marginTop: spacing.m, borderTopWidth: 1, borderTopColor: colors.borderSubtle, paddingTop: spacing.s, gap: 6 },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.m },
  item: { flex: 1, fontSize: 13, color: colors.textPrimary },
  itemPrice: { fontSize: 13, color: colors.textSecondary },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 13, color: colors.textSecondary, fontWeight: '600' },
  eta: { fontSize: 20, fontWeight: '700', color: colors.textPrimary, marginTop: 2 },
  cancelText: { fontSize: 13, color: colors.error, marginTop: spacing.m },
  steps: { marginTop: spacing.base },
  step: { flexDirection: 'row', gap: spacing.m, minHeight: 40 },
  stepRail: { width: 26, alignItems: 'center' },
  dot: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderAlt, alignItems: 'center', justifyContent: 'center' },
  dotOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  dotNow: { backgroundColor: colors.surface, borderWidth: 2 },
  dotInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  rail: { flex: 1, width: 2, backgroundColor: colors.stepLine, marginVertical: 2 },
  railOn: { backgroundColor: colors.primary },
  stepText: { flex: 1, fontSize: 13, color: colors.textSecondary, paddingTop: 4, paddingBottom: 12 },
  stepTextOn: { color: colors.textPrimary, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.ms, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  rowKey: { color: colors.textSecondary, fontSize: 13 },
  rowVal: { color: colors.textPrimary, fontSize: 13, fontWeight: '600' },
  link: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  driver: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  driverIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  callBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
  addrRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', marginTop: spacing.s, paddingHorizontal: spacing.xs },
  addr: { flex: 1, fontSize: 12, color: colors.textSecondary },
  error: { color: colors.error, fontSize: 13, textAlign: 'center' },
});
