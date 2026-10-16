// screens/social/ProfileTab.tsx — the AppO Social profile: who the customer is, what they follow
// and saved, their AppO rewards, and the shortcuts back into the wallet.

import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon, { IconName } from '../../components/Icon';
import Avatar from '../../components/Avatar';
import { shadow } from '../../components/ui';
import { radii, spacing } from '../../theme';
import { useAppSelector } from '../../store';
import { countryByCode } from '../../data/discover';
import { social } from '../../services/social';
import { BLUE, BrandHeader, NAVY, SectionHead, SOCIAL_BAR_H, SOCIAL_BG } from './ui';

export default function ProfileTab() {
  const navigation = useNavigation<any>();
  const user = useAppSelector(s => s.session.user);
  const loyalty = useAppSelector(s => s.session.loyalty);
  const country = useAppSelector(s => s.discover.country);
  const c = countryByCode(country);

  // Best-effort counts from the real feed (GET /social/feed?mode=following|saved): the first
  // page's item count, "+" when there is more than one page.
  const [following, setFollowing] = useState<{ n: number; more: boolean } | null>(null);
  const [saved, setSaved] = useState<{ n: number; more: boolean } | null>(null);

  useEffect(() => {
    let alive = true;
    social
      .feed({ country, mode: 'following' })
      .then(r => alive && setFollowing({ n: r.items.length, more: r.hasMore }))
      .catch(() => alive && setFollowing(null));
    social
      .feed({ country, mode: 'saved' })
      .then(r => alive && setSaved({ n: r.items.length, more: r.hasMore }))
      .catch(() => alive && setSaved(null));
    return () => {
      alive = false;
    };
  }, [country]);

  const followingLabel = following ? `${following.n}${following.more ? '+' : ''} following` : '…';
  const savedLabel = saved ? `${saved.n}${saved.more ? '+' : ''} saved` : '…';

  const rows: { key: string; label: string; sub: string; icon: IconName; go: () => void }[] = [
    { key: 'merchants', label: 'Your Merchants', sub: followingLabel, icon: 'storeFront', go: () => navigation.navigate('Social', { tab: 'merchants' }) },
    { key: 'collection', label: 'Collection', sub: savedLabel, icon: 'bookmark', go: () => navigation.navigate('Social', { tab: 'collection' }) },
    { key: 'rewards', label: 'Rewards & Offers', sub: 'Cashback, coupons, loyalty', icon: 'giftFill', go: () => navigation.navigate('Tabs', { screen: 'VAS' }) },
    { key: 'orders', label: 'Marketplace orders', sub: 'Track what you bought', icon: 'bagFill', go: () => navigation.navigate('Marketplace') },
    { key: 'account', label: 'AppO account', sub: 'Profile, security, cards', icon: 'userFill', go: () => navigation.navigate('Tabs', { screen: 'Profile' }) },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <BrandHeader />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: SOCIAL_BAR_H + 24 }}>
        <View style={[styles.card, shadow.card]}>
          <View style={styles.top}>
            <Avatar name={user?.full_name || user?.email} size={64} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.name} numberOfLines={1}>{user?.full_name || 'AppO member'}</Text>
              <Text style={styles.meta} numberOfLines={1}>
                {c.flag} {c.name}
                {user?.phone ? ` · +${user.phone}` : ''}
              </Text>
            </View>
          </View>
          <View style={styles.stats}>
            <Stat n={following?.n ?? 0} suffix={following?.more ? '+' : ''} label="Following" />
            <View style={styles.statLine} />
            <Stat n={saved?.n ?? 0} suffix={saved?.more ? '+' : ''} label="Saved" />
            <View style={styles.statLine} />
            <Stat n={loyalty?.points_balance ?? 0} label="Points" />
          </View>
          <TouchableOpacity style={styles.edit} onPress={() => navigation.navigate('Tabs', { screen: 'Profile' })}>
            <Text style={styles.editText}>Edit profile</Text>
          </TouchableOpacity>
        </View>

        <SectionHead title="Your AppO Social" />
        <View style={[styles.list, shadow.card]}>
          {rows.map((r, i) => (
            <TouchableOpacity key={r.key} style={[styles.row, i > 0 && styles.rowLine]} onPress={r.go}>
              <View style={styles.rowIcon}>
                <Icon name={r.icon} size={19} color={BLUE} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowLabel}>{r.label}</Text>
                <Text style={styles.rowSub}>{r.sub}</Text>
              </View>
              <Icon name="chevron" size={18} color="#B8BFCE" />
            </TouchableOpacity>
          ))}
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ n, label, suffix = '' }: { n: number; label: string; suffix?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={styles.statN}>{n.toLocaleString()}{suffix}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: SOCIAL_BG },
  card: { backgroundColor: '#FFFFFF', borderRadius: radii.xxl, marginHorizontal: spacing.base, marginTop: spacing.s, padding: spacing.base },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  name: { fontSize: 17, fontWeight: '800', color: NAVY },
  meta: { fontSize: 12.5, color: '#8C93A8', marginTop: 2 },
  stats: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.base, paddingTop: spacing.m, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E7EBF5' },
  statLine: { width: StyleSheet.hairlineWidth, height: 28, backgroundColor: '#E7EBF5' },
  statN: { fontSize: 17, fontWeight: '800', color: NAVY },
  statLabel: { fontSize: 11.5, color: '#8C93A8', marginTop: 2 },
  edit: { height: 42, borderRadius: radii.lg, backgroundColor: '#E8F0FF', alignItems: 'center', justifyContent: 'center', marginTop: spacing.base },
  editText: { color: BLUE, fontWeight: '800', fontSize: 14 },
  list: { backgroundColor: '#FFFFFF', borderRadius: radii.xxl, marginHorizontal: spacing.base, paddingHorizontal: spacing.m },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#EEF1F8' },
  rowIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#EEF4FF', alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: 14.5, fontWeight: '700', color: NAVY },
  rowSub: { fontSize: 12, color: '#8C93A8', marginTop: 1 },
});
