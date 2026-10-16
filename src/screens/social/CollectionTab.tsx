// screens/social/CollectionTab.tsx — "Collection": posts the customer saved
// (GET /api/v1/social/feed?mode=saved), plus the offers and coupons they activated in the
// portal (live lists, unrelated to Social).

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from '../../components/Icon';
import { shadow } from '../../components/ui';
import { radii, spacing } from '../../theme';
import { useAppSelector } from '../../store';
import { Offer, portal } from '../../services/portalApi';
import { social, SocialPost } from '../../services/social';
import { BADGE_TONES } from '../../data/discover';
import { BLUE, BrandHeader, Empty, NAVY, PostRow, SectionHead, SOCIAL_BAR_H, SOCIAL_BG } from './ui';

export default function CollectionTab() {
  const navigation = useNavigation<any>();
  const country = useAppSelector(s => s.discover.country);
  // bumped by a follow/save in Discover or on the post screen — this pane stays mounted, so refetch
  const sync = useAppSelector(s => s.discover.sync);
  const [mine, setMine] = useState<SocialPost[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    Promise.all([
      social.feed({ country, mode: 'saved' }),
      portal.marketing.offers().catch(() => null),
      portal.marketing.coupons().catch(() => null),
    ])
      .then(([saved, of, cp]) => {
        setMine(saved.items);
        setOffers([...(((of as any)?.offers ?? []) as Offer[]), ...(((cp as any)?.coupons ?? (cp as any)?.offers ?? []) as Offer[])].slice(0, 10));
      })
      .catch(e => setError(e?.message || 'Could not load your Collection'))
      .finally(() => setLoading(false));
  }, [country, sync]);

  useEffect(() => {
    load();
  }, [load]);

  const open = useCallback((post: SocialPost) => navigation.navigate('Merchant', { id: post.id }), [navigation]);

  const unsave = useCallback(async (post: SocialPost) => {
    setBusyId(post.id);
    try {
      await social.setSaved(post.id, false);
      setMine(prev => prev.filter(p => p.id !== post.id));
    } catch (e: any) {
      setError(e?.message || 'Could not remove from your Collection');
    } finally {
      setBusyId(null);
    }
  }, []);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <BrandHeader />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: SOCIAL_BAR_H + 24 }}>
        <SectionHead title="Saved posts" action={mine.length ? `${mine.length}` : undefined} />

        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={BLUE} />
          </View>
        ) : error ? (
          <Empty title="Could not load this" sub={error} cta="Retry" onCta={load} />
        ) : mine.length === 0 ? (
          <Empty icon="bookmark" title="Your Collection is empty" sub="Tap the bookmark on a post to keep it here." />
        ) : (
          mine.map(post => (
            <PostRow
              key={post.id}
              post={post}
              onPress={() => open(post)}
              right={
                <TouchableOpacity disabled={busyId === post.id} onPress={() => unsave(post)} hitSlop={8} accessibilityLabel="Remove from collection">
                  <Icon name="bookmarkFill" size={20} color={BLUE} />
                </TouchableOpacity>
              }
            />
          ))
        )}

        <SectionHead title="My offers & coupons" action="See All" onAction={() => navigation.navigate('Offers')} />
        {offers.length === 0 ? (
          <Empty icon="tagFill" title="No offers saved yet" sub="Offers you activate in AppO Rewards show up here." cta="Browse offers" onCta={() => navigation.navigate('Offers')} />
        ) : (
          offers.map((o, i) => {
            const kind = (o.type || o.offer_type || '').toLowerCase();
            const tone = kind.includes('cashback') ? BADGE_TONES.green : kind.includes('coupon') ? BADGE_TONES.purple : kind.includes('discount') ? BADGE_TONES.orange : BADGE_TONES.blue;
            const v = Number(o.value) || 0;
            return (
              <TouchableOpacity key={`${o.id}-${i}`} style={[styles.offer, shadow.card]} onPress={() => navigation.navigate('Offers')}>
                <View style={[styles.offerBadge, { backgroundColor: tone.bg }]}>
                  <Text style={[styles.offerValue, { color: tone.fg }]}>{v > 0 ? `${v}%` : 'OFF'}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.offerName} numberOfLines={1}>{o.name || o.description || 'Offer'}</Text>
                  <Text style={styles.offerMeta} numberOfLines={1}>
                    {o.merchant_name || 'AppO merchant'}
                    {o.code ? ` · ${o.code}` : ''}
                  </Text>
                </View>
                <Icon name="chevron" size={18} color="#B8BFCE" />
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: SOCIAL_BG },
  loading: { paddingVertical: 60, alignItems: 'center' },
  offer: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: '#FFFFFF', borderRadius: radii.xxl, padding: spacing.m, marginHorizontal: spacing.base, marginBottom: spacing.s },
  offerBadge: { width: 56, height: 46, borderRadius: radii.lg, alignItems: 'center', justifyContent: 'center' },
  offerValue: { fontSize: 16, fontWeight: '800' },
  offerName: { fontSize: 14, fontWeight: '700', color: NAVY },
  offerMeta: { fontSize: 11.5, color: '#8C93A8', marginTop: 2 },
  link: { color: BLUE },
});
