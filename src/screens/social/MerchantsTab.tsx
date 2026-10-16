// screens/social/MerchantsTab.tsx — "Your Merchants".
//
// Built on GET /api/v1/social/merchants (the merchant directory), not on the feed: a merchant is
// listed there even when it has published nothing yet (`postCount: 0`), which is the only way this
// tab can show anything while the feed is still empty on UAT. The following feed is loaded
// alongside it so a followed merchant's latest posts appear under its row.
//
// The `Merchant` route takes a **post** id, so a merchant with no posts is deliberately not
// pressable — there is nothing to open. It can still be followed from here.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from '../../components/Icon';
import { shadow } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import { useAppSelector } from '../../store';
import { social, SocialMerchantRow, SocialPost } from '../../services/social';
import { BLUE, BrandHeader, Empty, PostRow, SectionHead, SOCIAL_BAR_H, SOCIAL_BG } from './ui';

export default function MerchantsTab() {
  const navigation = useNavigation<any>();
  const country = useAppSelector(s => s.discover.country);
  // bumped by a follow/save in Discover or on the post screen — this pane stays mounted, so refetch
  const sync = useAppSelector(s => s.discover.sync);
  const [merchants, setMerchants] = useState<SocialMerchantRow[]>([]);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    Promise.all([
      social.merchants({ country }),
      // the feed is a nice-to-have here — an empty or failing feed must not blank the directory
      social.feed({ country, mode: 'following' }).catch(() => ({ items: [] as SocialPost[] })),
    ])
      .then(([dir, following]) => {
        setMerchants(dir.items);
        setPosts(following.items);
      })
      .catch(e => setError(e?.message || 'Could not load your merchants'))
      .finally(() => setLoading(false));
  }, [country, sync]);

  useEffect(() => {
    load();
  }, [load]);

  const mine = useMemo(() => merchants.filter(m => m.following), [merchants]);
  const others = useMemo(() => merchants.filter(m => !m.following), [merchants]);
  const postsOf = useCallback((id: string) => posts.filter(p => p.merchant.id === id), [posts]);

  const setFollow = useCallback(async (m: SocialMerchantRow, next: boolean) => {
    setBusyId(m.id);
    setError('');
    try {
      await social.setFollowing(m.id, next);
      setMerchants(prev => prev.map(x => (x.id === m.id ? { ...x, following: next } : x)));
      if (!next) setPosts(prev => prev.filter(p => p.merchant.id !== m.id));
    } catch (e: any) {
      setError(e?.message || (next ? 'Could not follow' : 'Could not unfollow'));
    } finally {
      setBusyId(null);
    }
  }, []);

  const openPost = useCallback((post: SocialPost) => navigation.navigate('Merchant', { id: post.id }), [navigation]);

  const row = (m: SocialMerchantRow) => (
    <View key={m.id}>
      <MerchantLine merchant={m} busy={busyId === m.id} onToggle={() => setFollow(m, !m.following)} />
      {postsOf(m.id).map(p => (
        <PostRow key={p.id} post={p} onPress={() => openPost(p)} />
      ))}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <BrandHeader />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: SOCIAL_BAR_H + 24 }}>
        <SectionHead title="Your Merchants" action={mine.length ? `${mine.length} following` : undefined} />

        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={BLUE} />
          </View>
        ) : error && merchants.length === 0 ? (
          <Empty title="Could not load this" sub={error} cta="Retry" onCta={load} />
        ) : merchants.length === 0 ? (
          // nothing in the directory at all — one message, not "not following" plus "none exist"
          <Empty title="No merchants yet" sub="Merchants in your country will appear here as they join AppO." />
        ) : mine.length === 0 ? (
          <Empty
            title="You are not following any merchant yet"
            sub="Follow one below to get its offers, coupons and news first."
          />
        ) : (
          mine.map(row)
        )}

        {!loading && others.length > 0 ? (
          <>
            <SectionHead title="Merchants to follow" />
            {others.map(row)}
          </>
        ) : null}

        {error && merchants.length > 0 ? <Text style={styles.err}>{error}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

/** One directory row. Only what the API actually returns is shown — no invented category or city. */
const MerchantLine = React.memo(function MerchantLine({
  merchant,
  busy,
  onToggle,
}: {
  merchant: SocialMerchantRow;
  busy: boolean;
  onToggle: () => void;
}) {
  const meta = [
    merchant.country,
    merchant.currency,
    merchant.postCount === 0 ? 'No posts yet' : merchant.postCount === 1 ? '1 post' : merchant.postCount ? `${merchant.postCount} posts` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={[styles.row, shadow.card]}>
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{(merchant.name || '?').trim().charAt(0).toUpperCase()}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.name} numberOfLines={1}>
          {merchant.name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {meta}
        </Text>
      </View>
      {merchant.following ? (
        <TouchableOpacity style={styles.following} disabled={busy} onPress={onToggle} hitSlop={6}>
          {busy ? (
            <ActivityIndicator size="small" color={BLUE} />
          ) : (
            <>
              <Icon name="check" size={13} color={BLUE} strokeWidth={3} />
              <Text style={styles.followingText}>Following</Text>
            </>
          )}
        </TouchableOpacity>
      ) : (
        <TouchableOpacity style={styles.follow} disabled={busy} onPress={onToggle} hitSlop={6}>
          {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.followText}>Follow</Text>}
        </TouchableOpacity>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: SOCIAL_BG },
  loading: { paddingVertical: 60, alignItems: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.m,
    marginHorizontal: spacing.base,
    marginBottom: spacing.m,
  },
  avatar: { width: 46, height: 46, borderRadius: 15, backgroundColor: '#E8F0FF', alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 19, fontWeight: '800', color: BLUE },
  name: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  meta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  follow: { minWidth: 86, height: 34, borderRadius: 10, paddingHorizontal: 18, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center' },
  followText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  following: { minWidth: 96, flexDirection: 'row', alignItems: 'center', gap: 4, height: 34, borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#E8F0FF', justifyContent: 'center' },
  followingText: { color: BLUE, fontSize: 12.5, fontWeight: '800' },
  err: { color: colors.error, fontSize: 12.5, textAlign: 'center', marginTop: spacing.m, paddingHorizontal: spacing.base },
});
