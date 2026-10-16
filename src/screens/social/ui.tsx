// screens/social/ui.tsx — the pieces AppO Social's screens share, built to the client's AppO Social
// design: the brand header (logo · tagline · country · bell · avatar), the search bar with its QR
// button, the category tiles, the promotion cards and the merchant card with its offer badges —
// plus the feed's own blocks: the pill tabs, the merchant bubbles, the Spotlight card, the grid
// post card, the Follow pill and the loading skeleton.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Image, Keyboard, Modal, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useNavigation } from '@react-navigation/native';
import Icon, { IconName } from '../../components/Icon';
import { shadow } from '../../components/ui';
import { images } from '../../assets';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { addComment, setCountry, toggleLikePost, toggleSaveMerchant } from '../../store/discoverSlice';
import type { PostComment } from '../../store/discoverSlice';
import { BADGE_TONES, Category, countryByCode, Merchant, Promo } from '../../data/discover';
import { useCountries } from '../../services/catalog';
import type { SocialPost, SocialProduct } from '../../services/social';
import { offerSummary } from '../../services/social';

export const SOCIAL_BAR_H = 62;
export const SOCIAL_BG = '#F6F8FC';
export const BLUE = '#1E6BFF';
export const NAVY = '#0A1E5A';

/** Android decodes big JPEGs at the view's size instead of full resolution */
export const fast = Platform.OS === 'android' ? ({ resizeMethod: 'resize' as const, fadeDuration: 0 }) : {};

/* ------------------------------------------------------------------ header */

export function BrandHeader({ onBack }: { onBack?: () => void }) {
  const navigation = useNavigation<any>();
  const dispatch = useAppDispatch();
  const code = useAppSelector(s => s.discover.country);
  const user = useAppSelector(s => s.session.user);
  const [pick, setPick] = useState(false);
  const { value: countries } = useCountries(); // GET /countries — the platform's operating countries
  const country = countryByCode(code);

  return (
    <View style={styles.header}>
      <TouchableOpacity
        style={styles.brand}
        activeOpacity={0.8}
        onPress={onBack || (() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Tabs')))}>
        <Image source={images.appoEmblem} style={styles.brandMark} resizeMode="contain" />
        <View style={{ minWidth: 0 }}>
          <Text style={styles.brandName} numberOfLines={1}>
            AppO <Text style={{ color: BLUE }}>Social</Text>
          </Text>
          <Text style={styles.brandTag} numberOfLines={1}>Connect · Discover · Save · Pay</Text>
        </View>
      </TouchableOpacity>

      <TouchableOpacity style={styles.country} onPress={() => setPick(true)} accessibilityLabel="Change country">
        <Icon name="pin" size={14} color={BLUE} strokeWidth={2.2} />
        <Text style={styles.countryFlag}>{country.flag}</Text>
        <Icon name="chevronDown" size={14} color={NAVY} strokeWidth={2.2} />
      </TouchableOpacity>

      <TouchableOpacity style={styles.headBtn} onPress={() => navigation.navigate('Notifications')} accessibilityLabel="Notifications">
        <Icon name="bellFill" size={20} color={NAVY} />
        <View style={styles.headBadge}>
          <Text style={styles.headBadgeText}>3</Text>
        </View>
      </TouchableOpacity>
      <TouchableOpacity style={[styles.headBtn, styles.headAvatar]} onPress={() => navigation.navigate('Social', { tab: 'profile' })} accessibilityLabel="Profile">
        <Icon name="userFill" size={20} color={BLUE} />
      </TouchableOpacity>

      <Modal visible={pick} transparent animationType="fade" onRequestClose={() => setPick(false)}>
        <Pressable style={styles.sheetScrim} onPress={() => setPick(false)}>
          <View style={[styles.sheet, shadow.float]}>
            <Text style={styles.sheetTitle}>Browse offers in</Text>
            {countries.map(c => (
              <TouchableOpacity
                key={c.code}
                style={[styles.sheetRow, c.code === code && styles.sheetRowOn]}
                onPress={() => {
                  dispatch(setCountry(c.code));
                  setPick(false);
                }}>
                <Text style={styles.sheetFlag}>{c.flag}</Text>
                <Text style={styles.sheetName}>{c.name}</Text>
                {c.code === code ? <Icon name="check" size={18} color={BLUE} strokeWidth={2.6} /> : null}
              </TouchableOpacity>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

/** search field + the QR button of the design */
export function SearchBar({ value, onChange, onSubmit, placeholder = 'Search for merchants, offers, categories…' }: { value?: string; onChange?: (t: string) => void; onSubmit?: () => void; placeholder?: string }) {
  const navigation = useNavigation<any>();
  return (
    <View style={styles.searchRow}>
      <View style={[styles.search, shadow.card]}>
        <Icon name="search" size={19} color="#8C93A8" strokeWidth={2} />
        <TextInput
          value={value}
          onChangeText={onChange}
          onSubmitEditing={onSubmit}
          placeholder={placeholder}
          placeholderTextColor="#9BA1B4"
          returnKeyType="search"
          style={styles.searchInput}
        />
      </View>
      <TouchableOpacity style={[styles.qrBtn, shadow.card]} onPress={() => navigation.navigate('ScanQr')} accessibilityLabel="Scan & Pay">
        <Icon name="qrFill" size={22} color={BLUE} />
      </TouchableOpacity>
    </View>
  );
}

/* ------------------------------------------------------------------ section header */

export function SectionHead({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action && onAction ? (
        <TouchableOpacity style={styles.seeAll} onPress={onAction} hitSlop={8}>
          <Text style={styles.seeAllText}>{action}</Text>
          <Icon name="chevron" size={14} color={BLUE} strokeWidth={2.4} />
        </TouchableOpacity>
      ) : action ? (
        <Text style={styles.sectionMeta}>{action}</Text>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ category tile */

export const CategoryTile = React.memo(function CategoryTile({ cat, width, onPress }: { cat: Category; width: number; onPress: () => void }) {
  return (
    <TouchableOpacity style={[styles.cat, { width }]} activeOpacity={0.85} onPress={onPress}>
      <View style={[styles.catBox, { backgroundColor: cat.bg }]}>
        <Icon name={cat.icon} size={24} color={cat.fg} />
      </View>
      <Text style={styles.catLabel} numberOfLines={2}>{cat.label}</Text>
    </TouchableOpacity>
  );
});

/* ------------------------------------------------------------------ promotion card */

const PROMO_H = 112;

/** the promotion block exactly as in the client's Discover mock: pastel card, two-line bold
 *  upper-case title in the accent colour, a small pitch, a white pill CTA, and the mock's own
 *  illustration on the right half (its left edge dissolves into the pastel so there is no seam). */
export const PromoCard = React.memo(function PromoCard({ promo, width, onPress }: { promo: Promo; width: number; onPress: () => void }) {
  const artW = Math.round(width * 0.5);
  const fadeW = Math.round(artW * 0.42);
  const fadeId = `pf-${promo.key}`;
  return (
    <TouchableOpacity style={[styles.promo, shadow.card, { width, backgroundColor: promo.from }]} activeOpacity={0.9} onPress={onPress}>
      <Image source={promo.art} style={{ position: 'absolute', right: 0, top: 0, width: artW, height: PROMO_H }} resizeMode="cover" {...fast} />
      <Svg width={fadeW} height={PROMO_H} style={{ position: 'absolute', left: width - artW, top: 0 }} pointerEvents="none">
        <Defs>
          <LinearGradient id={fadeId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={promo.from} stopOpacity="1" />
            <Stop offset="1" stopColor={promo.from} stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={fadeW} height={PROMO_H} fill={`url(#${fadeId})`} />
      </Svg>
      <View style={[styles.promoBody, { width: Math.round(width * 0.56) }]}>
        <Text style={[styles.promoTitle, { color: promo.fg }]} numberOfLines={2}>{promo.title.toUpperCase()}</Text>
        <Text style={styles.promoSub} numberOfLines={2}>{promo.sub}</Text>
        <View style={styles.promoCta}>
          <Text style={[styles.promoCtaText, { color: promo.fg }]}>{promo.cta}</Text>
          <Icon name="chevron" size={10} color={promo.fg} strokeWidth={2.8} />
        </View>
      </View>
    </TouchableOpacity>
  );
});

/* ------------------------------------------------------------------ merchant card */

export const MerchantCard = React.memo(function MerchantCard({ merchant, width, onPress }: { merchant: Merchant; width: number; onPress: () => void }) {
  const dispatch = useAppDispatch();
  const saved = useAppSelector(s => s.discover.saved.includes(merchant.id));
  const tone = merchant.badgeTone ? BADGE_TONES[merchant.badgeTone] : BADGE_TONES.blue;
  const save = useCallback(() => dispatch(toggleSaveMerchant(merchant.id)), [dispatch, merchant.id]);

  return (
    <TouchableOpacity style={[styles.card, shadow.card, { width }]} activeOpacity={0.9} onPress={onPress}>
      <View>
        <Image source={merchant.photo} style={{ width, height: Math.round(width * 0.6), backgroundColor: '#E8ECF4' }} resizeMode="cover" {...fast} />
        {merchant.ribbon ? (
          <View style={styles.ribbon}>
            <Text style={styles.ribbonText}>{merchant.ribbon}</Text>
          </View>
        ) : null}
        <TouchableOpacity style={styles.heart} onPress={save} hitSlop={6} accessibilityLabel={saved ? 'Remove from collection' : 'Save to collection'}>
          <Icon name={saved ? 'heartFill' : 'heart'} size={17} color={saved ? colors.error : NAVY} strokeWidth={2} />
        </TouchableOpacity>
        {merchant.badge ? (
          <View style={[styles.badgeOnPhoto, { backgroundColor: tone.bg }]}>
            <Text style={[styles.badgeText, { color: tone.fg }]} numberOfLines={1}>{merchant.badge}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.cardBody}>
        <View style={styles.cardTitleRow}>
          <Text style={styles.cardName} numberOfLines={1}>{merchant.name}</Text>
          {merchant.verified ? (
            <View style={styles.tick}>
              <Icon name="check" size={9} color="#FFFFFF" strokeWidth={3.4} />
            </View>
          ) : null}
        </View>
        <Text style={styles.cardMeta} numberOfLines={1}>
          {merchant.kind} · {merchant.city}
        </Text>
        {merchant.rating || merchant.distance ? (
          <View style={styles.cardFacts}>
            {merchant.rating ? (
              <View style={styles.fact}>
                <Icon name="starFill" size={11} color="#F5A300" />
                <Text style={styles.factText}>{merchant.rating.toFixed(1)}</Text>
              </View>
            ) : <View />}
            {merchant.distance ? (
              <View style={styles.fact}>
                <Icon name="pin" size={11} color="#8C93A8" strokeWidth={2.2} />
                <Text style={styles.factMuted}>{merchant.distance}</Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
});

/** wide row used by "Your Merchants" and "Collection" */
export const MerchantRow = React.memo(function MerchantRow({ merchant, onPress, right }: { merchant: Merchant; onPress: () => void; right?: React.ReactNode }) {
  const tone = merchant.badgeTone ? BADGE_TONES[merchant.badgeTone] : BADGE_TONES.blue;
  return (
    <TouchableOpacity style={[styles.row, shadow.card]} activeOpacity={0.9} onPress={onPress}>
      <Image source={merchant.photo} style={styles.rowImg} resizeMode="cover" {...fast} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.cardTitleRow}>
          <Text style={styles.cardName} numberOfLines={1}>{merchant.name}</Text>
          {merchant.verified ? (
            <View style={styles.tick}>
              <Icon name="check" size={9} color="#FFFFFF" strokeWidth={3.4} />
            </View>
          ) : null}
        </View>
        <Text style={styles.cardMeta} numberOfLines={1}>
          {merchant.kind} · {merchant.city}
        </Text>
        {merchant.badge ? (
          <View style={[styles.badge, { backgroundColor: tone.bg }]}>
            <Text style={[styles.badgeText, { color: tone.fg }]} numberOfLines={1}>{merchant.badge}</Text>
          </View>
        ) : null}
      </View>
      {right ?? <Icon name="chevron" size={18} color={colors.textTertiary} />}
    </TouchableOpacity>
  );
});

/* ------------------------------------------------------------------ empty state */

export function Empty({ icon = 'storeFront', title, sub, cta, onCta }: { icon?: IconName; title: string; sub?: string; cta?: string; onCta?: () => void }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon name={icon} size={26} color={BLUE} strokeWidth={1.8} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {sub ? <Text style={styles.emptySub}>{sub}</Text> : null}
      {cta ? (
        <TouchableOpacity style={styles.emptyBtn} onPress={onCta}>
          <Text style={styles.emptyBtnText}>{cta}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/** the width a merchant card should take on this screen (two per row, min 160) */
export function useCardWidth() {
  const { width } = useWindowDimensions();
  // no minimum: with the grid's 12px gap a 160 floor made two cards overflow a 360dp row and wrap
  return Math.floor((width - spacing.base * 2 - spacing.m) / 2);
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, paddingHorizontal: spacing.base, paddingVertical: spacing.s },
  brand: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.s, minWidth: 0 },
  brandMark: { width: 38, height: 38 },
  brandName: { fontSize: 19, fontWeight: '800', color: NAVY, letterSpacing: -0.4 },
  brandTag: { fontSize: 10, color: '#8C93A8', marginTop: -1 },
  country: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 36, paddingHorizontal: 10, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4E9F4' },
  countryFlag: { fontSize: 15 },
  headBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E4E9F4' },
  headAvatar: { backgroundColor: '#E3EDFF', borderColor: '#D6E2FF' },
  headBadge: { position: 'absolute', top: -2, right: -2, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.error, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: SOCIAL_BG },
  headBadgeText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '800' },
  sheetScrim: { flex: 1, backgroundColor: 'rgba(10,30,90,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.base, paddingBottom: spacing.xxl },
  sheetTitle: { fontSize: 13, color: '#8C93A8', marginBottom: spacing.s },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m, paddingHorizontal: spacing.m, borderRadius: radii.lg },
  sheetRowOn: { backgroundColor: '#EEF4FF' },
  sheetFlag: { fontSize: 22 },
  sheetName: { flex: 1, fontSize: 15, fontWeight: '600', color: NAVY },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, paddingHorizontal: spacing.base, paddingBottom: spacing.s },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.s, height: 50, borderRadius: radii.xl, backgroundColor: '#FFFFFF', paddingHorizontal: spacing.base, borderWidth: 1, borderColor: '#E9EDF7' },
  searchInput: { flex: 1, fontSize: 14, color: colors.textInput, paddingVertical: 0 },
  qrBtn: { width: 50, height: 50, borderRadius: radii.xl, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E9EDF7' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.base, marginTop: spacing.lg, marginBottom: spacing.m },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: NAVY, letterSpacing: -0.3 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  seeAllText: { fontSize: 13.5, color: BLUE, fontWeight: '700' },
  sectionMeta: { fontSize: 12.5, color: '#8C93A8', fontWeight: '600' },
  cat: { alignItems: 'center', gap: 7 },
  catBox: { width: 56, height: 56, borderRadius: radii.xl, alignItems: 'center', justifyContent: 'center' },
  catLabel: { fontSize: 10.5, fontWeight: '700', color: NAVY, textAlign: 'center', lineHeight: 13 },
  promo: { height: PROMO_H, borderRadius: radii.xl, overflow: 'hidden' },
  promoBody: { position: 'absolute', left: 0, top: 0, height: PROMO_H, paddingLeft: 12, paddingTop: 11, paddingBottom: 9, justifyContent: 'space-between' },
  promoTitle: { fontSize: 12.5, fontWeight: '900', letterSpacing: 0.2, lineHeight: 14.5 },
  promoSub: { fontSize: 9.5, color: '#3F4A5C', lineHeight: 12, marginTop: 2 },
  promoCta: { flexDirection: 'row', alignItems: 'center', gap: 1, alignSelf: 'flex-start', height: 22, paddingHorizontal: 8, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.78)', marginTop: 4 },
  promoCtaText: { fontSize: 10, fontWeight: '800' },
  card: { backgroundColor: '#FFFFFF', borderRadius: radii.xxl, overflow: 'hidden' },
  ribbon: { position: 'absolute', top: 10, left: 0, backgroundColor: '#E5362F', borderTopRightRadius: 12, borderBottomRightRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
  ribbonText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  heart: { position: 'absolute', top: 8, right: 8, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' },
  cardBody: { padding: spacing.m, gap: 3 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cardName: { fontSize: 14.5, fontWeight: '800', color: NAVY, flexShrink: 1 },
  tick: { width: 14, height: 14, borderRadius: 7, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center' },
  cardMeta: { fontSize: 11.5, color: '#8C93A8' },
  badge: { alignSelf: 'flex-start', borderRadius: radii.chip, paddingHorizontal: 10, paddingVertical: 4, marginTop: 4 },
  badgeOnPhoto: { position: 'absolute', left: 8, bottom: 8, maxWidth: '85%', borderRadius: radii.chip, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 11, fontWeight: '800' },
  cardFacts: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  factText: { fontSize: 11, fontWeight: '800', color: NAVY },
  factMuted: { fontSize: 11, fontWeight: '600', color: '#8C93A8' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: '#FFFFFF', borderRadius: radii.xxl, padding: spacing.m, marginHorizontal: spacing.base, marginBottom: spacing.s },
  rowImg: { width: 66, height: 66, borderRadius: radii.lg, backgroundColor: '#E8ECF4' },
  empty: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: spacing.xl, gap: 6 },
  emptyIcon: { width: 62, height: 62, borderRadius: 31, backgroundColor: '#E8F0FF', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: NAVY },
  emptySub: { fontSize: 13, color: '#8C93A8', textAlign: 'center' },
  emptyBtn: { marginTop: spacing.m, height: 42, borderRadius: radii.lg, backgroundColor: BLUE, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center' },
  emptyBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  photoFallback: { backgroundColor: '#E3EDFF', alignItems: 'center', justifyContent: 'center', padding: spacing.m },
  photoFallbackText: { fontSize: 13, fontWeight: '800', color: BLUE, textAlign: 'center' },
  merchantRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  merchantIcon: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#E3EDFF', alignItems: 'center', justifyContent: 'center' },
  merchantIconText: { fontSize: 10, fontWeight: '800', color: BLUE },
  merchantName: { flex: 1, fontSize: 11.5, fontWeight: '700', color: NAVY },
  followLink: { fontSize: 11, fontWeight: '800', color: BLUE },
});

/* ------------------------------------------------------------------ post photo (with fallback) */

/** A post's picture, falling back to its product name if the image fails to load
 *  (a broken link, or a host no longer in capabilities.mediaHosts). */
export const PostPhoto = React.memo(function PostPhoto({ uri, name, style }: { uri: string; name: string; style: any }) {
  const [broken, setBroken] = useState(false);
  if (broken || !uri) {
    return (
      <View style={[style, styles.photoFallback]}>
        <Text style={styles.photoFallbackText} numberOfLines={3}>{name}</Text>
      </View>
    );
  }
  return <Image source={{ uri }} style={style} resizeMode="cover" onError={() => setBroken(true)} {...fast} />;
});

/* ------------------------------------------------------------------ feed building blocks */

type PostCardProps = { post: SocialPost; width: number; busy?: boolean; onPress: () => void; onSave: () => void; onFollow: () => void; onComment: () => void; onShare?: () => void };

const EMPTY_COMMENTS: PostComment[] = [];

/** "$9.50" / "PAB 9.50" from a post's product, or '' when the merchant set no price. */
export function priceLabel(p?: SocialProduct | null): string {
  if (p?.price === undefined || p?.price === null || p?.price === '') return '';
  const n = Number(p.price);
  if (Number.isNaN(n)) return '';
  const cur = (p.currency || 'USD').toUpperCase();
  return cur === 'USD' ? `$${n.toFixed(2)}` : `${cur} ${n.toFixed(2)}`;
}

const initialOf = (name: string) => (name || '?').trim().slice(0, 1).toUpperCase();

/** navy scrim over a photo so white text on it stays readable — bottom-up (`up`) or from the left
 *  edge (`right`). react-native-svg, which the app already ships; explicit pixel size per the
 *  Fabric rule. */
function Scrim({ id, width, height, direction = 'up', strength = 0.9 }: { id: string; width: number; height: number; direction?: 'up' | 'right'; strength?: number }) {
  const up = direction === 'up';
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', left: 0, bottom: 0 }} pointerEvents="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2={up ? '0' : '1'} y2={up ? '1' : '0'}>
          <Stop offset="0" stopColor={NAVY} stopOpacity={up ? '0' : String(strength)} />
          <Stop offset={up ? '0.45' : '0.5'} stopColor={NAVY} stopOpacity={up ? '0.35' : '0.72'} />
          <Stop offset="1" stopColor={NAVY} stopOpacity={up ? String(strength) : '0.04'} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width={width} height={height} fill={`url(#${id})`} />
    </Svg>
  );
}

/** pill segmented control — For You · Following · Saved */
export function Segmented<T extends string>({ items, value, onChange }: { items: { key: T; label: string }[]; value: T; onChange: (key: T) => void }) {
  return (
    <View style={feed.seg}>
      {items.map(it => {
        const on = it.key === value;
        return (
          <TouchableOpacity
            key={it.key}
            style={feed.segItem}
            activeOpacity={0.85}
            onPress={() => onChange(it.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}>
            <Text style={[feed.segText, on && feed.segTextOn]}>{it.label}</Text>
            <View style={[feed.segLine, on && feed.segLineOn]} />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** Follow / Following pill (filled while not following, soft while following) */
export function FollowPill({ following, busy, small, onPress }: { following?: boolean; busy?: boolean; small?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      disabled={busy}
      onPress={onPress}
      hitSlop={6}
      style={[feed.follow, following && feed.followOn, small && feed.followSm, busy && { opacity: 0.55 }]}
      accessibilityLabel={following ? 'Unfollow merchant' : 'Follow merchant'}>
      <Icon name={following ? 'check' : 'plusBold'} size={small ? 11 : 13} color={following ? BLUE : '#FFFFFF'} strokeWidth={3} />
      <Text style={[feed.followText, following && feed.followTextOn, small && feed.followTextSm]}>{following ? 'Following' : 'Follow'}</Text>
    </TouchableOpacity>
  );
}

/** Like · Comment for one post. Likes and comments live on this phone only for now — the Social
 *  API has no like/comment endpoints yet (2026-09-23, see store/discoverSlice.ts) — so only the
 *  customer's own state is shown, never an invented count from other people. */
export function EngageRow({ postId, onComment, onShare, compact, right }: { postId: string; onComment: () => void; onShare?: () => void; compact?: boolean; right?: React.ReactNode }) {
  const dispatch = useAppDispatch();
  const liked = useAppSelector(s => s.discover.likes.includes(postId));
  const count = useAppSelector(s => (s.discover.comments[postId] || EMPTY_COMMENTS).length);
  const like = useCallback(() => dispatch(toggleLikePost(postId)), [dispatch, postId]);
  const sz = compact ? 17 : 19;
  return (
    <View style={feed.engage}>
      <TouchableOpacity style={feed.engageBtn} onPress={like} hitSlop={6} accessibilityLabel={liked ? 'Unlike' : 'Like'}>
        <Icon name={liked ? 'heartFill' : 'heart'} size={sz} color={liked ? '#E5362F' : NAVY} strokeWidth={2} />
        {!compact ? <Text style={[feed.engageText, liked && { color: '#E5362F' }]}>{liked ? 'Liked' : 'Like'}</Text> : null}
      </TouchableOpacity>
      <TouchableOpacity style={feed.engageBtn} onPress={onComment} hitSlop={6} accessibilityLabel="Comments">
        <Icon name="comment" size={sz} color={NAVY} strokeWidth={2} />
        {compact ? (
          count ? <Text style={feed.engageText}>{count}</Text> : null
        ) : (
          <Text style={feed.engageText}>{count ? `${count} ${count === 1 ? 'comment' : 'comments'}` : 'Comment'}</Text>
        )}
      </TouchableOpacity>
      {onShare ? (
        <TouchableOpacity style={feed.engageBtn} onPress={onShare} hitSlop={6} accessibilityLabel="Share">
          <Icon name="paperPlane" size={sz} color={NAVY} strokeWidth={2} />
          {!compact ? <Text style={feed.engageText}>Share</Text> : null}
        </TouchableOpacity>
      ) : null}
      <View style={{ flex: 1 }} />
      {right}
    </View>
  );
}

/** inline comments under a feed post — the customer's own latest comments (device-only, see
 *  store/discoverSlice.ts), a "View all" link and a write box. Only the customer's own activity is
 *  shown; nothing is invented for other people. */
export function CommentBox({ postId, onOpenAll }: { postId: string; onOpenAll: () => void }) {
  const dispatch = useAppDispatch();
  const liked = useAppSelector(s => s.discover.likes.includes(postId));
  const comments = useAppSelector(s => s.discover.comments[postId] || EMPTY_COMMENTS);
  const who = useAppSelector(s => (s.session.user?.full_name || '').trim().split(/\s+/)[0]) || 'You';
  const [text, setText] = useState('');
  const send = useCallback(() => {
    const t = text.trim();
    if (!t) return;
    dispatch(addComment({ postId, text: t, at: Date.now() }));
    setText('');
    Keyboard.dismiss();
  }, [dispatch, postId, text]);
  const latest = comments.slice(-2);
  const initial = initialOf(who);
  const n = comments.length;
  return (
    <View style={feed.cbox}>
      {liked || n ? (
        <Text style={feed.cboxSummary} numberOfLines={1}>
          {liked ? 'You liked this' : ''}
          {liked && n ? ' · ' : ''}
          {n ? `${n} ${n === 1 ? 'comment' : 'comments'}` : ''}
        </Text>
      ) : null}
      {latest.map(c => (
        <View key={c.id} style={feed.cboxRow}>
          <View style={feed.cboxAvatar}>
            <Text style={feed.cboxAvatarText}>{initial}</Text>
          </View>
          <Text style={feed.cboxText} numberOfLines={2}>
            <Text style={feed.cboxWho}>{who} </Text>
            {c.text}
          </Text>
        </View>
      ))}
      {n > 2 ? (
        <TouchableOpacity onPress={onOpenAll} hitSlop={6}>
          <Text style={feed.cboxAll}>View all {n} comments</Text>
        </TouchableOpacity>
      ) : null}
      <View style={feed.cboxForm}>
        <View style={feed.cboxAvatar}>
          <Text style={feed.cboxAvatarText}>{initial}</Text>
        </View>
        <TextInput
          style={feed.cboxInput}
          placeholder="Write a comment…"
          placeholderTextColor="#9BA1B4"
          value={text}
          onChangeText={setText}
          maxLength={500}
          returnKeyType="send"
          onSubmitEditing={send}
        />
        <TouchableOpacity style={[feed.cboxSend, !text.trim() && { opacity: 0.4 }]} disabled={!text.trim()} onPress={send} accessibilityLabel="Post comment">
          <Icon name="paperPlane" size={16} color="#FFFFFF" strokeWidth={2} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

/** one merchant in the stories-style row above the feed (or the leading "All" bubble) */
export const MerchantBubble = React.memo(function MerchantBubble({
  name,
  icon,
  sub,
  following,
  active,
  onPress,
}: {
  name: string;
  icon?: IconName;
  sub?: string;
  following?: boolean;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={feed.bubble} activeOpacity={0.85} onPress={onPress} accessibilityState={{ selected: !!active }}>
      <View style={[feed.bubbleRing, following && feed.bubbleRingFollow, active && feed.bubbleRingOn]}>
        <View style={[feed.bubbleFace, active && feed.bubbleFaceOn]}>
          {icon ? (
            <Icon name={icon} size={22} color={active ? '#FFFFFF' : BLUE} strokeWidth={2} />
          ) : (
            <Text style={[feed.bubbleInitial, active && feed.bubbleInitialOn]}>{initialOf(name)}</Text>
          )}
        </View>
      </View>
      <Text style={[feed.bubbleName, active && feed.bubbleNameOn]} numberOfLines={1}>{name}</Text>
      {sub ? <Text style={feed.bubbleSub} numberOfLines={1}>{sub}</Text> : null}
    </TouchableOpacity>
  );
});

/** grey card-shaped placeholder, pulsing, while the feed loads */
export function PostSkeleton({ width, photo, lines = 3 }: { width: number; photo: number; lines?: number }) {
  const pulse = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.5, duration: 650, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const widths = [0.48, 0.82, 0.36, 0.6];
  const inner = width - spacing.m * 2;
  return (
    <Animated.View style={[styles.card, shadow.card, { width, opacity: pulse }]}>
      <View style={{ width, height: photo, backgroundColor: '#E8ECF4' }} />
      <View style={styles.cardBody}>
        {Array.from({ length: lines }).map((_, i) => (
          <View key={i} style={[feed.skelLine, { width: Math.round(inner * widths[i % widths.length]) }]} />
        ))}
      </View>
    </Animated.View>
  );
}

/** the first post of the feed — a full-width post: merchant header, photo, title + price, caption,
 *  Like · Comment · Share */
export const SpotlightCard = React.memo(function SpotlightCard({ post, width, busy, onPress, onSave, onFollow, onComment, onShare }: PostCardProps) {
  const h = Math.round(width * 0.62);
  const price = priceLabel(post.product);
  const where = post.merchant.country ? countryByCode(post.merchant.country) : null;
  return (
    <TouchableOpacity style={[styles.card, shadow.card, { width }]} activeOpacity={0.93} onPress={onPress}>
      <View style={feed.postHead}>
        <View style={feed.postAvatar}>
          <Text style={feed.postAvatarText}>{initialOf(post.merchant.name)}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={feed.postMerchant} numberOfLines={1}>{post.merchant.name}</Text>
          <Text style={feed.postWhere} numberOfLines={1}>
            {where ? `${where.flag} ${where.name}` : 'AppO merchant'}
            {post.offer ? ' · Verified offer' : ''}
          </Text>
        </View>
        <FollowPill small following={post.following} busy={busy} onPress={onFollow} />
      </View>
      <View style={{ width, height: h }}>
        <PostPhoto uri={post.mediaUrl} name={post.product.name} style={{ width, height: h }} />
        <TouchableOpacity
          style={feed.saveBtn}
          disabled={busy}
          onPress={onSave}
          hitSlop={6}
          accessibilityLabel={post.saved ? 'Unsave post' : 'Save post'}>
          <Icon name={post.saved ? 'bookmarkFill' : 'bookmark'} size={17} color={post.saved ? BLUE : NAVY} strokeWidth={2} />
        </TouchableOpacity>
        {post.offer ? (
          <View style={[feed.offerChip, feed.offerChipOnPhoto, { maxWidth: width - 28 }]}>
            <Icon name="tagFill" size={11} color="#FFFFFF" />
            <Text style={feed.offerChipText} numberOfLines={1}>{offerSummary(post.offer)}</Text>
          </View>
        ) : null}
      </View>
      <View style={feed.postBody}>
        <View style={feed.postTitleRow}>
          <Text style={feed.postTitle} numberOfLines={2}>{post.product.name}</Text>
          {price ? <Text style={feed.postPrice}>{price}</Text> : null}
        </View>
        {post.caption ? <Text style={feed.postCaption} numberOfLines={3}>{post.caption}</Text> : null}
      </View>
      <View style={feed.postFoot}>
        <EngageRow postId={post.id} onComment={onComment} onShare={onShare} />
      </View>
      <CommentBox postId={post.id} onOpenAll={onComment} />
    </TouchableOpacity>
  );
});

/* ------------------------------------------------------------------ post card (feed grid) */

export const PostCard = React.memo(function PostCard({ post, width, busy, onPress, onSave, onFollow, onComment }: PostCardProps) {
  const price = priceLabel(post.product);
  return (
    <TouchableOpacity style={[styles.card, shadow.card, { width }]} activeOpacity={0.9} onPress={onPress}>
      <View>
        <PostPhoto uri={post.mediaUrl} name={post.product.name} style={{ width, height: Math.round(width * 0.8) }} />
        {post.offer ? (
          <View style={[feed.offerChip, feed.offerChipOverlay, { maxWidth: width - 56 }]}>
            <Icon name="tagFill" size={10} color="#FFFFFF" />
            <Text style={feed.offerChipText} numberOfLines={1}>{offerSummary(post.offer)}</Text>
          </View>
        ) : null}
        <TouchableOpacity
          style={feed.saveBtn}
          disabled={busy}
          onPress={onSave}
          hitSlop={6}
          accessibilityLabel={post.saved ? 'Unsave post' : 'Save post'}>
          <Icon name={post.saved ? 'bookmarkFill' : 'bookmark'} size={16} color={post.saved ? BLUE : NAVY} strokeWidth={2} />
        </TouchableOpacity>
      </View>
      <View style={styles.cardBody}>
        <View style={styles.merchantRow}>
          <View style={styles.merchantIcon}>
            <Text style={styles.merchantIconText}>{initialOf(post.merchant.name)}</Text>
          </View>
          <Text style={styles.merchantName} numberOfLines={1}>{post.merchant.name}</Text>
        </View>
        <Text style={styles.cardName} numberOfLines={1}>{post.product.name}</Text>
        {price ? <Text style={feed.price}>{price}</Text> : null}
        <Text style={styles.cardMeta} numberOfLines={2}>{post.caption}</Text>
        <View style={feed.cardFoot}>
          <EngageRow postId={post.id} compact onComment={onComment} right={<FollowPill small following={post.following} busy={busy} onPress={onFollow} />} />
        </View>
      </View>
    </TouchableOpacity>
  );
});

/** wide row used by "Following" and "Saved" */
export const PostRow = React.memo(function PostRow({ post, onPress, right }: { post: SocialPost; onPress: () => void; right?: React.ReactNode }) {
  return (
    <TouchableOpacity style={[styles.row, shadow.card]} activeOpacity={0.9} onPress={onPress}>
      <PostPhoto uri={post.mediaUrl} name={post.product.name} style={styles.rowImg} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.cardName} numberOfLines={1}>{post.merchant.name}</Text>
        <Text style={styles.cardMeta} numberOfLines={1}>{post.product.name}</Text>
        {post.offer ? (
          <View style={[styles.badge, { backgroundColor: BADGE_TONES.blue.bg }]}>
            <Text style={[styles.badgeText, { color: BADGE_TONES.blue.fg }]} numberOfLines={1}>{offerSummary(post.offer)}</Text>
          </View>
        ) : null}
      </View>
      {right ?? <Icon name="chevron" size={18} color={colors.textTertiary} />}
    </TouchableOpacity>
  );
});

/* styles of the feed building blocks (segmented · follow pill · merchant bubbles · spotlight) */
const feed = StyleSheet.create({
  seg: { flexDirection: 'row', marginHorizontal: spacing.base, marginTop: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#DCE2EE' },
  segItem: { flex: 1, alignItems: 'center', paddingTop: 10 },
  segText: { fontSize: 14, fontWeight: '700', color: '#6B7390', paddingBottom: 9 },
  segTextOn: { color: BLUE, fontWeight: '800' },
  segLine: { height: 2.5, width: '100%', borderRadius: 2, backgroundColor: 'transparent' },
  segLineOn: { backgroundColor: BLUE },

  follow: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 34, paddingHorizontal: 14, borderRadius: radii.full, backgroundColor: BLUE },
  followOn: { backgroundColor: '#E3EDFF' },
  followSm: { height: 28, paddingHorizontal: 10 },
  followText: { fontSize: 12.5, fontWeight: '800', color: '#FFFFFF' },
  followTextOn: { color: BLUE },
  followTextSm: { fontSize: 11 },

  bubble: { width: 74, alignItems: 'center', gap: 5 },
  bubbleRing: { width: 62, height: 62, borderRadius: 31, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  bubbleRingFollow: { borderColor: '#9DBDFF' },
  bubbleRingOn: { borderColor: BLUE },
  bubbleFace: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#E3EDFF', alignItems: 'center', justifyContent: 'center' },
  bubbleFaceOn: { backgroundColor: BLUE },
  bubbleInitial: { fontSize: 19, fontWeight: '800', color: BLUE },
  bubbleInitialOn: { color: '#FFFFFF' },
  bubbleName: { fontSize: 11.5, fontWeight: '700', color: NAVY, maxWidth: 74, textAlign: 'center' },
  bubbleNameOn: { color: BLUE },
  bubbleSub: { fontSize: 10, color: '#8C93A8', marginTop: -3 },

  skelLine: { height: 10, borderRadius: 5, backgroundColor: '#E8ECF4', marginTop: 6 },

  saveBtn: { position: 'absolute', top: 10, right: 10, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.94)', alignItems: 'center', justifyContent: 'center' },
  offerChip: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: BLUE, borderRadius: radii.chip, paddingHorizontal: 9, height: 24 },
  offerChipOverlay: { position: 'absolute', top: 10, left: 10 },
  offerChipShrink: { flexShrink: 1, minWidth: 0 },
  offerChipText: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '800', flexShrink: 1 },
  price: { fontSize: 13, fontWeight: '800', color: BLUE },
  cardFoot: { marginTop: 8 },
  engage: { flexDirection: 'row', alignItems: 'center', gap: spacing.ml },
  engageBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 28 },
  engageText: { fontSize: 12.5, fontWeight: '700', color: NAVY },

  postHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.ms, paddingHorizontal: spacing.ml, paddingVertical: spacing.m },
  postAvatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center' },
  postAvatarText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  postMerchant: { fontSize: 14.5, fontWeight: '800', color: NAVY },
  postWhere: { fontSize: 11.5, color: '#8C93A8', marginTop: 1 },
  offerChipOnPhoto: { position: 'absolute', left: 12, bottom: 12, height: 26, paddingHorizontal: 10 },
  postBody: { paddingHorizontal: spacing.ml, paddingTop: spacing.m, paddingBottom: spacing.s, gap: 4 },
  postTitleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.m },
  postTitle: { flex: 1, fontSize: 17, fontWeight: '800', color: NAVY, letterSpacing: -0.3, lineHeight: 22 },
  postPrice: { fontSize: 16, fontWeight: '800', color: BLUE, lineHeight: 22 },
  postCaption: { fontSize: 13, lineHeight: 19, color: '#4B5563' },
  postFoot: { paddingHorizontal: spacing.ml, paddingVertical: spacing.ms, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#EEF1F8', marginTop: 4 },
  cbox: { paddingHorizontal: spacing.ml, paddingBottom: spacing.m, gap: spacing.s },
  cboxSummary: { fontSize: 12, color: '#8C93A8', fontWeight: '600' },
  cboxRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.s },
  cboxAvatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#E3EDFF', alignItems: 'center', justifyContent: 'center' },
  cboxAvatarText: { fontSize: 12, fontWeight: '800', color: BLUE },
  cboxText: { flex: 1, fontSize: 12.5, lineHeight: 17, color: '#374151', paddingTop: 4 },
  cboxWho: { fontWeight: '800', color: NAVY },
  cboxAll: { fontSize: 12.5, fontWeight: '700', color: '#6B7390' },
  cboxForm: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  cboxInput: { flex: 1, height: 40, borderRadius: radii.full, backgroundColor: '#F3F5FA', paddingHorizontal: spacing.ml, fontSize: 13, color: NAVY, paddingVertical: 0 },
  cboxSend: { width: 36, height: 36, borderRadius: 18, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center' },

});
