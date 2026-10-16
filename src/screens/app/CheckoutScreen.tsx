// screens/app/CheckoutScreen.tsx — Payment in the app's own design (the Cash In screen's method
// list): how to pay (Cash on delivery, Visa, UnionPay, AppO wallet), which card / account, the
// order summary, then Pay & Confirm.
// Live: POST /marketplace/orders (merchant_id, customer, items, delivery_service, payment_method)
// then, for a card or wallet, POST /marketplace/orders/:id/payment-link. The service records the
// payment as pending until the merchant / gateway confirms it, and the app says so.

import React, { useEffect, useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { CommonActions } from '@react-navigation/native';
import Icon, { IconName } from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { shadow } from '../../components/ui';

import { images } from '../../assets';
import { brandLogos } from '../../assets/home';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { cartSubtotal, clearCart } from '../../store/cartSlice';
import { cardLast4 } from '../../services/portalApi';
import { marketplace, money2, num, TAX_RATE } from '../../services/marketplace';
import { rememberOrder } from '../../services/myOrders';
import type { AppStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';
import BackButton from '../../components/BackButton';

type Props = NativeStackScreenProps<AppStackParamList, 'Checkout'>;

type MethodKey = 'cash' | 'visa' | 'unionpay' | 'appo_wallet';

const METHODS: { key: MethodKey; name: string; description: string; icon?: IconName; logo?: any; logoW: number; logoH: number }[] = [
  { key: 'cash', name: 'Cash on Delivery', description: 'Pay the driver when the order arrives', icon: 'handCash', logoW: 0, logoH: 0 },
  { key: 'visa', name: 'Visa Card', description: 'Pay with your AppO Visa card', logo: brandLogos.visa, logoW: 34, logoH: 12 },
  { key: 'unionpay', name: 'UnionPay Card', description: 'Pay with your AppO UnionPay card', logo: brandLogos.unionClean, logoW: 30, logoH: 19 },
  { key: 'appo_wallet', name: 'AppO Wallet', description: 'Pay from your AppO account balance', logo: images.appoEmblem, logoW: 26, logoH: 26 },
];

interface Source {
  id: string;
  title: string;
  sub: string;
}

export default function CheckoutScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const cart = useAppSelector(s => s.cart);
  const session = useAppSelector(s => s.session);
  const [method, setMethod] = useState<MethodKey>('cash');
  const [sourceId, setSourceId] = useState<string>('');
  const [fee, setFee] = useState(0);
  const [serviceId, setServiceId] = useState<number | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    marketplace
      .deliveryServices()
      .then(d => {
        if (d[0]) {
          setFee(num(d[0].base_fee));
          setServiceId(d[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const subtotal = cartSubtotal(cart);
  const tax = Math.round(subtotal * TAX_RATE * 100) / 100;
  const total = subtotal + tax + fee;

  // what the customer can pay from, per method (the portal's cards, Visa cards and accounts)
  const sources = useMemo<Source[]>(() => {
    if (method === 'visa') {
      return session.visaCards.map(c => ({
        id: c.id,
        title: `VISA •••• ${c.last4 || (c.masked_number || c.card_number || '').replace(/\D/g, '').slice(-4) || '••••'}`,
        sub: c.balance != null ? `Balance ${money2(c.balance)}` : c.cardholder_name || 'Visa card',
      }));
    }
    if (method === 'unionpay') {
      return session.cards
        .filter(c => (c.network || '').toLowerCase() !== 'visa')
        .map(c => ({ id: c.id, title: `UnionPay •••• ${cardLast4(c)}`, sub: [c.card_type, c.status].filter(Boolean).join(' · ') }));
    }
    if (method === 'appo_wallet') {
      return session.accounts.map(a => ({
        id: a.id,
        title: `${a.account_type ? a.account_type[0].toUpperCase() + a.account_type.slice(1) : 'Account'} •••• ${a.account_number.slice(-4)}`,
        sub: `Available ${num(a.available_balance ?? a.balance).toFixed(2)} ${a.currency || 'USD'}`,
      }));
    }
    return [];
  }, [method, session.visaCards, session.cards, session.accounts]);

  useEffect(() => {
    setSourceId(sources[0]?.id || '');
  }, [sources]);

  const needsSource = method !== 'cash';
  const canPay = cart.lines.length > 0 && !busy && (!needsSource || !!sourceId);

  async function payAndConfirm() {
    if (!cart.merchantId || !cart.lines.length) return;
    const user = session.user;
    setBusy(true);
    try {
      const order = await marketplace.createOrder({
        merchant_id: cart.merchantId,
        customer_name: user?.full_name || user?.email || 'AppO customer',
        customer_phone: user?.phone || undefined,
        customer_email: user?.email || undefined,
        customer_address: cart.address || undefined,
        items: cart.lines.map(l => ({ product_id: l.product.id, description: l.product.name, quantity: l.qty, unit_price: num(l.product.price) })),
        delivery_service: serviceId,
        delivery_method: 'delivery',
        payment_method: method,
        notes: needsSource && sourceId ? `Paid from AppO app · ${method} · ${sourceId}` : 'Ordered from AppO app',
      });
      let paymentUrl: string | undefined;
      if (needsSource) {
        try {
          const link = await marketplace.paymentLink(order.id);
          paymentUrl = link?.payment_link_url || order.payment_link_url || undefined;
        } catch {
          paymentUrl = order.payment_link_url || undefined;
        }
      }
      await rememberOrder({
        id: order.id,
        number: order.order_number,
        merchantId: order.merchant_id,
        store: cart.storeName,
        total: order.total,
        items: cart.lines.reduce((n, l) => n + l.qty, 0),
        method,
        createdAt: order.created_at || new Date().toISOString(),
      });
      dispatch(clearCart());
      // drop the shopping screens so Back from the confirmation returns to the Marketplace, not the empty cart
      const params = { orderId: order.id, orderNumber: order.order_number, paid: order.payment_status === 'paid', method, paymentUrl };
      navigation.dispatch(state => {
        const shopping = ['Store', 'Product', 'Cart', 'Checkout'];
        const routes = state.routes.filter(r => !shopping.includes(r.name)).map(r => ({ name: r.name, params: r.params } as any));
        return CommonActions.reset({ index: routes.length, routes: [...routes, { name: 'OrderPlaced', params }] });
      });
    } catch (e: any) {
      showAlert('Order not placed', e?.message || 'The store could not take the order. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const sourceLabel = method === 'appo_wallet' ? 'Pay from account' : 'Pay with card';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <View style={{ alignItems: 'center' }}>
          <Text style={styles.barTitle}>Payment</Text>
          <Text style={styles.barSub}>
            {cart.storeName} · {money2(total)}
          </Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>How would you like to pay?</Text>
        {METHODS.map(m => {
          const on = m.key === method;
          return (
            <TouchableOpacity key={m.key} style={[styles.method, shadow.card, on && styles.methodOn]} onPress={() => setMethod(m.key)} accessibilityLabel={`Pay with ${m.name}`}>
              <View style={styles.methodIcon}>
                {m.logo ? <Image source={m.logo} style={{ width: m.logoW, height: m.logoH }} resizeMode="contain" /> : <Icon name={m.icon!} size={20} color={colors.primary} />}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.methodName}>{m.name}</Text>
                <Text style={styles.methodDesc}>{m.description}</Text>
              </View>
              {on ? <Icon name="check" size={18} color={colors.primary} /> : null}
            </TouchableOpacity>
          );
        })}

        {needsSource ? (
          <>
            <Text style={styles.label}>{sourceLabel}</Text>
            {sources.length === 0 ? (
              <Text style={styles.note}>{method === 'appo_wallet' ? 'No AppO account yet — open one to pay from your wallet.' : `No ${method === 'visa' ? 'Visa' : 'UnionPay'} card yet — add one to pay with it.`}</Text>
            ) : (
              sources.map(s => {
                const on = s.id === sourceId;
                return (
                  <TouchableOpacity key={s.id} style={[styles.option, on && styles.optionOn]} onPress={() => setSourceId(s.id)}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.optionText}>{s.title}</Text>
                      <Text style={styles.optionSub}>{s.sub}</Text>
                    </View>
                    {on ? <Icon name="check" size={18} color={colors.primary} /> : null}
                  </TouchableOpacity>
                );
              })
            )}
            <TouchableOpacity
              style={styles.addNew}
              hitSlop={6}
              onPress={() => (method === 'appo_wallet' ? navigation.navigate('OpenAccount') : navigation.navigate('GetCard', { network: method === 'visa' ? 'visa' : 'unionpay' }))}>
              <Icon name="plus" size={14} color={colors.primary} strokeWidth={2.4} />
              <Text style={styles.link}>{method === 'appo_wallet' ? 'Open an account' : 'Add new card'}</Text>
            </TouchableOpacity>
          </>
        ) : null}

        <Text style={styles.label}>Order summary</Text>
        <View style={[styles.card, shadow.card]}>
          {cart.lines.map(l => (
            <Row key={l.product.id} k={`${l.qty}x ${l.product.name}`} v={money2(num(l.product.price) * l.qty)} />
          ))}
          <Row k="Subtotal" v={money2(subtotal)} />
          <Row k="ITBMS (7%)" v={money2(tax)} />
          <Row k="Delivery" v={fee ? money2(fee) : 'Free'} />
          <Row k="Total" v={money2(total)} total />
          {cart.address ? (
            <View style={styles.addrRow}>
              <Icon name="home" size={14} color={colors.textSecondary} />
              <Text style={styles.addr} numberOfLines={2}>{cart.address}</Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={styles.foot}>
        <PrimaryButton title={`Pay & Confirm · ${money2(total)}`} disabled={!canPay} loading={busy} onPress={payAndConfirm} />
      </View>
    </SafeAreaView>
  );
}

function Row({ k, v, total }: { k: string; v: string; total?: boolean }) {
  return (
    <View style={[styles.row, total && styles.rowTotal]}>
      <Text style={[styles.rowKey, total && styles.rowKeyTotal]} numberOfLines={1}>{k}</Text>
      <Text style={[styles.rowVal, total && styles.rowValTotal]}>{v}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, paddingHorizontal: spacing.base },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  barSub: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  body: { padding: spacing.base, paddingTop: spacing.s, paddingBottom: spacing.base },
  title: { fontSize: 20, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.m },
  method: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, marginBottom: spacing.s, borderWidth: 1.5, borderColor: colors.surface },
  methodOn: { borderColor: colors.primary },
  methodIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  methodName: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  methodDesc: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  label: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.base, marginBottom: spacing.sm, fontWeight: '600' },
  note: { fontSize: 12, color: colors.textSecondary, marginTop: spacing.xs },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.m, marginBottom: spacing.s, borderWidth: 1.5, borderColor: colors.surface },
  optionOn: { borderColor: colors.primary },
  optionText: { fontSize: 14, color: colors.textPrimary, fontWeight: '600' },
  optionSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  addNew: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 4 },
  link: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  card: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.m, paddingVertical: spacing.ms, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  rowTotal: { borderBottomWidth: 0, paddingBottom: 0 },
  rowKey: { flex: 1, color: colors.textSecondary, fontSize: 13 },
  rowVal: { color: colors.textPrimary, fontSize: 13, fontWeight: '600' },
  rowKeyTotal: { color: colors.textPrimary, fontSize: 15, fontWeight: '700' },
  rowValTotal: { fontSize: 18, fontWeight: '800', color: colors.primary },
  addrRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', marginTop: spacing.s },
  addr: { flex: 1, fontSize: 12, color: colors.textSecondary },
  foot: { paddingHorizontal: spacing.base, paddingTop: spacing.s, paddingBottom: spacing.s },
});
