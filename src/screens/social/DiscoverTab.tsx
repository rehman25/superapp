// screens/social/DiscoverTab.tsx — AppO Social's Discover tab, laid out after the client's Discover
// design (2026-09-25): brand header → search + QR → the "Good things. Closer to you." banner (kept
// exactly as delivered) → For You / Following / Saved / Nearby as underline tabs → Explore by
// Category → the three promotion blocks → Offers Near You (merchant cards) → the "Join AppO"
// merchant banner → the feed: first post as a full-width Spotlight card, the rest in a two-column
// grid, next page loading as the customer nears the bottom.
//
// The feed is GET /api/v1/social/feed?country&mode&search&page — approved merchant posts only.
// "Offers Near You" and the Nearby tab are the real marketplace stores of the country first
// (liveMerchants), then the bundled discovery catalogue (MERCHANTS) — the API has no distance
// filter yet, so "near" means "in your country" for now. Like / Comment on the cards are
// device-only (no like/comment endpoints — see store/discoverSlice.ts).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from '../../components/Icon';
import { shadow } from '../../components/ui';
import { images } from '../../assets';
import { ENV } from '../../config/env';
import { radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { bumpSync } from '../../store/discoverSlice';
import { social, SocialMode, SocialPost } from '../../services/social';
import { marketplace, MpCategory, MpProduct, Store, storesFrom } from '../../services/marketplace';
import { CATEGORIES, CategoryKey, countryByCode, liveMerchants, Merchant, PROMOS } from '../../data/discover';
import {
  BLUE,
  BrandHeader,
  CategoryTile,
  Empty,
  MerchantCard,
  NAVY,
  PostCard,
  PostSkeleton,
  PromoCard,
  SearchBar,
  SectionHead,
  Segmented,
  SOCIAL_BAR_H,
  SOCIAL_BG,
  SpotlightCard,
  useCardWidth,
} from './ui';

/** The client's "Good things. Closer to you." key visual, taken from the AppO_Discover_React
 *  project (`public/hero.png`). 804 × 385 — keep the ratio so the artwork is never squashed. */
const HERO = require('../../assets/images/social_hero.png');
const HERO_RATIO = 804 / 385;

type DiscoverMode = SocialMode | 'nearby';

const TABS: { key: DiscoverMode; label: string }[] = [
  { key: 'for-you', label: 'For You' },
  { key: 'following', label: 'Following' },
  { key: 'saved', label: 'Saved' },
  { key: 'nearby', label: 'Nearby' },
];

const TITLES: Record<DiscoverMode, string> = {
  'for-you': 'Featured for you',
  following: 'From merchants you follow',
  saved: 'Your saved posts',
  nearby: 'Near you',
};

/** category tile → the matching Home service (Marketplace category screen); the rest open the Marketplace */
const CATEGORY_SERVICE: Partial<Record<CategoryKey, string>> = {
  food: 'food',
  travel: 'travel',
  supermarkets: 'groceries',
  health: 'pharmacy',
  entertainment: 'events',
};

/** "Join Now" on the merchant banner — the BaaS merchant page (answers 200 on prod) */
const MERCHANT_JOIN_URL = `${ENV.BAAS_BASE_URL}/merchant`;

/** how close to the bottom (px) the next page starts loading on its own */
const PREFETCH_PX = 360;
const TILE_W = 72;
const MERCHANT_W = 156;

type EmptyCopy = { title: string; sub: string; cta?: string; onCta?: () => void };

export default function DiscoverTab() {
  const navigation = useNavigation<any>();
  const dispatch = useAppDispatch();
  const country = useAppSelector(s => s.discover.country);
  const sync = useAppSelector(s => s.discover.sync);
  const [tab, setTab] = useState<DiscoverMode>('for-you');
  const [q, setQ] = useState('');
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  /** page-1 load failed — the feed area shows the error state */
  const [error, setError] = useState('');
  /** a follow / save / next-page call failed — shown as a banner, the loaded posts stay */
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  /** live marketplace stores → "Offers Near You" / Nearby */
  const [stores, setStores] = useState<Store[]>([]);
  const reqId = useRef(0);
  const moreBusy = useRef(false);
  /** mirror of `page` for effects that must not re-run when the page changes */
  const pageRef = useRef(1);
  const seenSync = useRef(sync);

  const cardW = useCardWidth();
  const { width: winW } = useWindowDimensions();
  const heroW = Math.max(240, Math.floor(winW - spacing.base * 2));
  /** promo blocks at the mock's own size (~170 px): three fit on a wide screen, two + a peek on a phone */
  const promoW = Math.max(168, Math.round((winW - spacing.base * 2 - spacing.m * 2) / 3));

  const load = useCallback(
    (opts: { silent?: boolean } = {}) => {
      const id = ++reqId.current;
      // Nearby is merchants, not posts — nothing to fetch from the feed
      if (tab === 'nearby') {
        setPosts([]);
        setHasMore(false);
        setError('');
        setLoading(false);
        setRefreshing(false);
        return;
      }
      if (!opts.silent) setLoading(true);
      setError('');
      social
        .feed({ country, mode: tab, search: q })
        .then(res => {
          if (reqId.current !== id) return;
          setPosts(res.items);
          setPage(res.page);
          pageRef.current = res.page;
          setHasMore(res.hasMore);
        })
        .catch(e => {
          if (reqId.current !== id) return;
          setPosts([]);
          setError(e?.message || 'Could not load the feed');
        })
        .finally(() => {
          if (reqId.current !== id) return;
          // whichever request wins clears both flags — a superseded one never reaches here
          setLoading(false);
          setRefreshing(false);
        });
    },
    [country, tab, q],
  );

  // a new tab or country is a new list: drop the old items and paging right away, so the auto
  // prefetch can never append the previous mode's page 2 under the new heading
  useEffect(() => {
    setPosts([]);
    setPage(1);
    pageRef.current = 1;
    setHasMore(false);
    setActionError('');
    setLoading(tab !== 'nearby');
  }, [tab, country]);

  // debounce typing
  useEffect(() => {
    const t = setTimeout(() => load(), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [country, tab, q]);

  // a follow/save elsewhere in Social (another pane, the post screen) — refresh page 1 quietly,
  // but not when more pages are loaded (that would collapse the list back to page 1)
  useEffect(() => {
    if (sync === seenSync.current) return;
    seenSync.current = sync;
    if (pageRef.current === 1) load({ silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync]);

  /** the live marketplace catalogue → stores (the section simply shows the bundled catalogue if it fails) */
  const loadStores = useCallback(() => {
    Promise.all([marketplace.products().catch(() => [] as MpProduct[]), marketplace.categories().catch(() => [] as MpCategory[])])
      .then(([p, c]) => setStores(storesFrom(p, c)))
      .catch(() => setStores([]));
  }, []);

  useEffect(() => {
    loadStores();
  }, [loadStores]);

  /** merchants near you = the live marketplace stores of this country, nothing bundled */
  const nearYou = useMemo<Merchant[]>(() => liveMerchants(stores, country).slice(0, 10), [stores, country]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadStores();
    load({ silent: true });
  }, [load, loadStores]);

  const loadMore = useCallback(async () => {
    if (moreBusy.current || loading || !hasMore || tab === 'nearby') return;
    const id = reqId.current; // the list this page belongs to
    moreBusy.current = true;
    setLoadingMore(true);
    try {
      const res = await social.feed({ country, mode: tab, search: q, page: page + 1 });
      if (reqId.current !== id) return; // the tab / search changed meanwhile — this page is stale
      setPosts(prev => [...prev, ...res.items]);
      setPage(res.page);
      pageRef.current = res.page;
      setHasMore(res.hasMore);
    } catch (e: any) {
      if (reqId.current === id) setActionError(e?.message || 'Could not load more posts');
    } finally {
      moreBusy.current = false;
      setLoadingMore(false);
    }
  }, [country, tab, q, page, hasMore, loading]);

  /** next page as the customer nears the bottom — "Load more" stays as the fallback */
  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      if (contentOffset.y + layoutMeasurement.height >= contentSize.height - PREFETCH_PX) loadMore();
    },
    [loadMore],
  );

  const toggleFollow = useCallback(
    async (post: SocialPost) => {
      setBusyId(`f:${post.merchant.id}`);
      try {
        const next = !post.following;
        await social.setFollowing(post.merchant.id, next);
        setPosts(prev => prev.map(p => (p.merchant.id === post.merchant.id ? { ...p, following: next } : p)));
        setActionError('');
        dispatch(bumpSync());
      } catch (e: any) {
        setActionError(e?.message || 'Could not update follow');
      } finally {
        setBusyId(null);
      }
    },
    [dispatch],
  );

  const toggleSave = useCallback(
    async (post: SocialPost) => {
      setBusyId(`s:${post.id}`);
      try {
        const next = !post.saved;
        await social.setSaved(post.id, next);
        setPosts(prev => (tab === 'saved' && !next ? prev.filter(p => p.id !== post.id) : prev.map(p => (p.id === post.id ? { ...p, saved: next } : p))));
        setActionError('');
        dispatch(bumpSync());
      } catch (e: any) {
        setActionError(e?.message || 'Could not update saved posts');
      } finally {
        setBusyId(null);
      }
    },
    [tab, dispatch],
  );

  const open = useCallback((post: SocialPost) => navigation.navigate('Merchant', { id: post.id }), [navigation]);
  const openComments = useCallback((post: SocialPost) => navigation.navigate('Merchant', { id: post.id, comments: true }), [navigation]);
  const share = useCallback((post: SocialPost) => {
    Share.share({ message: `${post.product.name} at ${post.merchant.name} on AppO Social` }).catch(() => {});
  }, []);
  const isBusy = (post: SocialPost) => busyId === `f:${post.merchant.id}` || busyId === `s:${post.id}`;

  /** a real store opens its shop; a catalogue merchant opens the directory */
  const openMerchant = useCallback(
    (m: Merchant) => (m.merchantId ? navigation.navigate('Store', { merchantId: m.merchantId }) : navigation.navigate('Social', { tab: 'merchants' })),
    [navigation],
  );
  const openCategory = useCallback(
    (key: CategoryKey) => {
      const service = CATEGORY_SERVICE[key];
      if (service) navigation.navigate('MarketCategory', { category: service });
      else navigation.navigate('Marketplace');
    },
    [navigation],
  );
  const openPromo = useCallback(
    (go: 'offers' | 'cashback' | 'travel') =>
      navigation.navigate(go === 'cashback' ? 'Cashback' : go === 'travel' ? 'MarketCategory' : 'Offers', go === 'travel' ? { category: 'travel' } : undefined),
    [navigation],
  );

  const [spotlight, ...rest] = posts;
  const countLabel =
    tab === 'nearby'
      ? nearYou.length
        ? `${nearYou.length} ${nearYou.length === 1 ? 'place' : 'places'}`
        : undefined
      : posts.length
        ? `${posts.length} ${posts.length === 1 ? 'post' : 'posts'}`
        : undefined;

  const emptyCopy: EmptyCopy = q.trim()
    ? { title: `No results for "${q.trim()}"`, sub: 'Try another merchant or product name.' }
    : tab === 'following'
      ? { title: 'You are not following anyone yet', sub: 'Follow a merchant to see their posts here.', cta: 'Find merchants', onCta: () => navigation.navigate('Social', { tab: 'merchants' }) }
      : tab === 'saved'
        ? { title: 'Nothing saved yet', sub: 'Tap the bookmark on a post to keep it in your Collection.' }
        : { title: 'A new place to discover.', sub: 'Approved merchant posts will appear here. No sample offers are shown as live content.' };

  const cardProps = (post: SocialPost) => ({
    post,
    busy: isBusy(post),
    onPress: () => open(post),
    onSave: () => toggleSave(post),
    onFollow: () => toggleFollow(post),
    onComment: () => openComments(post),
    onShare: () => share(post),
  });

  const countryName = countryByCode(country).name;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <BrandHeader />
      <SearchBar value={q} onChange={setQ} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: SOCIAL_BAR_H + 24 }}
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        scrollEventThrottle={48}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={BLUE} />}>
        {/* hero — the client's banner artwork, unchanged. Fabric needs explicit pixel width/height
            on an image like this (a % width + aspectRatio renders at the wrong size), so it is
            measured from the window rather than styled with a percentage. */}
        <View style={[styles.hero, shadow.card]}>
          <Image source={HERO} style={{ width: heroW, height: Math.round(heroW / HERO_RATIO) }} resizeMode="cover" />
        </View>

        {/* For You · Following · Saved · Nearby */}
        <Segmented items={TABS} value={tab} onChange={setTab} />

        {/* explore by category */}
        <SectionHead title="Explore by Category" action="See all" onAction={() => navigation.navigate('Marketplace')} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
          {CATEGORIES.filter(c => c.key !== 'more').map(c => (
            <CategoryTile key={c.key} cat={c} width={TILE_W} onPress={() => openCategory(c.key)} />
          ))}
        </ScrollView>

        {/* promotions — Offers · Travel · Cashback (unrelated to the feed) */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.promoRow} style={{ marginTop: spacing.lg }}>
          {PROMOS.map(p => (
            <PromoCard key={p.key} promo={p} width={promoW} onPress={() => openPromo(p.go)} />
          ))}
        </ScrollView>

        {/* offers near you — real stores first, then the discovery catalogue */}
        {nearYou.length > 0 && tab !== 'nearby' ? (
          <>
            <SectionHead title="Offers Near You" action="See all" onAction={() => setTab('nearby')} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.merchantRow}>
              {nearYou.map(m => (
                <MerchantCard key={m.id} merchant={m} width={MERCHANT_W} onPress={() => openMerchant(m)} />
              ))}
            </ScrollView>
          </>
        ) : null}

        {/* merchant banner */}
        <View style={[styles.join, shadow.card]}>
          <View style={styles.joinMark}>
            <Image source={images.appoEmblem} style={{ width: 34, height: 34 }} resizeMode="contain" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.joinTitle} numberOfLines={2}>Local Merchants. Global Opportunities.</Text>
            <Text style={styles.joinSub} numberOfLines={2}>Join AppO and grow your business today.</Text>
          </View>
          <TouchableOpacity style={styles.joinBtn} onPress={() => Linking.openURL(MERCHANT_JOIN_URL).catch(() => {})} accessibilityLabel="Join AppO as a merchant">
            <Text style={styles.joinBtnText}>Join Now</Text>
            <Icon name="chevron" size={13} color="#FFFFFF" strokeWidth={2.8} />
          </TouchableOpacity>
        </View>

        {/* feed */}
        <SectionHead title={tab === 'nearby' ? `${TITLES.nearby} · ${countryName}` : TITLES[tab]} action={countLabel} />
        {actionError ? (
          <View style={styles.actionErr}>
            <Text style={styles.actionErrText} numberOfLines={2}>{actionError}</Text>
            <TouchableOpacity onPress={() => setActionError('')} hitSlop={8} accessibilityLabel="Dismiss">
              <Icon name="close" size={14} color="#92400E" strokeWidth={2.4} />
            </TouchableOpacity>
          </View>
        ) : null}

        {tab === 'nearby' ? (
          nearYou.length === 0 ? (
            <Empty icon="storeFront" title="No merchants near you yet" sub={`Merchants in ${countryName} will show up here as they join AppO.`} />
          ) : (
            <View style={styles.grid}>
              {nearYou.map(m => (
                <MerchantCard key={m.id} merchant={m} width={cardW} onPress={() => openMerchant(m)} />
              ))}
            </View>
          )
        ) : loading ? (
          <>
            <View style={styles.spot}>
              <PostSkeleton width={heroW} photo={Math.round(heroW * 0.6)} lines={2} />
            </View>
            <View style={styles.grid}>
              <PostSkeleton width={cardW} photo={Math.round(cardW * 0.8)} />
              <PostSkeleton width={cardW} photo={Math.round(cardW * 0.8)} />
            </View>
          </>
        ) : error ? (
          <Empty icon="storeFront" title="Could not load this" sub={error} cta="Retry" onCta={() => load()} />
        ) : posts.length === 0 ? (
          <Empty icon={tab === 'saved' ? 'bookmark' : 'storeFront'} title={emptyCopy.title} sub={emptyCopy.sub} cta={emptyCopy.cta} onCta={emptyCopy.onCta} />
        ) : (
          <>
            {spotlight ? (
              <View style={styles.spot}>
                <SpotlightCard key={spotlight.id} width={heroW} {...cardProps(spotlight)} />
              </View>
            ) : null}
            {rest.length > 0 ? (
              <View style={styles.grid}>
                {rest.map(post => (
                  <PostCard key={post.id} width={cardW} {...cardProps(post)} />
                ))}
              </View>
            ) : null}
            {hasMore ? (
              loadingMore ? (
                <View style={styles.more}>
                  <ActivityIndicator color={BLUE} />
                </View>
              ) : (
                <TouchableOpacity style={styles.loadMore} onPress={loadMore}>
                  <Text style={styles.loadMoreText}>Load more</Text>
                </TouchableOpacity>
              )
            ) : posts.length > 2 ? (
              <Text style={styles.end}>You're all caught up</Text>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: SOCIAL_BG },
  hero: { marginHorizontal: spacing.base, borderRadius: radii.xxl, backgroundColor: '#E8F1FF', overflow: 'hidden' },
  catRow: { gap: spacing.ms, paddingHorizontal: spacing.base },
  promoRow: { gap: spacing.m, paddingHorizontal: spacing.base },
  merchantRow: { gap: spacing.m, paddingHorizontal: spacing.base, paddingBottom: 4 },
  join: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, marginHorizontal: spacing.base, marginTop: spacing.xl, padding: spacing.ml, borderRadius: radii.xxl, backgroundColor: '#E8F0FF', borderWidth: 1, borderColor: '#D6E2FF' },
  joinMark: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  joinTitle: { fontSize: 13.5, fontWeight: '800', color: NAVY, lineHeight: 17 },
  joinSub: { fontSize: 11.5, color: '#5B6685', marginTop: 2, lineHeight: 15 },
  joinBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 36, paddingHorizontal: 14, borderRadius: radii.full, backgroundColor: BLUE },
  joinBtnText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  actionErr: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginHorizontal: spacing.base, marginBottom: spacing.m, paddingHorizontal: spacing.m, paddingVertical: spacing.s, borderRadius: radii.lg, backgroundColor: '#FFF7E6' },
  actionErrText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#92400E' },
  spot: { paddingHorizontal: spacing.base, marginBottom: spacing.m },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: spacing.m, paddingHorizontal: spacing.base },
  more: { paddingVertical: spacing.xl, alignItems: 'center' },
  loadMore: { alignSelf: 'center', marginTop: spacing.lg, height: 44, paddingHorizontal: 24, borderRadius: radii.lg, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4E9F4', alignItems: 'center', justifyContent: 'center' },
  loadMoreText: { color: BLUE, fontWeight: '800', fontSize: 14 },
  end: { textAlign: 'center', fontSize: 12.5, color: '#8C93A8', marginTop: spacing.xl },
});
