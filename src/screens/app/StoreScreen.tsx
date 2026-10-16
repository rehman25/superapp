// screens/app/StoreScreen.tsx — one store in the app's own design (the category screen's hero):
// cover photo with the store name, a facts card (rating · delivery fee · time), its sections
// (sub-categories) as chips, the section's products as cards with "+" (add to cart) and a cart bar.
// Data (live): GET /marketplace/products?merchant_id, GET /marketplace/delivery/services.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Icon from '../../components/Icon';
import { EmptyState, PressableScale, SectionHeader, shadow } from '../../components/ui';
import { CartButton } from '../../components/market';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { addToCart, cartCount, cartSubtotal } from '../../store/cartSlice';
import { marketplace, money2, MpCategory, MpProduct, num, price, productImage, sectionsOf, storesFrom } from '../../services/marketplace';
import type { AppStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';
import BackButton from '../../components/BackButton';

type Props = NativeStackScreenProps<AppStackParamList, 'Store'>;

/** "10% off", "$5 off", or a named discount — reads either a coupon or a discount row. */
function dealLabel(d: any): string {
  const type = String(d.discount_type || '').toLowerCase();
  const v = num(d.discount_value);
  const amount = type.startsWith('percent') ? `${v % 1 === 0 ? v.toFixed(0) : v}% off` : v > 0 ? `${money2(v)} off` : d.name || 'Deal';
  const min = num(d.min_purchase);
  return min > 0 ? `${amount} over ${money2(min)}` : amount;
}

export default function StoreScreen({ navigation, route }: Props) {
  const { merchantId } = route.params;
  const dispatch = useAppDispatch();
  const cart = useAppSelector(s => s.cart);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [products, setProducts] = useState<MpProduct[]>([]);
  const [cats, setCats] = useState<MpCategory[]>([]);
  const [fee, setFee] = useState<number | null>(null);
  const [deals, setDeals] = useState<{ coupons: any[]; discounts: any[] }>({ coupons: [], discounts: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [section, setSection] = useState('');
  const [added, setAdded] = useState<number | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const [p, c] = await Promise.all([marketplace.products({ merchant_id: merchantId }), marketplace.categories().catch(() => [])]);
      setProducts(p);
      setCats(c);
    } catch (e: any) {
      setError(e?.message || 'Could not load this store.');
    }
    const d = await marketplace.deliveryServices().catch(() => []);
    setFee(d[0] ? num(d[0].base_fee) : null);
    // A store's own active coupons + discounts (day/happy-hour aware on the server side).
    const [cp, dc] = await Promise.all([
      marketplace.coupons(merchantId).catch(() => []),
      marketplace.discounts(merchantId).catch(() => []),
    ]);
    setDeals({
      coupons: (cp || []).filter((c: any) => c.is_active !== false),
      discounts: (dc || []).filter((c: any) => c.is_active !== false),
    });
    setLoading(false);
  }, [merchantId]);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const store = useMemo(() => storesFrom(products, cats)[0], [products, cats]);
  const sections = useMemo(() => sectionsOf(products), [products]);
  const current = section && sections.includes(section) ? section : sections[0] || '';
  const list = products.filter(p => (p.sub_category || p.category_name || 'Other') === current);
  const cardW = Math.floor((width - spacing.base * 2 - spacing.m) / 2);
  const heroH = Math.min(220, Math.round(width * 0.55));

  const inThisCart = cart.merchantId === merchantId;
  const count = inThisCart ? cartCount(cart) : 0;

  function add(p: MpProduct) {
    if ((p.stock_quantity ?? 1) <= 0) return;
    const doAdd = () => {
      dispatch(addToCart({ product: p, qty: 1, storeName: store?.name || '' }));
      setAdded(p.id);
      setTimeout(() => setAdded(a => (a === p.id ? null : a)), 1200);
    };
    if (cart.merchantId && cart.merchantId !== merchantId && cart.lines.length > 0) {
      showAlert('Start a new cart?', `Your cart has items from ${cart.storeName}. An order can only have items from one store.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'New cart', style: 'destructive', onPress: doAdd },
      ]);
    } else doAdd();
  }

  if (loading) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <ActivityIndicator color={colors.primary} />
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.safe}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: count > 0 ? 110 : spacing.giant2 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}>
        {/* hero */}
        <View style={[styles.hero, { height: heroH + insets.top }]}>
          {store ? <Image source={store.cover} style={{ position: 'absolute', top: 0, left: 0, width, height: heroH + insets.top }} resizeMode="cover" /> : null}
          <View style={styles.heroScrim} />
          <View style={[styles.heroBar, { paddingTop: insets.top + spacing.s }]}>
            <BackButton onPhoto />
            <CartButton onPhoto />
          </View>
          {store ? (
            <View style={styles.heroText}>
              <Text style={styles.heroTitle} numberOfLines={1}>{store.name}</Text>
              <Text style={styles.heroSub} numberOfLines={1}>
                {store.category} · {store.productCount} products
              </Text>
            </View>
          ) : null}
        </View>

        {error ? (
          <View style={styles.pad}>
            <Text style={styles.error}>{error}</Text>
            <TouchableOpacity onPress={load} hitSlop={8} style={{ alignSelf: 'center', marginTop: spacing.s }}>
              <Text style={styles.link}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : !store ? (
          <EmptyState icon="storeFront" title="Store not found" sub="This store has no products right now." />
        ) : (
          <>
            {/* facts — only the ones the server actually gives (delivery fee always; rating and
                ETA are not in the marketplace API, so they are usually absent) */}
            <View style={[styles.facts, shadow.card]}>
              {store.rating ? (
                <>
                  <View style={styles.fact}>
                    <Icon name="star" size={18} color={colors.primary} strokeWidth={2} />
                    <Text style={styles.factText}>{store.rating.toFixed(1)}</Text>
                  </View>
                  <View style={styles.factLine} />
                </>
              ) : null}
              <View style={styles.fact}>
                <Icon name="truck" size={20} color={colors.primary} strokeWidth={2} />
                <Text style={styles.factText}>{fee == null ? '—' : fee === 0 ? 'Free' : money2(fee)}</Text>
              </View>
              {store.eta ? (
                <>
                  <View style={styles.factLine} />
                  <View style={styles.fact}>
                    <Icon name="clock" size={18} color={colors.primary} strokeWidth={2} />
                    <Text style={styles.factText}>{store.eta}</Text>
                  </View>
                </>
              ) : null}
              <View style={styles.factLine} />
              <View style={styles.fact}>
                <Icon name="basket" size={18} color={colors.primary} strokeWidth={2} />
                <Text style={styles.factText}>{`${store.productCount} items`}</Text>
              </View>
            </View>

            <Text style={styles.blurb}>{store.blurb}</Text>

            {/* deals — the store's own active coupons + discounts (applied at checkout) */}
            {deals.coupons.length || deals.discounts.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.deals}>
                {deals.discounts.map((d, i) => (
                  <View key={`d${d.id ?? i}`} style={[styles.deal, styles.dealDiscount]}>
                    <Icon name="tag" size={14} color="#B45309" strokeWidth={2} />
                    <Text style={styles.dealText} numberOfLines={1}>{dealLabel(d)}</Text>
                  </View>
                ))}
                {deals.coupons.map((c, i) => (
                  <View key={`c${c.id ?? i}`} style={[styles.deal, styles.dealCoupon]}>
                    <Icon name="couponFill" size={14} color={colors.primary} />
                    <Text style={styles.dealCode}>{c.code}</Text>
                    <Text style={styles.dealText} numberOfLines={1}>{dealLabel(c)}</Text>
                  </View>
                ))}
              </ScrollView>
            ) : null}

            {/* sections */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {sections.map(s => {
                const on = s === current;
                return (
                  <TouchableOpacity key={s} style={[styles.chip, on && styles.chipOn]} onPress={() => setSection(s)}>
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{s}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <SectionHeader title={`${current} (${list.length})`} style={styles.sectionHead} />

            <View style={styles.grid}>
              {list.map(p => {
                const out = (p.stock_quantity ?? 1) <= 0;
                return (
                  <PressableScale key={p.id} style={[styles.card, shadow.card, { width: cardW }]} onPress={() => navigation.navigate('Product', { productId: p.id, merchantId })}>
                    <Image source={productImage(p)} style={[styles.cardImg, { width: cardW - 16, height: Math.round(cardW * 0.7) }]} />
                    <Text style={styles.cardName} numberOfLines={2}>{p.name}</Text>
                    <View style={styles.cardFoot}>
                      <Text style={styles.cardPrice}>{price(p.price, p.currency)}</Text>
                      <TouchableOpacity
                        style={[styles.plus, out && { opacity: 0.4 }, added === p.id && styles.plusDone]}
                        disabled={out}
                        onPress={() => add(p)}
                        hitSlop={6}
                        accessibilityLabel={`Add ${p.name} to cart`}>
                        <Icon name={added === p.id ? 'check' : 'plus'} size={15} color={colors.onPrimary} strokeWidth={2.6} />
                      </TouchableOpacity>
                    </View>
                    {out ? <Text style={styles.out}>Out of stock</Text> : null}
                  </PressableScale>
                );
              })}
            </View>
          </>
        )}
      </ScrollView>

      {count > 0 ? (
        <TouchableOpacity style={[styles.cartBar, shadow.float, { bottom: insets.bottom + spacing.base }]} activeOpacity={0.9} onPress={() => navigation.navigate('Cart')}>
          <View style={styles.cartCount}>
            <Text style={styles.cartCountText}>{count}</Text>
          </View>
          <Text style={styles.cartBarText}>View cart</Text>
          <Text style={styles.cartBarTotal}>{money2(cartSubtotal(cart))}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  center: { alignItems: 'center', justifyContent: 'center' },
  hero: { justifyContent: 'space-between', overflow: 'hidden', backgroundColor: '#DDE3F2' },
  heroScrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(8,20,50,0.4)' },
  heroBar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.base },
  heroText: { paddingHorizontal: spacing.base, paddingBottom: spacing.base + 26 },
  heroTitle: { color: colors.onPrimary, fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  heroSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 2 },
  facts: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radii.lg, marginHorizontal: spacing.base, marginTop: -23, height: 52, paddingHorizontal: spacing.s },
  fact: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  factLine: { width: 1, height: 22, backgroundColor: colors.borderSubtle },
  factText: { fontSize: 13, color: colors.textPrimary, fontWeight: '700' },
  blurb: { fontSize: 12, color: colors.textSecondary, lineHeight: 18, marginHorizontal: spacing.base, marginTop: spacing.m },
  deals: { paddingHorizontal: spacing.base, paddingTop: spacing.m, gap: spacing.s },
  deal: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radii.chip, paddingHorizontal: spacing.m, height: 34, borderWidth: 1 },
  dealDiscount: { backgroundColor: '#FFF7ED', borderColor: '#FED7AA' },
  dealCoupon: { backgroundColor: '#EAF2FF', borderColor: '#CFE0FF' },
  dealCode: { fontSize: 12.5, fontWeight: '800', color: colors.primary, letterSpacing: 0.3 },
  dealText: { fontSize: 12, fontWeight: '600', color: colors.textPrimary, maxWidth: 150 },
  pad: { padding: spacing.base },
  chips: { gap: spacing.s, paddingHorizontal: spacing.base, paddingTop: spacing.base },
  chip: { paddingHorizontal: spacing.base, height: 34, borderRadius: radii.chip, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.primary },
  chipText: { fontSize: 13, color: colors.textInput, fontWeight: '600' },
  chipTextOn: { color: colors.onPrimary },
  sectionHead: { marginTop: spacing.base, marginHorizontal: spacing.base },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.m, paddingHorizontal: spacing.base },
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, padding: 8, paddingBottom: 10 },
  cardImg: { borderRadius: radii.md, backgroundColor: '#EEF2F8' },
  cardName: { fontSize: 13, fontWeight: '700', color: colors.textPrimary, marginTop: 8, minHeight: 34 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  cardPrice: { fontSize: 13, fontWeight: '800', color: colors.primary },
  plus: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  plusDone: { backgroundColor: colors.success },
  out: { fontSize: 10.5, color: colors.error, marginTop: 4 },
  error: { color: colors.error, fontSize: 13, textAlign: 'center' },
  link: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  cartBar: { position: 'absolute', left: spacing.base, right: spacing.base, height: 56, borderRadius: radii.ctaPill, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.base, gap: spacing.m },
  cartCount: { minWidth: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  cartCountText: { color: colors.onPrimary, fontWeight: '800', fontSize: 12.5 },
  cartBarText: { flex: 1, color: colors.onPrimary, fontSize: 16, fontWeight: '600' },
  cartBarTotal: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
});
