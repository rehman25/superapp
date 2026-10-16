// screens/app/ProductScreen.tsx — one product in the app's own design: photo, name + description,
// what it is (unit, stock, section), its tags, then price × quantity and Add to Cart.
// Data (live): GET /marketplace/products/:id.

import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import PrimaryButton from '../../components/PrimaryButton';
import { shadow } from '../../components/ui';
import { CartButton, QtyStepper, RoundButton } from '../../components/market';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { addToCart } from '../../store/cartSlice';
import { marketplace, money2, MpProduct, num, productImage, storeName } from '../../services/marketplace';
import type { AppStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';
import BackButton from '../../components/BackButton';

type Props = NativeStackScreenProps<AppStackParamList, 'Product'>;

export default function ProductScreen({ navigation, route }: Props) {
  const { productId, merchantId } = route.params;
  const dispatch = useAppDispatch();
  const cart = useAppSelector(s => s.cart);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [p, setP] = useState<MpProduct | null>(null);
  const [error, setError] = useState('');
  const [qty, setQty] = useState(1);
  const [fav, setFav] = useState(false);

  useEffect(() => {
    let live = true;
    marketplace
      .product(productId)
      .then(x => live && setP(x))
      .catch(e => live && setError(e?.message || 'Could not load this product.'));
    return () => {
      live = false;
    };
  }, [productId]);

  if (!p) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        {error ? (
          <>
            <Text style={styles.error}>{error}</Text>
            <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={8} style={{ marginTop: spacing.m }}>
              <Text style={styles.link}>Go back</Text>
            </TouchableOpacity>
          </>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </SafeAreaView>
    );
  }

  const stock = p.stock_quantity ?? 0;
  const out = stock <= 0;
  const maxQty = Math.max(1, stock || 99);
  const store = storeName(p.merchant_id || merchantId);
  const facts = [
    p.unit ? { label: 'Unit', value: p.unit } : null,
    { label: 'Stock', value: out ? 'Out of stock' : `${stock} available` },
    p.sub_category || p.category_name ? { label: 'Section', value: p.sub_category || p.category_name } : null,
  ].filter(Boolean) as { label: string; value: string }[];
  const tags = (p.tags || []).filter(Boolean);
  const heroH = Math.min(300, Math.round(width * 0.78));

  function add() {
    const go = () => {
      dispatch(addToCart({ product: p!, qty, storeName: store }));
      navigation.navigate('Cart');
    };
    if (cart.merchantId && cart.merchantId !== p!.merchant_id && cart.lines.length > 0) {
      showAlert('Start a new cart?', `Your cart has items from ${cart.storeName}. An order can only have items from one store.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'New cart', style: 'destructive', onPress: go },
      ]);
    } else go();
  }

  return (
    <View style={styles.safe}>
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl }} showsVerticalScrollIndicator={false}>
        <View style={{ height: heroH + insets.top, backgroundColor: '#EEF2F8', overflow: 'hidden' }}>
          {/* explicit size: an absolute Image sizes itself wrongly on Fabric */}
          <Image source={productImage(p)} style={{ position: 'absolute', top: 0, left: 0, width, height: heroH + insets.top }} resizeMode="cover" />
          <View style={[styles.heroBar, { paddingTop: insets.top + spacing.s }]}>
            <BackButton onPhoto />
            <View style={{ flexDirection: 'row', gap: spacing.s }}>
              <RoundButton icon={fav ? 'heartFill' : 'heart'} color={fav ? colors.error : colors.textInput} onPress={() => setFav(f => !f)} label="Favourite" onPhoto />
              <CartButton onPhoto />
            </View>
          </View>
        </View>

        <View style={styles.pad}>
          <TouchableOpacity onPress={() => navigation.navigate('Store', { merchantId: p.merchant_id || merchantId })} hitSlop={6}>
            <Text style={styles.store}>{store} ›</Text>
          </TouchableOpacity>
          <Text style={styles.name}>{p.name}</Text>
          {p.description ? <Text style={styles.desc}>{p.description}</Text> : null}

          <View style={styles.facts}>
            {facts.map(f => (
              <View key={f.label} style={[styles.fact, shadow.card]}>
                <Text style={styles.factLabel}>{f.label}</Text>
                <Text style={[styles.factValue, f.label === 'Stock' && out && { color: colors.error }]} numberOfLines={1}>
                  {f.value}
                </Text>
              </View>
            ))}
          </View>

          {tags.length > 0 ? (
            <>
              <Text style={styles.label}>Tags</Text>
              <View style={styles.tags}>
                {tags.map(t => (
                  <View key={t} style={styles.tag}>
                    <Text style={styles.tagText}>{t}</Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}
        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.foot}>
        <View style={styles.footRow}>
          <View>
            <Text style={styles.footCap}>Total</Text>
            <Text style={styles.total}>{money2(num(p.price) * qty)}</Text>
          </View>
          <QtyStepper value={qty} onChange={n => setQty(Math.max(1, Math.min(n, maxQty)))} max={maxQty} />
        </View>
        <PrimaryButton title={out ? 'Out of stock' : 'Add to Cart'} disabled={out} onPress={add} style={{ marginTop: spacing.m }} />
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  center: { alignItems: 'center', justifyContent: 'center', padding: spacing.base },
  heroBar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.base },
  pad: { padding: spacing.base },
  store: { fontSize: 12, color: colors.primary, fontWeight: '700' },
  name: { fontSize: 20, fontWeight: '700', color: colors.textPrimary, marginTop: 4 },
  desc: { fontSize: 13, color: colors.textSecondary, lineHeight: 20, marginTop: spacing.s },
  facts: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.base },
  fact: { flex: 1, backgroundColor: colors.surface, borderRadius: radii.lg, paddingVertical: 10, paddingHorizontal: 10 },
  factLabel: { fontSize: 11, color: colors.textSecondary, fontWeight: '600' },
  factValue: { fontSize: 13, fontWeight: '700', color: colors.textPrimary, marginTop: 3 },
  label: { fontSize: 13, color: colors.textSecondary, fontWeight: '600', marginTop: spacing.base, marginBottom: spacing.sm },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  tag: { backgroundColor: colors.surface, borderRadius: radii.chip, paddingHorizontal: spacing.m, height: 30, justifyContent: 'center', borderWidth: 1, borderColor: colors.borderChip },
  tagText: { fontSize: 12, color: colors.textInput, textTransform: 'capitalize' },
  foot: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.borderSubtle, paddingHorizontal: spacing.base, paddingTop: spacing.m, paddingBottom: spacing.m },
  footRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  footCap: { fontSize: 11, color: colors.textSecondary },
  total: { fontSize: 22, fontWeight: '800', color: colors.textPrimary },
  error: { color: colors.error, fontSize: 13, textAlign: 'center' },
  link: { color: colors.primary, fontWeight: '700', fontSize: 13 },
});
