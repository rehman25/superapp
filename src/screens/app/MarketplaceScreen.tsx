// screens/app/MarketplaceScreen.tsx — the Marketplace in the app's own design: offers "near you"
// for the chosen reward type, the stores (each with its own products), category filter, search
// and the customer's orders. Store → StoreScreen → Product → Cart → Checkout → OrderPlaced → TrackOrder.
//
// Data (live): GET /marketplace/categories, GET /marketplace/products (stores = merchants in the
// catalogue), the reward offers (GET /marketing/offers|cashback-offers|coupons) to show a store's
// deal, and this device's placed orders. The banners are AppO's offer artwork.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Icon from '../../components/Icon';
import { EmptyState, PressableScale, SectionHeader, shadow, SkeletonRows } from '../../components/ui';
import { CartButton, PayWith } from '../../components/market';
import { colors, radii, spacing } from '../../theme';
import { marketplace, money2, MpCategory, MpProduct, num, price, productImage, Store, storesFrom } from '../../services/marketplace';
import { portal } from '../../services/portalApi';
import { useAppSelector } from '../../store';
import { SavedOrder, savedOrders } from '../../services/myOrders';
import { vasArt } from '../../assets/vas';
import BackButton from '../../components/BackButton';

type RewardTab = 'cashback' | 'discount' | 'offers' | 'coupons' | 'loyalty';

const TABS: { key: RewardTab; label: string; near: string; route: string }[] = [
  { key: 'offers', label: 'Offers', near: 'Offers Near You', route: 'Offers' },
  { key: 'cashback', label: 'Cashback', near: 'Cashback Near You', route: 'Cashback' },
  { key: 'discount', label: 'Discount', near: 'Discounts Near You', route: 'Discounts' },
  { key: 'coupons', label: 'Coupons', near: 'Coupons Near You', route: 'Coupons' },
  { key: 'loyalty', label: 'Loyalty', near: 'Loyalty Near You', route: 'Loyalty' },
];

const BANNERS: Record<RewardTab, any[]> = {
  cashback: [require('../../assets/images/market/offers/cashback_1.jpg'), require('../../assets/images/market/offers/cashback_10.jpg')],
  discount: [require('../../assets/images/market/offers/discount_1.jpg'), require('../../assets/images/market/offers/discount_5.jpg')],
  offers: [require('../../assets/images/market/offers/offer_buy2.jpg')],
  coupons: [require('../../assets/images/market/offers/coupon_huawei.jpg')],
  loyalty: [vasArt.loyalty],
};

/** what a store offers for the chosen reward type: a live offer, else its top product */
function dealLine(store: Store, tab: RewardTab, offers: Record<string, any[]>): { text: string; accent?: string } {
  const pool = tab === 'cashback' ? offers.cashback : tab === 'coupons' ? offers.coupons : offers.offers;
  const mine = (pool || []).find(o => String(o.merchant_name || '').toLowerCase().includes(store.name.toLowerCase()));
  if (mine) {
    const v = Number(mine.value) > 0 ? `${Number(mine.value)}%` : '';
    return { text: mine.name || mine.description || '', accent: v };
  }
  const top = store.featured[0];
  if (top) return { text: `${top.name} · ${price(top.price, top.currency)}` };
  return { text: store.blurb };
}

export default function MarketplaceScreen() {
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const bannerW = Math.round(width - spacing.base * 2);
  const bannerH = Math.round(bannerW / 2);
  const [tab, setTab] = useState<RewardTab>('offers');
  const [cats, setCats] = useState<MpCategory[]>([]);
  const [products, setProducts] = useState<MpProduct[]>([]);
  const [offers, setOffers] = useState<Record<string, any[]>>({});
  const [orders, setOrders] = useState<SavedOrder[]>([]);
  const phone = useAppSelector(st => st.session.user?.phone);
  const [cashback, setCashback] = useState<number | null>(null);
  const [cat, setCat] = useState<number | 'all'>('all');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [slide, setSlide] = useState(0);

  const load = useCallback(async () => {
    setError('');
    try {
      const [c, p] = await Promise.all([marketplace.categories(), marketplace.products()]);
      setCats(c);
      setProducts(p);
    } catch (e: any) {
      setError(e?.message || 'Could not load the marketplace.');
    }
    const [cb, of, cp] = await Promise.all([
      portal.marketing.cashbackOffers().catch(() => null),
      portal.marketing.offers().catch(() => null),
      portal.marketing.coupons().catch(() => null),
    ]);
    setOffers({ cashback: cb?.offers ?? [], offers: of?.offers ?? [], coupons: cp?.coupons ?? cp?.offers ?? [] });
    if (phone) {
      try {
        const w = await marketplace.cashback(phone);
        setCashback(w && w.balance != null ? num(w.balance) : null);
      } catch {
        /* wallet is best effort */
      }
    }
    setLoading(false);
  }, [phone]);

  useEffect(() => {
    load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      savedOrders().then(setOrders);
    }, []),
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const stores = useMemo(() => storesFrom(products, cats), [products, cats]);
  const rootCats = useMemo(() => cats.filter(c => c.parent_id == null && stores.some(s => s.categoryIds.includes(c.id))), [cats, stores]);
  const shown = cat === 'all' ? stores : stores.filter(s => s.categoryIds.includes(cat));
  const term = q.trim().toLowerCase();
  const hits = term
    ? products.filter(p => [p.name, p.description, p.sub_category, p.category_name].some(v => (v || '').toLowerCase().includes(term))).slice(0, 30)
    : [];
  const info = TABS.find(t => t.key === tab)!;
  const banners = BANNERS[tab];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.bar}>
        <BackButton />
        <View style={{ alignItems: 'center' }}>
          <Text style={styles.barTitle}>Marketplace</Text>
          <Text style={styles.barSub}>Shop from AppO stores · pay with AppO</Text>
        </View>
        <CartButton />
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}>
        <View style={[styles.search, shadow.card]}>
          <Icon name="search" size={18} color={colors.textIconGrey} />
          <TextInput value={q} onChangeText={setQ} placeholder="Search products & stores" placeholderTextColor={colors.textHint} style={styles.searchInput} returnKeyType="search" />
          {q ? (
            <TouchableOpacity onPress={() => setQ('')} hitSlop={8}>
              <Icon name="close" size={16} color={colors.textIconGrey} />
            </TouchableOpacity>
          ) : null}
        </View>

        {term ? (
          <>
            <SectionHeader title={`Results for “${q.trim()}”`} style={styles.sectionHead} />
            {hits.length === 0 ? (
              <EmptyState icon="search" title="Nothing found" sub="Try another product or store name." />
            ) : (
              hits.map(p => (
                <PressableScale key={p.id} style={[styles.row, shadow.card]} onPress={() => navigation.navigate('Product', { productId: p.id, merchantId: p.merchant_id })}>
                  <Image source={productImage(p)} style={styles.rowImgSm} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.rowName} numberOfLines={1}>{p.name}</Text>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {stores.find(s => s.id === p.merchant_id)?.name} · {p.sub_category || p.category_name}
                    </Text>
                    <Text style={styles.rowPrice}>{price(p.price, p.currency)}</Text>
                  </View>
                  <Icon name="chevron" size={18} color={colors.textTertiary} />
                </PressableScale>
              ))
            )}
          </>
        ) : (
          <>
            {/* offers near you */}
            <SectionHeader title={info.near} action="See all" onAction={() => navigation.navigate(info.route)} style={styles.sectionHead} />
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={e => setSlide(Math.round(e.nativeEvent.contentOffset.x / bannerW))}
              style={{ width: bannerW }}>
              {banners.map((b, i) => (
                <TouchableOpacity key={`${tab}${i}`} activeOpacity={0.9} onPress={() => navigation.navigate(info.route)}>
                  <View style={[styles.banner, shadow.card, { width: bannerW, height: bannerH }]}>
                    <Image source={b} style={{ width: bannerW, height: bannerH }} resizeMode="contain" />
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
            {banners.length > 1 ? (
              <View style={styles.dots}>
                {banners.map((_, i) => (
                  <View key={i} style={[styles.dot, i === slide && styles.dotOn]} />
                ))}
              </View>
            ) : null}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipsScroll}>
              {TABS.map(t => {
                const on = tab === t.key;
                return (
                  <TouchableOpacity
                    key={t.key}
                    style={[styles.chip, on && styles.chipOn]}
                    onPress={() => {
                      setTab(t.key);
                      setSlide(0);
                    }}>
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{t.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* stores */}
            <SectionHeader title="Stores" style={styles.sectionHead} />
            {rootCats.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={[styles.chipsScroll, { marginTop: 0, marginBottom: spacing.m }]}>
                {[{ id: 'all' as const, name: 'All stores', icon: '' }, ...rootCats].map(c => {
                  const on = cat === c.id;
                  return (
                    <TouchableOpacity key={String(c.id)} style={[styles.chip, on && styles.chipOn]} onPress={() => setCat(c.id as any)}>
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>
                        {c.icon ? `${c.icon}  ` : ''}
                        {c.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : null}

            {loading ? (
              <SkeletonRows rows={2} />
            ) : error ? (
              <View style={[styles.errorBox, shadow.card]}>
                <Text style={styles.errorText}>{error}</Text>
                <TouchableOpacity onPress={load} hitSlop={8}>
                  <Text style={styles.link}>Retry</Text>
                </TouchableOpacity>
              </View>
            ) : shown.length === 0 ? (
              <EmptyState icon="storeFront" title="No stores yet" sub="Stores selling in this category will appear here." />
            ) : (
              shown.map(s => {
                const deal = dealLine(s, tab, offers);
                return (
                  <PressableScale key={s.id} style={[styles.row, shadow.card]} onPress={() => navigation.navigate('Store', { merchantId: s.id })}>
                    <Image source={s.thumb} style={styles.rowImg} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={styles.rowTop}>
                        <Text style={styles.rowName} numberOfLines={1}>{s.name}</Text>
                        {s.distance ? <Text style={styles.rowDist}>{s.distance}</Text> : null}
                      </View>
                      <Text style={styles.rowSub} numberOfLines={2}>
                        {deal.text}
                        {deal.accent ? <Text style={{ color: colors.primary, fontWeight: '700' }}> {deal.accent}</Text> : null}
                      </Text>
                      <Text style={styles.rowMeta} numberOfLines={1}>
                        {[s.rating ? `★ ${s.rating.toFixed(1)}` : null, s.eta, `${s.productCount} items`].filter(Boolean).join(' · ')}
                      </Text>
                      <View style={styles.rowFoot}>
                        <PayWith compact />
                        <View style={styles.shop}>
                          <Text style={styles.shopText}>Shop</Text>
                          <Icon name="chevron" size={14} color={colors.primary} strokeWidth={2.2} />
                        </View>
                      </View>
                    </View>
                  </PressableScale>
                );
              })
            )}

            {/* marketplace cashback wallet — the customer's own balance */}
            {cashback != null && cashback > 0 ? (
              <View style={[styles.wallet, shadow.card]}>
                <View style={styles.walletIcon}>
                  <Icon name="coinsFill" size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.walletLabel}>Marketplace cashback</Text>
                  <Text style={styles.walletValue}>{money2(cashback)}</Text>
                </View>
                <Text style={styles.walletHint}>Used at checkout</Text>
              </View>
            ) : null}

            {/* my orders */}
            {orders.length > 0 ? (
              <>
                <SectionHeader title="My Orders" style={styles.sectionHead} />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.s, paddingBottom: 4 }}>
                  {orders.slice(0, 10).map(o => (
                    <PressableScale key={o.id} style={[styles.order, shadow.card]} onPress={() => navigation.navigate('TrackOrder', { orderId: o.id })}>
                      <Text style={styles.rowName} numberOfLines={1}>{o.store}</Text>
                      <Text style={styles.rowMeta} numberOfLines={1}>{o.number}</Text>
                      <Text style={styles.rowPrice}>
                        ${o.total} · {o.items} item{o.items === 1 ? '' : 's'}
                      </Text>
                      <View style={[styles.shop, { marginTop: 6 }]}>
                        <Text style={styles.shopText}>Track</Text>
                        <Icon name="chevron" size={14} color={colors.primary} strokeWidth={2.2} />
                      </View>
                    </PressableScale>
                  ))}
                </ScrollView>
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wallet: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, marginTop: spacing.m },
  walletIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#EAF2FF', alignItems: 'center', justifyContent: 'center' },
  walletLabel: { fontSize: 12, color: colors.textSecondary },
  walletValue: { fontSize: 18, fontWeight: '800', color: colors.textPrimary, marginTop: 1 },
  walletHint: { fontSize: 11, color: colors.textSecondary },
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, paddingHorizontal: spacing.base },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  barSub: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  body: { padding: spacing.base, paddingTop: spacing.s, paddingBottom: spacing.giant2 },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, height: 46, borderRadius: radii.lg, backgroundColor: colors.surface, paddingHorizontal: spacing.base },
  searchInput: { flex: 1, fontSize: 14, color: colors.textInput, paddingVertical: 0 },
  sectionHead: { marginTop: spacing.lg, marginBottom: spacing.m },
  banner: { borderRadius: radii.xl, overflow: 'hidden', backgroundColor: colors.surface },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: spacing.s },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.stepCircle },
  dotOn: { width: 16, backgroundColor: colors.primary },
  chipsScroll: { marginHorizontal: -spacing.base, marginTop: spacing.m },
  chips: { gap: spacing.s, paddingHorizontal: spacing.base },
  chip: { paddingHorizontal: spacing.base, height: 34, borderRadius: radii.chip, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.primary },
  chipText: { fontSize: 13, color: colors.textInput, fontWeight: '600' },
  chipTextOn: { color: colors.onPrimary },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.m, marginBottom: spacing.s },
  rowImg: { width: 92, height: 92, borderRadius: radii.lg, backgroundColor: '#EEF2F8' },
  rowImgSm: { width: 56, height: 56, borderRadius: radii.md, backgroundColor: '#EEF2F8' },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  rowName: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  rowDist: { fontSize: 11, color: colors.textSecondary },
  rowSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  rowMeta: { fontSize: 11, color: colors.textMutedGrey, marginTop: 2 },
  rowPrice: { fontSize: 13, fontWeight: '800', color: colors.primary, marginTop: 4 },
  rowFoot: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 6 },
  shop: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  shopText: { fontSize: 12, color: colors.primary, fontWeight: '700' },
  order: { width: 168, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.m },
  errorBox: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, alignItems: 'center', gap: spacing.s },
  errorText: { color: colors.error, fontSize: 13, textAlign: 'center' },
  link: { color: colors.primary, fontWeight: '700', fontSize: 13 },
});
