// screens/app/OrderPlacedScreen.tsx — the confirmation in the app's own design (the Cash In result
// step): green check, "Order placed", the order facts, Track Order. It says what really happened:
// the store has the order; cash is paid on delivery, a card / wallet payment stays pending until
// the payment link is completed (the service confirms it, not the app).

import React, { useEffect } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { shadow } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import type { AppStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../store';
import { marketplace } from '../../services/marketplace';
import { awardXp } from '../../services/loyalty';
import BackButton from '../../components/BackButton';

type Props = NativeStackScreenProps<AppStackParamList, 'OrderPlaced'>;

const METHOD_LABEL: Record<string, string> = { cash: 'Cash on delivery', visa: 'Visa card', unionpay: 'UnionPay card', appo_wallet: 'AppO wallet' };

export default function OrderPlacedScreen({ navigation, route }: Props) {
  const { orderId, orderNumber, paid, method, paymentUrl } = route.params;
  const cash = method === 'cash';
  const userId = useAppSelector(s => s.session.user?.id);

  // AppO Rewards: marketplace XP only when the payment really went through (same once-key as
  // TrackOrder, so an order is never counted twice). The total comes from the order itself.
  useEffect(() => {
    if (!paid || !userId) return;
    marketplace
      .order(orderId)
      .then(o => {
        if (o?.payment_status === 'paid')
          awardXp({ transactionId: `MKT-${o.order_number || orderId}`, amount: o.total, currency: (o as any).currency, paymentType: 'marketplace_purchase', merchantName: (o as any).merchant_name });
      })
      .catch(() => {});
  }, [paid, orderId, userId]);
  const sub = paid
    ? `Your ${METHOD_LABEL[method] || method} payment went through. The store is getting your order ready.`
    : cash
      ? 'The store has your order. Pay the driver in cash when it arrives.'
      : `The store has your order. Your ${METHOD_LABEL[method] || method} payment is pending until it is confirmed${paymentUrl ? ' — you can complete it now' : ''}.`;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <BackButton onPress={() => navigation.navigate('Marketplace')} />
      </View>
      <View style={styles.center}>
        <View style={styles.successIcon}>
          <Icon name="check" size={34} color={colors.onPrimary} strokeWidth={2.4} />
        </View>
        <Text style={styles.title}>Order placed</Text>
        <Text style={styles.sub}>{sub}</Text>
        <View style={[styles.card, shadow.card]}>
          <Row k="Order" v={orderNumber} />
          <Row k="Payment" v={METHOD_LABEL[method] || method} />
          <Row k="Status" v={paid ? 'Paid' : cash ? 'Pay on delivery' : 'Payment pending'} last />
        </View>
      </View>

      <View style={styles.foot}>
        {!paid && paymentUrl ? <PrimaryButton title="Complete Payment" variant="ghost" onPress={() => Linking.openURL(paymentUrl).catch(() => {})} /> : null}
        <PrimaryButton title="Track Order" onPress={() => navigation.replace('TrackOrder', { orderId })} />
        <TouchableOpacity style={styles.link} onPress={() => navigation.navigate('Marketplace')} hitSlop={8}>
          <Text style={styles.linkText}>Back to Marketplace</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

function Row({ k, v, last }: { k: string; v: string; last?: boolean }) {
  return (
    <View style={[styles.row, last && { borderBottomWidth: 0 }]}>
      <Text style={styles.rowKey}>{k}</Text>
      <Text style={styles.rowVal}>{v}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  topBar: { paddingHorizontal: spacing.base, paddingTop: spacing.s },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.base },
  successIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.base },
  title: { fontSize: 20, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.s },
  sub: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', lineHeight: 20, maxWidth: 300 },
  card: { alignSelf: 'stretch', backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, marginTop: spacing.xl },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.ms, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  rowKey: { color: colors.textSecondary, fontSize: 13 },
  rowVal: { color: colors.textPrimary, fontSize: 13, fontWeight: '600', maxWidth: '60%', textAlign: 'right' },
  foot: { padding: spacing.base, gap: spacing.s },
  link: { alignSelf: 'center', paddingVertical: 6 },
  linkText: { color: colors.primary, fontWeight: '700', fontSize: 13 },
});
