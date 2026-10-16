// screens/app/CartScreen.tsx — the cart in the app's own design: the lines (photo, name, unit,
// − qty +, remove), the delivery address, the totals (subtotal · ITBMS 7 % · delivery — the same
// maths the service applies) and Place Order.

import React, { useEffect, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { EmptyState, shadow } from '../../components/ui';
import { QtyStepper } from '../../components/market';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { cartCount, cartSubtotal, removeLine, setAddress, setQty } from '../../store/cartSlice';
import { marketplace, money2, num, productImage, TAX_RATE } from '../../services/marketplace';
import type { AppStackParamList } from '../../navigation/types';
import BackButton from '../../components/BackButton';

type Props = NativeStackScreenProps<AppStackParamList, 'Cart'>;

export default function CartScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const cart = useAppSelector(s => s.cart);
  const [fee, setFee] = useState(0);
  const [editing, setEditing] = useState(!cart.address);
  const [draft, setDraft] = useState(cart.address);

  useEffect(() => {
    marketplace
      .deliveryServices()
      .then(d => setFee(d[0] ? num(d[0].base_fee) : 0))
      .catch(() => setFee(0));
  }, []);

  const count = cartCount(cart);
  const subtotal = cartSubtotal(cart);
  const tax = Math.round(subtotal * TAX_RATE * 100) / 100;
  const total = subtotal + tax + (cart.lines.length ? fee : 0);
  const address = (editing ? draft : cart.address).trim();

  function saveAddress() {
    dispatch(setAddress(draft.trim()));
    setEditing(false);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <View style={{ alignItems: 'center' }}>
          <Text style={styles.barTitle}>Cart</Text>
          {cart.lines.length ? (
            <Text style={styles.barSub}>
              {count} item{count === 1 ? '' : 's'} · {cart.storeName}
            </Text>
          ) : null}
        </View>
        <View style={{ width: 40 }} />
      </View>

      {cart.lines.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState icon="cart" title="Your cart is empty" sub="Add products from a store to place an order." />
          <PrimaryButton title="Browse stores" variant="ghost" onPress={() => navigation.navigate('Marketplace')} style={{ marginTop: spacing.s }} />
        </View>
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {cart.lines.map(l => (
              <View key={l.product.id} style={[styles.line, shadow.card]}>
                <Image source={productImage(l.product)} style={styles.lineImg} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.lineName} numberOfLines={2}>{l.product.name}</Text>
                  <Text style={styles.lineUnit} numberOfLines={1}>
                    {money2(l.product.price)}
                    {l.product.unit ? ` / ${l.product.unit}` : ''}
                  </Text>
                  <View style={styles.lineFoot}>
                    <Text style={styles.linePrice}>{money2(num(l.product.price) * l.qty)}</Text>
                    <QtyStepper small value={l.qty} onChange={n => dispatch(setQty({ productId: l.product.id, qty: n }))} />
                  </View>
                </View>
                <TouchableOpacity style={styles.remove} onPress={() => dispatch(removeLine(l.product.id))} hitSlop={8} accessibilityLabel={`Remove ${l.product.name}`}>
                  <Icon name="close" size={14} color={colors.textTertiary} strokeWidth={2.4} />
                </TouchableOpacity>
              </View>
            ))}

            <View style={[styles.card, shadow.card]}>
              <View style={styles.cardHead}>
                <Text style={styles.label}>Delivery address</Text>
                <TouchableOpacity onPress={() => (editing ? saveAddress() : (setDraft(cart.address), setEditing(true)))} hitSlop={8}>
                  <Text style={styles.link}>{editing ? 'Save' : 'Edit'}</Text>
                </TouchableOpacity>
              </View>
              {editing ? (
                <View style={styles.inputRow}>
                  <TextInput
                    value={draft}
                    onChangeText={setDraft}
                    onSubmitEditing={saveAddress}
                    placeholder="Street, building, area, city"
                    placeholderTextColor={colors.textHint}
                    style={styles.input}
                    returnKeyType="done"
                  />
                </View>
              ) : (
                <Text style={styles.address}>{cart.address}</Text>
              )}
            </View>

            <View style={[styles.card, shadow.card]}>
              <Row k="Subtotal" v={money2(subtotal)} />
              <Row k="ITBMS (7%)" v={money2(tax)} />
              <Row k="Delivery fee" v={fee === 0 ? 'Free' : money2(fee)} />
              <Row k="Total" v={money2(total)} total />
            </View>
          </ScrollView>

          <View style={styles.foot}>
            <PrimaryButton
              title="Place Order"
              disabled={!address}
              onPress={() => {
                if (editing) saveAddress();
                navigation.navigate('Checkout');
              }}
            />
            {!address ? <Text style={styles.hint}>Add a delivery address to continue.</Text> : null}
          </View>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

function Row({ k, v, total }: { k: string; v: string; total?: boolean }) {
  return (
    <View style={[styles.row, total && styles.rowTotal]}>
      <Text style={[styles.rowKey, total && styles.rowKeyTotal]}>{k}</Text>
      <Text style={[styles.rowVal, total && styles.rowValTotal]}>{v}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, paddingHorizontal: spacing.base },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  barSub: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  emptyWrap: { flex: 1, justifyContent: 'center', padding: spacing.base },
  body: { padding: spacing.base, paddingTop: spacing.s, paddingBottom: spacing.base },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.m, marginBottom: spacing.s },
  lineImg: { width: 72, height: 72, borderRadius: radii.lg, backgroundColor: '#EEF2F8' },
  lineName: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  lineUnit: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  lineFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  linePrice: { fontSize: 13, fontWeight: '800', color: colors.primary },
  remove: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  card: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, marginTop: spacing.s },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.s },
  label: { fontSize: 13, color: colors.textSecondary, fontWeight: '600' },
  link: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  inputRow: { flexDirection: 'row', alignItems: 'center', height: 50, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m, backgroundColor: colors.surface },
  input: { flex: 1, fontSize: 15, color: colors.textInput, padding: 0 },
  address: { fontSize: 14, color: colors.textPrimary, lineHeight: 20 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.ms, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  rowTotal: { borderBottomWidth: 0, paddingBottom: 0 },
  rowKey: { color: colors.textSecondary, fontSize: 13 },
  rowVal: { color: colors.textPrimary, fontSize: 13, fontWeight: '600' },
  rowKeyTotal: { color: colors.textPrimary, fontSize: 15, fontWeight: '700' },
  rowValTotal: { fontSize: 18, fontWeight: '800', color: colors.primary },
  foot: { paddingHorizontal: spacing.base, paddingTop: spacing.s, paddingBottom: spacing.s, backgroundColor: '#F6F7FB' },
  hint: { fontSize: 12, color: colors.textSecondary, textAlign: 'center', marginTop: 6 },
});
