// screens/app/MarketCategoryScreen.tsx — one Home service (Food Delivery, Travel, Groceries …)
// shown as a Marketplace category.
//
// It renders **only what the server returns**: the merchants and products of this category from
// GET /marketplace/products + /categories. The invented restaurant/hotel/taxi listings this screen
// used to ship with were removed on 2026-09-28 ("jo dummy hai ya static hai remove kardo") — an
// empty category now says so plainly instead of showing sample cards that cannot be ordered.
//
// Rows open the real shopping flow: Store / Product → Cart → Checkout.

import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import { PressableScale, SectionHeader, shadow } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import { serviceByKey } from '../../data/services';
import { marketplace, MpProduct, price, productImage, Store, storesFrom } from '../../services/marketplace';
import type { AppStackParamList } from '../../navigation/types';

/** The live catalogue's category names are the merchant's own ("Arabic Food", "Fast Food",
 *  "Seafood", "Supermarket", "Health & Beauty" …) and do not match our service keys, so each
 *  service says what counts as its own. Anything not listed falls back to matching its key. */
const CATEGORY_MATCH: Record<string, RegExp> = {
  food: /food|restaurant|grill|kitchen|bakery|coffee|seafood|dessert|ice cream|beverage|vegan|pizza|burger|sushi|shawarma|combo|platter|feast/i,
  groceries: /supermarket|grocer|produce|fresh|essentials/i,
  pharmacy: /health|beauty|pharmac|wellness|vitamin/i,
  travel: /travel|hotel|flight|tour/i,
  events: /event|ticket|cinema|concert/i,
  topup: /top-?up|airtime|recharge|gift card/i,
};

const HERO = require('../../assets/images/home/banner_appopay.webp');

export default function MarketCategoryScreen() {
  const navigation = useNavigation<any>();
  const { params } = useRoute<RouteProp<AppStackParamList, 'MarketCategory'>>();
  const { width } = useWindowDimensions();
  const service = serviceByKey(params.category);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [live, setLive] = useState<MpProduct[]>([]);
  const [stores, setStores] = useState<Store[]>([]);

  useEffect(() => {
    let on = true;
    setLoading(true);
    setFailed(false);
    Promise.all([marketplace.products(), marketplace.categories()])
      .then(([products, cats]) => {
        if (!on || !service) return;
        const re = CATEGORY_MATCH[service.key] || new RegExp(service.key, 'i');
        const mine = products.filter(pr =>
          re.test(`${pr.category_name || ''} ${pr.sub_category || ''} ${(pr.tags || []).join(' ')} ${pr.name}`),
        );
        setLive(mine);
        const shops = storesFrom(products, cats);
        setStores(mine.length ? shops.filter(st => mine.some(pr => pr.merchant_id === st.id)) : []);
      })
      .catch(() => on && setFailed(true))
      .finally(() => on && setLoading(false));
    return () => {
      on = false;
    };
  }, [service]);

  const heroH = useMemo(() => Math.min(200, width * 0.48), [width]);

  if (!service) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={styles.missing}>Category not found.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={[styles.hero, { height: heroH, backgroundColor: service.bg }]}>
          <Image source={HERO} style={StyleSheet.absoluteFill} resizeMode="cover" />
          <View style={styles.heroScrim} />
          <View style={styles.heroBar}>
            <BackButton onPhoto />
            <TouchableOpacity style={styles.back} onPress={() => navigation.navigate('Marketplace')} hitSlop={8}>
              <Icon name="cart" size={20} color={colors.textInput} />
            </TouchableOpacity>
          </View>
          <View style={styles.heroText}>
            <View style={[styles.heroIcon, { backgroundColor: service.bg }]}>
              <Icon name={service.icon} size={22} color={service.fg} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTitle}>{service.title}</Text>
              <Text style={styles.heroSub}>{service.subtitle}</Text>
            </View>
          </View>
        </View>

        {stores.length > 0 ? (
          <>
            <SectionHeader
              title={service.key === 'food' ? 'Restaurants on AppO' : 'AppO merchants'}
              style={styles.sectionHead}
            />
            {stores.map(st => (
              <PressableScale
                key={st.id}
                style={[styles.row, shadow.card]}
                onPress={() => navigation.navigate('Store', { merchantId: st.id })}>
                <Image source={st.thumb} style={styles.rowImg} resizeMode="cover" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowName} numberOfLines={1}>{st.name}</Text>
                  <Text style={styles.rowSub} numberOfLines={2}>{st.blurb}</Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {[st.rating ? `★ ${st.rating.toFixed(1)}` : null, st.eta, st.distance, `${st.productCount} items`]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <Icon name="chevron" size={18} color={colors.textTertiary} />
              </PressableScale>
            ))}
          </>
        ) : null}

        {live.length > 0 ? (
          <>
            <SectionHeader
              title={service.key === 'food' ? 'Dishes you can order now' : 'Order now'}
              style={styles.sectionHead}
            />
            {live.map(pr => (
              <PressableScale
                key={pr.id}
                style={[styles.row, shadow.card]}
                onPress={() => navigation.navigate('Product', { productId: pr.id, merchantId: pr.merchant_id })}>
                <Image source={productImage(pr)} style={styles.rowImg} resizeMode="cover" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowName} numberOfLines={1}>{pr.name}</Text>
                  {pr.description ? <Text style={styles.rowSub} numberOfLines={2}>{pr.description}</Text> : null}
                  <Text style={styles.rowPrice}>{price(pr.price, pr.currency)}</Text>
                </View>
                <Icon name="chevron" size={18} color={colors.textTertiary} />
              </PressableScale>
            ))}
          </>
        ) : null}

        {loading ? (
          <View style={styles.state}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : live.length === 0 && stores.length === 0 ? (
          <View style={[styles.empty, shadow.card]}>
            <View style={[styles.emptyIcon, { backgroundColor: service.bg }]}>
              <Icon name={service.icon} size={24} color={service.fg} />
            </View>
            <Text style={styles.emptyTitle}>
              {failed ? 'Could not load this category' : `No ${service.title.toLowerCase()} merchants yet`}
            </Text>
            <Text style={styles.emptyText}>
              {failed
                ? 'The marketplace did not answer. Check your connection and try again.'
                : 'No AppO merchant sells in this category in your country yet. As soon as one joins, it shows up here.'}
            </Text>
            <PressableScale style={styles.emptyCta} onPress={() => navigation.navigate('Marketplace')}>
              <Text style={styles.emptyCtaText}>Browse the Marketplace</Text>
            </PressableScale>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  body: { paddingBottom: spacing.giant2 },
  missing: { padding: spacing.xl, color: colors.textSecondary, textAlign: 'center' },
  sectionHead: { marginTop: spacing.base, marginHorizontal: spacing.base },
  hero: { justifyContent: 'space-between', overflow: 'hidden' },
  heroScrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(8,20,50,0.45)' },
  heroBar: { flexDirection: 'row', justifyContent: 'space-between', padding: spacing.base },
  back: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' },
  heroText: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingHorizontal: spacing.base, paddingBottom: spacing.base + 26 },
  heroIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
  heroSub: { color: 'rgba(255,255,255,0.88)', fontSize: 12, marginTop: 2 },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.m,
    marginHorizontal: spacing.base,
    marginTop: spacing.ms,
  },
  rowImg: { width: 86, height: 66, borderRadius: radii.md, backgroundColor: '#EEF1F7' },
  rowName: { fontSize: 14, fontWeight: '800', color: colors.textPrimary },
  rowSub: { fontSize: 11, color: colors.textSecondary, marginTop: 1 },
  rowMeta: { fontSize: 11, color: colors.textTertiary, marginTop: 1 },
  rowPrice: { fontSize: 13, fontWeight: '800', color: colors.primary, marginTop: 3 },

  state: { paddingVertical: spacing.giant },
  empty: {
    backgroundColor: colors.surface,
    borderRadius: radii.xxl,
    margin: spacing.base,
    padding: spacing.xl,
    alignItems: 'center',
  },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: colors.textPrimary, marginTop: spacing.m, textAlign: 'center' },
  emptyText: { fontSize: 12, color: colors.textSecondary, marginTop: spacing.s, textAlign: 'center', lineHeight: 18 },
  emptyCta: {
    marginTop: spacing.base,
    paddingHorizontal: spacing.xl,
    height: 40,
    borderRadius: radii.ctaPill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCtaText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});
