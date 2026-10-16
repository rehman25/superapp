// screens/app/HomeSections.tsx — the blueprint's Home additions: "Daily AppO" (one strip of
// reasons to open the app today), "Offers Near You" (discovery) and "From your feed" (what the
// merchants you follow posted). Everything here is built from live data — loyalty, the portal's
// marketing lists and the marketplace catalogue — and a section that has nothing to show hides
// itself instead of inventing content.
//
// Home stays one flat scroll, so these are plain rows, not nested vertical lists.

import React, { useEffect, useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon, { IconName } from '../../components/Icon';
import { PressableScale, shadow, Skeleton } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import { useAppSelector } from '../../store';
import { images } from '../../assets';
import { Offer, portal } from '../../services/portalApi';
import { marketplace, MpCategory, MpProduct, price, Store, storesFrom } from '../../services/marketplace';
import { countryByCode } from '../../data/discover';
import { social, offerSummary, SocialPost } from '../../services/social';
import { PostPhoto } from '../social/ui';

const BLUE = '#1E6BFF';
const NAVY = '#0A1E5A';

/* ------------------------------------------------------------------ data */

interface Discovery {
  offers: Offer[];
  cashback: Offer[];
  coupons: Offer[];
  stores: Store[];
  loading: boolean;
}

/** one load for both Home sections: the marketing lists + the marketplace catalogue */
function useDiscovery(refreshKey: number): Discovery {
  const [d, setD] = useState<Discovery>({ offers: [], cashback: [], coupons: [], stores: [], loading: true });

  useEffect(() => {
    let live = true;
    (async () => {
      const [of, cb, cp, products, cats] = await Promise.all([
        portal.marketing.offers().catch(() => null),
        portal.marketing.cashbackOffers().catch(() => null),
        portal.marketing.coupons().catch(() => null),
        marketplace.products().catch(() => [] as MpProduct[]),
        marketplace.categories().catch(() => [] as MpCategory[]),
      ]);
      if (!live) return;
      setD({
        offers: (of as any)?.offers ?? [],
        cashback: (cb as any)?.offers ?? [],
        coupons: (cp as any)?.coupons ?? (cp as any)?.offers ?? [],
        stores: storesFrom(products, cats),
        loading: false,
      });
    })();
    return () => {
      live = false;
    };
  }, [refreshKey]);

  return d;
}

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return isNaN(n) ? 0 : n;
};

/** days left before an offer's end_date, or null when it has none */
function daysLeft(o: Offer): number | null {
  if (!o.end_date) return null;
  const ms = new Date(o.end_date).getTime() - Date.now();
  if (isNaN(ms)) return null;
  return Math.ceil(ms / 864e5);
}

/* ------------------------------------------------------------------ Daily AppO + Offers Near You */

interface Chip {
  key: string;
  icon: IconName;
  bg: string;
  fg: string;
  title: string;
  sub: string;
  go: () => void;
}

export const HomeDiscovery = React.memo(function HomeDiscovery({ refreshKey }: { refreshKey: number }) {
  const navigation = useNavigation<any>();
  const loyalty = useAppSelector(s => s.session.loyalty);
  const { offers, cashback, coupons, stores, loading } = useDiscovery(refreshKey);

  /* -------- Daily AppO: only chips that have something real behind them */
  const chips = useMemo<Chip[]>(() => {
    const list: Chip[] = [];
    const pts = loyalty?.points_balance ?? 0;
    const toNext = loyalty?.points_to_next_tier ?? 0;
    list.push({
      key: 'loyalty',
      icon: 'starFill',
      bg: '#FFF3D6',
      fg: '#F5A300',
      title: `${pts.toLocaleString()} points`,
      sub: toNext > 0 ? `${toNext} to next tier` : loyalty?.tier_label || loyalty?.tier || 'AppO Rewards',
      go: () => navigation.navigate('Loyalty'),
    });

    const soon = coupons
      .map(c => ({ c, d: daysLeft(c) }))
      .filter(x => x.d != null && x.d >= 0 && x.d <= 14)
      .sort((a, b) => (a.d as number) - (b.d as number))[0];
    if (soon) {
      list.push({
        key: 'coupon',
        icon: 'couponFill',
        bg: '#FFEEDD',
        fg: '#FF7A00',
        title: soon.d === 0 ? 'Coupon ends today' : `Coupon · ${soon.d}d left`,
        sub: soon.c.name || soon.c.code || 'Use it before it expires',
        go: () => navigation.navigate('Coupons'),
      });
    } else if (coupons.length > 0) {
      list.push({ key: 'coupon', icon: 'couponFill', bg: '#FFEEDD', fg: '#FF7A00', title: `${coupons.length} coupons`, sub: 'Ready to use', go: () => navigation.navigate('Coupons') });
    }

    if (cashback.length > 0) {
      const top = cashback.reduce((a, b) => (num(b.value) > num(a.value) ? b : a));
      list.push({
        key: 'cashback',
        icon: 'coinsFill',
        bg: '#E2F7E9',
        fg: '#1FAE55',
        title: num(top.value) > 0 ? `Up to ${num(top.value)}% back` : 'Cashback offers',
        sub: top.merchant_name || `${cashback.length} offers`,
        go: () => navigation.navigate('Cashback'),
      });
    }

    if (stores.length > 0) {
      const items = stores.reduce((n, s) => n + s.productCount, 0);
      list.push({
        key: 'stores',
        icon: 'storeFront',
        bg: '#E3EEFF',
        fg: BLUE,
        title: `${stores.length} store${stores.length === 1 ? '' : 's'} near you`,
        sub: `${items} items to shop`,
        go: () => navigation.navigate('Marketplace'),
      });
    }

    list.push({ key: 'scan', icon: 'qrFill', bg: '#EEE6FF', fg: '#7B4DFF', title: 'Scan & Pay', sub: 'Pay any AppO QR', go: () => navigation.navigate('ScanQr') });
    return list;
  }, [loyalty, coupons, cashback, stores, navigation]);

  /* -------- Offers Near You: live marketing offers, else the real stores around the customer */
  const nearby = useMemo(() => [...offers, ...cashback, ...coupons].slice(0, 8), [offers, cashback, coupons]);
  const showStores = nearby.length === 0 && stores.length > 0;

  return (
    <View>
      {/* Daily AppO */}
      <View style={styles.head}>
        <Text style={styles.title}>Daily AppO</Text>
        <Text style={styles.sub}>Today</Text>
      </View>
      {loading && chips.length <= 1 ? (
        <View style={styles.row}>
          {[0, 1].map(i => (
            <Skeleton key={i} width={168} height={64} radius={radii.xl} />
          ))}
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {chips.map(c => (
            <PressableScale key={c.key} style={[styles.chip, shadow.card]} onPress={c.go}>
              <View style={[styles.chipIcon, { backgroundColor: c.bg }]}>
                <Icon name={c.icon} size={19} color={c.fg} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.chipTitle} numberOfLines={1}>{c.title}</Text>
                <Text style={styles.chipSub} numberOfLines={1}>{c.sub}</Text>
              </View>
            </PressableScale>
          ))}
        </ScrollView>
      )}

      {/* Offers / Stores Near You */}
      {loading || nearby.length > 0 || showStores ? (
        <>
          <View style={styles.head}>
            <Text style={styles.title}>{showStores ? 'Stores Near You' : 'Offers Near You'}</Text>
            <TouchableOpacity style={styles.seeAll} onPress={() => navigation.navigate(showStores ? 'Marketplace' : 'Offers')} hitSlop={8}>
              <Text style={styles.seeAllText}>See All</Text>
              <Icon name="chevron" size={14} color={BLUE} strokeWidth={2.4} />
            </TouchableOpacity>
          </View>
          {loading ? (
            <View style={styles.row}>
              {[0, 1].map(i => (
                <Skeleton key={i} width={208} height={128} radius={radii.xl} />
              ))}
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
              {showStores
                ? stores.map(s => <StoreCard key={s.id} store={s} onPress={() => navigation.navigate('Store', { merchantId: s.id })} />)
                : nearby.map((o, i) => <OfferCard key={`${o.id}-${i}`} offer={o} onPress={() => navigation.navigate('Offers')} />)}
            </ScrollView>
          )}
        </>
      ) : null}
    </View>
  );
});

const OfferCard = React.memo(function OfferCard({ offer, onPress }: { offer: Offer; onPress: () => void }) {
  const kind = (offer.type || offer.offer_type || 'offer').toLowerCase();
  const look =
    kind.includes('cashback') ? { label: 'CASHBACK', bg: '#E2F7E9', fg: '#1FAE55' } :
    kind.includes('coupon') ? { label: 'COUPON', bg: '#F1E9FF', fg: '#7C3AED' } :
    kind.includes('discount') ? { label: 'DISCOUNT', bg: '#FFF3E0', fg: '#EA8A00' } :
    { label: 'OFFER', bg: '#E8F0FF', fg: BLUE };
  const v = num(offer.value);
  return (
    <PressableScale style={[styles.offer, shadow.card]} onPress={onPress}>
      <View style={[styles.offerBadge, { backgroundColor: look.bg }]}>
        <Text style={[styles.offerValue, { color: look.fg }]} numberOfLines={1} adjustsFontSizeToFit>
          {v > 0 ? `${v}%` : look.label}
        </Text>
        {v > 0 ? <Text style={[styles.offerKind, { color: look.fg }]}>{look.label}</Text> : null}
      </View>
      <Text style={styles.offerName} numberOfLines={2}>{offer.name || offer.description || 'Offer'}</Text>
      <Text style={styles.offerMerchant} numberOfLines={1}>{offer.merchant_name || 'AppO merchant'}</Text>
    </PressableScale>
  );
});

const StoreCard = React.memo(function StoreCard({ store, onPress }: { store: Store; onPress: () => void }) {
  const top = store.featured[0];
  return (
    <PressableScale style={[styles.store, shadow.card]} onPress={onPress}>
      <Image source={store.thumb} style={styles.storeImg} resizeMode="cover" />
      <View style={styles.storePad}>
        <Text style={styles.storeName} numberOfLines={1}>{store.name}</Text>
        <Text style={styles.storeDeal} numberOfLines={1}>
          {top ? `${top.name} · ${price(top.price, top.currency)}` : store.blurb}
        </Text>
        <Text style={styles.storeMeta} numberOfLines={1}>
          {[store.rating ? `★ ${store.rating.toFixed(1)}` : null, store.distance, store.eta, `${store.productCount} items`].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </PressableScale>
  );
});

/* ------------------------------------------------------------------ From AppO Social */

/** the merchants the customer follows in AppO Social, with their current offer */
export const HomeFeedPreview = React.memo(function HomeFeedPreview() {
  const navigation = useNavigation<any>();
  const country = useAppSelector(s => s.discover.country);
  const [mine, setMine] = useState<SocialPost[]>([]);

  useEffect(() => {
    let alive = true;
    social
      .feed({ country, mode: 'following' })
      .then(r => alive && setMine(r.items.slice(0, 3)))
      .catch(() => alive && setMine([]));
    return () => {
      alive = false;
    };
  }, [country]);

  if (mine.length === 0) {
    // nothing followed yet: one card that opens AppO Social
    return (
      <View>
        <View style={styles.head}>
          <Text style={styles.title}>AppO Social</Text>
          <TouchableOpacity style={styles.seeAll} onPress={() => navigation.navigate('Social')} hitSlop={8}>
            <Text style={styles.seeAllText}>Discover</Text>
            <Icon name="chevron" size={14} color={BLUE} strokeWidth={2.4} />
          </TouchableOpacity>
        </View>
        <PressableScale style={[styles.invite, shadow.card]} onPress={() => navigation.navigate('Social')}>
          <Image source={images.appoEmblem} style={styles.inviteMark} resizeMode="contain" />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.inviteTitle}>Follow your favourite merchants</Text>
            <Text style={styles.inviteSub}>Offers, cashback and coupons from shops near you in {countryByCode(country).name}.</Text>
          </View>
          <Icon name="chevron" size={18} color={BLUE} strokeWidth={2.4} />
        </PressableScale>
      </View>
    );
  }

  return (
    <View>
      <View style={styles.head}>
        <Text style={styles.title}>Merchants you follow</Text>
        <TouchableOpacity style={styles.seeAll} onPress={() => navigation.navigate('Social', { tab: 'merchants' })} hitSlop={8}>
          <Text style={styles.seeAllText}>Open Social</Text>
          <Icon name="chevron" size={14} color={BLUE} strokeWidth={2.4} />
        </TouchableOpacity>
      </View>
      {mine.map(post => (
        <PressableScale key={post.id} style={[styles.post, shadow.card]} onPress={() => navigation.navigate('Merchant', { id: post.id })}>
          <PostPhoto uri={post.mediaUrl} name={post.product.name} style={styles.postThumbLeft} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.postUser} numberOfLines={1}>{post.merchant.name}</Text>
            <Text style={styles.postText} numberOfLines={1}>{post.product.name}</Text>
            {post.offer ? <Text style={styles.postBadge} numberOfLines={1}>{offerSummary(post.offer)}</Text> : null}
          </View>
          <Icon name="chevron" size={18} color="#B8BFCE" />
        </PressableScale>
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: spacing.xl, marginBottom: spacing.m },
  title: { fontSize: 17, fontWeight: '800', color: NAVY, letterSpacing: -0.3 },
  sub: { fontSize: 12, color: colors.textSecondary },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  seeAllText: { fontSize: 13, color: BLUE, fontWeight: '700' },
  row: { gap: spacing.m, paddingVertical: 2, paddingRight: 2 },
  // Daily AppO
  chip: { width: 176, flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: 10 },
  chipIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  chipTitle: { fontSize: 13, fontWeight: '800', color: NAVY },
  chipSub: { fontSize: 11, color: colors.textSecondary, marginTop: 1 },
  // offers
  offer: { width: 208, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.m, gap: 6 },
  offerBadge: { alignSelf: 'flex-start', borderRadius: radii.md, paddingHorizontal: 10, paddingVertical: 6, minWidth: 74, alignItems: 'center' },
  offerValue: { fontSize: 20, fontWeight: '800' },
  offerKind: { fontSize: 9, fontWeight: '800', letterSpacing: 0.6, marginTop: -2 },
  offerName: { fontSize: 13.5, fontWeight: '700', color: NAVY, minHeight: 34 },
  offerMerchant: { fontSize: 11.5, color: colors.textSecondary },
  // stores
  store: { width: 208, backgroundColor: colors.surface, borderRadius: radii.xl, overflow: 'hidden' },
  storeImg: { width: 208, height: 84, backgroundColor: '#E8ECF4' },
  storePad: { padding: spacing.m, gap: 2 },
  storeName: { fontSize: 14, fontWeight: '800', color: NAVY },
  storeDeal: { fontSize: 11.5, color: colors.textPrimary },
  storeMeta: { fontSize: 11, color: colors.textSecondary },
  // merchants you follow
  post: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.m, marginBottom: spacing.s },
  postThumbLeft: { width: 52, height: 52, borderRadius: radii.md, backgroundColor: '#E8ECF4' },
  postUser: { fontSize: 13.5, fontWeight: '800', color: NAVY },
  postText: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  postBadge: { fontSize: 11.5, color: BLUE, fontWeight: '700', marginTop: 3 },
  invite: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base },
  inviteMark: { width: 40, height: 40 },
  inviteTitle: { fontSize: 14, fontWeight: '800', color: NAVY },
  inviteSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2, lineHeight: 17 },
});
