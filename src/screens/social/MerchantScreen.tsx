// screens/social/MerchantScreen.tsx — one post inside AppO Social: photo, the merchant and
// product, an eligible Marketing offer (activate — intent only, never redemption itself) and the
// Global QR checkout, which only PREPARES a server-authoritative pending context (brief section 5:
// never label this a paid success).

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Linking, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import QRCode from 'react-native-qrcode-svg';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import { shadow } from '../../components/ui';
import { radii, spacing } from '../../theme';
import { branchCode, branchName, social, SocialActivation, SocialCapabilities, SocialCheckout, SocialError, SocialPost, SocialStorefront, newIdempotencyKey, offerSummary, prepareCheckout, storeDescription, storeTitle, storeWhatsapp } from '../../services/social';
import type { AppStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store';
import { addComment, bumpSync, hydrateDiscover, loadDiscoverFromDevice, removeComment, toggleLikePost } from '../../store/discoverSlice';
import type { PostComment } from '../../store/discoverSlice';
import { BLUE, Empty, NAVY, PostPhoto, SOCIAL_BG } from './ui';
import { showAlert } from '../../components/AppModal';

type Props = NativeStackScreenProps<AppStackParamList, 'Merchant'>;

const EMPTY_COMMENTS: PostComment[] = [];

/** "Sep 23, 05:20" for a comment's timestamp */
function when(t: number): string {
  const d = new Date(t);
  return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
}

export default function MerchantScreen({ navigation, route }: Props) {
  const { id, comments: wantComments } = route.params;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const dispatch = useAppDispatch();
  const liked = useAppSelector(s => s.discover.likes.includes(id));
  const myComments = useAppSelector(s => s.discover.comments[id] || EMPTY_COMMENTS);
  const discoverLoaded = useAppSelector(s => s.discover.loaded);
  const who = useAppSelector(s => (s.session.user?.full_name || '').trim().split(/\s+/)[0]) || 'You';
  const [comment, setComment] = useState('');
  const commentInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const commentsY = useRef(0);

  const [post, setPost] = useState<SocialPost | null>(null);
  const [capabilities, setCapabilities] = useState<SocialCapabilities | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [activating, setActivating] = useState(false);
  const [activated, setActivated] = useState(false);
  const [activation, setActivation] = useState<SocialActivation | null>(null);
  const [activateNote, setActivateNote] = useState('');
  const [storefront, setStorefront] = useState<SocialStorefront | null>(null);

  const [checkout, setCheckout] = useState<SocialCheckout | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const idempotencyKey = useRef(newIdempotencyKey());

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reportSent, setReportSent] = useState(false);

  useEffect(() => {
    social.capabilities().then(setCapabilities).catch(() => {});
  }, []);

  // likes/comments live in the discover slice, which SocialScreen hydrates — a deep link can land
  // here first, so hydrate from the device copy if that has not happened yet
  useEffect(() => {
    if (!discoverLoaded) loadDiscoverFromDevice().then(d => dispatch(hydrateDiscover(d)));
  }, [discoverLoaded, dispatch]);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    setActivated(false);
    setActivation(null);
    setCheckout(null);
    idempotencyKey.current = newIdempotencyKey();
    social
      .post(id)
      .then(setPost)
      .catch(e => setError(e?.message || 'Could not load this post'))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Published Branding CMS storefront — hidden until the route is deployed / returns content
  const merchantId = post?.merchant.id;
  useEffect(() => {
    if (!merchantId) return;
    let alive = true;
    social
      .storefront(merchantId)
      .then(s => alive && setStorefront(s))
      .catch(() => alive && setStorefront(null));
    return () => {
      alive = false;
    };
  }, [merchantId]);

  const share = useCallback(() => {
    if (post) Share.share({ message: `${post.product.name} at ${post.merchant.name} on AppO Social` }).catch(() => {});
  }, [post]);

  const toggleSave = useCallback(async () => {
    if (!post) return;
    setBusy(true);
    try {
      const next = !post.saved;
      await social.setSaved(post.id, next);
      setPost({ ...post, saved: next });
      dispatch(bumpSync());
    } catch (e: any) {
      showAlert('Could not update', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  }, [post]);

  const toggleFollow = useCallback(async () => {
    if (!post) return;
    setBusy(true);
    try {
      const next = !post.following;
      await social.setFollowing(post.merchant.id, next);
      setPost({ ...post, following: next });
      dispatch(bumpSync());
    } catch (e: any) {
      showAlert('Could not update', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  }, [post]);

  const activateOffer = useCallback(async () => {
    if (!post?.offer) return;
    setActivating(true);
    setActivateNote('');
    try {
      const a = await social.activateOffer(post.id, post.offer.id);
      setActivated(true);
      setActivation(a);
      // 201 = first activation, 200 replayed = already activated; both are success states
      setActivateNote(
        `${a.replayed ? 'This offer was already activated.' : 'Offer activated.'} Redemption happens only after an eligible successful payment.`,
      );
    } catch (e: any) {
      setActivateNote(e?.message || 'Could not activate this offer');
      // paused / expired / unmapped → refresh the post so the card reflects the current eligibility
      if (e instanceof SocialError && e.code === 'OFFER_NOT_ELIGIBLE') load();
    } finally {
      setActivating(false);
    }
  }, [post, load]);

  const canActivate = !capabilities || capabilities.actorRole == null || capabilities.actorRole === 'customer';
  const openWhatsApp = useCallback((num: string) => {
    const digits = num.replace(/\D/g, '');
    if (digits) Linking.openURL(`https://wa.me/${digits}`).catch(() => {});
  }, []);

  const prepare = useCallback(async () => {
    if (!post) return;
    setPreparing(true);
    setCheckoutError('');
    try {
      const c = await prepareCheckout(post.id, 1, idempotencyKey.current);
      setCheckout(c);
    } catch (e: any) {
      setCheckoutError(e?.message || 'Could not prepare the QR');
    } finally {
      setPreparing(false);
    }
  }, [post]);

  const sendReport = useCallback(async () => {
    if (!post || !reportReason.trim()) return;
    setReporting(true);
    try {
      await social.report(post.id, reportReason.trim());
      setReportSent(true);
      setReportOpen(false);
      setReportReason('');
    } catch (e: any) {
      showAlert('Could not send the report', e?.message || 'Please try again.');
    } finally {
      setReporting(false);
    }
  }, [post, reportReason]);

  const focusComments = useCallback(() => {
    scrollRef.current?.scrollTo({ y: Math.max(0, commentsY.current - 12), animated: true });
    setTimeout(() => commentInput.current?.focus(), 250);
  }, []);

  const sendComment = useCallback(() => {
    const text = comment.trim();
    if (!post || !text) return;
    dispatch(addComment({ postId: post.id, text, at: Date.now() }));
    setComment('');
    Keyboard.dismiss();
  }, [comment, post, dispatch]);

  // opened from a card's Comment button — jump to the comments once the post has rendered (once)
  const jumped = useRef(false);
  useEffect(() => {
    if (!wantComments || loading || !post || jumped.current) return;
    jumped.current = true;
    const t = setTimeout(focusComments, 400);
    return () => clearTimeout(t);
  }, [wantComments, loading, post, focusComments]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.loading}>
          <ActivityIndicator color={BLUE} />
        </View>
      </SafeAreaView>
    );
  }

  if (error || !post) {
    return (
      <SafeAreaView style={styles.safe}>
        <Empty title="Post not found" sub={error || 'It may no longer be available.'} cta="Go back" onCta={() => navigation.goBack()} />
      </SafeAreaView>
    );
  }

  const heroH = Math.min(230, Math.round(width * 0.58));

  return (
    <View style={styles.safe}>
      <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
        <View style={{ height: heroH + insets.top, backgroundColor: '#E8ECF4', overflow: 'hidden' }}>
          <PostPhoto uri={post.mediaUrl} name={post.product.name} style={{ position: 'absolute', top: 0, left: 0, width, height: heroH + insets.top }} />
          <View style={styles.scrim} />
          <View style={[styles.heroBar, { paddingTop: insets.top + spacing.s }]}>
            <BackButton onPhoto />
            <View style={{ flexDirection: 'row', gap: spacing.s }}>
              <TouchableOpacity style={styles.round} disabled={busy} onPress={toggleSave} hitSlop={8} accessibilityLabel="Save">
                <Icon name={post.saved ? 'bookmarkFill' : 'bookmark'} size={19} color={post.saved ? BLUE : NAVY} strokeWidth={2} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.round} onPress={share} hitSlop={8} accessibilityLabel="Share">
                <Icon name="paperPlane" size={19} color={NAVY} strokeWidth={2} />
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View style={[styles.card, shadow.card]}>
          <Text style={styles.eyebrow} numberOfLines={1}>{post.merchant.name}</Text>
          <Text style={styles.name} numberOfLines={2}>{post.product.name}</Text>
          {post.product.description ? <Text style={styles.desc}>{post.product.description}</Text> : null}
          <Text style={styles.price}>
            {money(post.product.price, post.product.currency)} <Text style={styles.priceCur}>{post.product.currency}</Text>
          </Text>
          <Text style={styles.caption}>{post.caption}</Text>

          {/* Like / Comment / Share — likes and comments are device-only until the API has them */}
          <View style={styles.engage}>
            <TouchableOpacity style={styles.engageBtn} onPress={() => dispatch(toggleLikePost(post.id))} hitSlop={6} accessibilityLabel={liked ? 'Unlike' : 'Like'}>
              <Icon name={liked ? 'heartFill' : 'heart'} size={20} color={liked ? '#E5362F' : NAVY} strokeWidth={2} />
              <Text style={[styles.engageText, liked && { color: '#E5362F' }]}>{liked ? 'Liked' : 'Like'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.engageBtn} onPress={focusComments} hitSlop={6} accessibilityLabel="Comments">
              <Icon name="comment" size={20} color={NAVY} strokeWidth={2} />
              <Text style={styles.engageText}>{myComments.length ? `${myComments.length} ${myComments.length === 1 ? 'comment' : 'comments'}` : 'Comment'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.engageBtn} onPress={share} hitSlop={6} accessibilityLabel="Share">
              <Icon name="paperPlane" size={20} color={NAVY} strokeWidth={2} />
              <Text style={styles.engageText}>Share</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.actions}>
            <TouchableOpacity style={[styles.follow, post.following && styles.followOn]} disabled={busy} onPress={toggleFollow}>
              {post.following ? <Icon name="check" size={15} color={BLUE} strokeWidth={3} /> : null}
              <Text style={[styles.followText, post.following && { color: BLUE }]}>{post.following ? 'Following' : 'Follow'}</Text>
            </TouchableOpacity>
          </View>

          {post.offer ? (
            <View style={styles.offer}>
              <Text style={styles.offerLabel}>Verified Marketing offer</Text>
              <Text style={styles.offerName}>{offerSummary(post.offer)}</Text>
              <Text style={styles.offerMeta}>
                {post.offer.name} · {post.offer.country} · {post.offer.currency}
              </Text>
              {canActivate ? (
                <TouchableOpacity style={styles.offerBtn} disabled={activating || activated} onPress={activateOffer}>
                  {activating ? (
                    <ActivityIndicator color={BLUE} size="small" />
                  ) : (
                    <>
                      {activated ? <Icon name="check" size={14} color={BLUE} strokeWidth={3} /> : null}
                      <Text style={styles.offerBtnText}>{activated ? 'Activated' : 'Activate offer'}</Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : null}
              {activateNote ? <Text style={styles.note}>{activateNote}</Text> : null}
              {activation ? (
                <Text style={styles.note}>Redemption status: {activation.redeemed ? 'Redeemed' : 'Not redeemed'}</Text>
              ) : null}
            </View>
          ) : null}

          {post.offer && activated && capabilities?.globalQrCheckoutEnabled && !checkout ? (
            <TouchableOpacity style={styles.qrPrepare} disabled={preparing} onPress={prepare}>
              {preparing ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Icon name="qrFill" size={17} color="#FFFFFF" />}
              <Text style={styles.qrPrepareText}>{preparing ? 'Preparing…' : 'Prepare Global QR'}</Text>
            </TouchableOpacity>
          ) : null}
          {checkoutError ? <Text style={[styles.note, styles.noteErr]}>{checkoutError}</Text> : null}

          {checkout ? (
            <View style={[styles.qrCard, shadow.card]}>
              <View style={styles.qrFrame}>
                <QRCode value={checkout.qrString} size={180} ecl="M" />
              </View>
              <Text style={styles.qrAmount}>
                {money(checkout.totalAmount, checkout.currency)} {checkout.currency}
              </Text>
              <View style={styles.pendingPill}>
                <Text style={styles.pendingPillText}>Payment pending</Text>
              </View>
              <Text style={styles.qrMeta}>Offer VAS verified · expires {new Date(checkout.expiresAt).toLocaleTimeString()}</Text>
              {capabilities?.paymentConfirmationEnabled === false ? (
                <View style={styles.pendingNote}>
                  <Text style={styles.pendingNoteTitle}>Checkout is not connected yet.</Text>
                  <Text style={styles.pendingNoteText}>
                    Global QR preparation is available, but signed payment confirmation and offer redemption are not
                    connected. No payment success is claimed here.
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {storefront ? <Storefront data={storefront} merchant={post.merchant.name} width={width - spacing.base * 4} onWhatsApp={openWhatsApp} /> : null}

          {/* Comments — the customer's own, kept on this phone (no comments API on UAT yet) */}
          <View style={styles.comments} onLayout={e => { commentsY.current = heroH + insets.top - 20 + e.nativeEvent.layout.y; }}>
            <Text style={styles.commentsTitle}>Comments{myComments.length ? ` (${myComments.length})` : ''}</Text>
            {myComments.length === 0 ? <Text style={styles.note}>Be the first to comment on this post.</Text> : null}
            {myComments.map(c => (
              <View key={c.id} style={styles.commentRow}>
                <View style={styles.commentAvatar}>
                  <Text style={styles.commentAvatarText}>{who.slice(0, 1).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.commentHead}>
                    <Text style={styles.commentWho} numberOfLines={1}>{who}</Text>
                    <Text style={styles.commentWhen}>{when(c.at)}</Text>
                  </View>
                  <Text style={styles.commentText}>{c.text}</Text>
                </View>
                <TouchableOpacity onPress={() => dispatch(removeComment({ postId: post.id, id: c.id }))} hitSlop={8} accessibilityLabel="Delete comment">
                  <Icon name="close" size={14} color="#9BA1B4" strokeWidth={2.4} />
                </TouchableOpacity>
              </View>
            ))}
            <View style={styles.commentForm}>
              <TextInput
                ref={commentInput}
                style={styles.commentInput}
                placeholder="Write a comment…"
                placeholderTextColor="#9BA1B4"
                value={comment}
                onChangeText={setComment}
                multiline
                maxLength={500}
              />
              <TouchableOpacity style={[styles.commentSend, !comment.trim() && { opacity: 0.45 }]} disabled={!comment.trim()} onPress={sendComment} accessibilityLabel="Post comment">
                <Icon name="paperPlane" size={18} color="#FFFFFF" strokeWidth={2} />
              </TouchableOpacity>
            </View>
            <Text style={styles.note}>Likes and comments stay on this phone for now — AppO Social will share them with the merchant once comments go live.</Text>
          </View>

          {reportSent ? (
            <Text style={styles.note}>Your report was sent for review.</Text>
          ) : reportOpen ? (
            <View style={styles.reportForm}>
              <TextInput
                style={styles.reportInput}
                placeholder="Why are you reporting this post?"
                placeholderTextColor="#9BA1B4"
                value={reportReason}
                onChangeText={setReportReason}
                autoFocus
              />
              <TouchableOpacity style={styles.reportBtn} disabled={reporting || !reportReason.trim()} onPress={sendReport}>
                <Text style={styles.reportBtnText}>{reporting ? 'Sending…' : 'Send report'}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity onPress={() => setReportOpen(true)} hitSlop={6}>
              <Text style={styles.reportLink}>Report</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

/** "Calle 50, Panama City" + city "Panama City" → one line, not the city twice. */
function branchWhere(br: { address?: string; city?: string }): string {
  const address = (br.address || '').trim();
  const city = (br.city || '').trim();
  if (!city) return address;
  if (!address) return city;
  return address.toLowerCase().includes(city.toLowerCase()) ? address : `${address}, ${city}`;
}

/** Published storefront: profile, banners (fixed templates, image + text only) and branches. */
function Storefront({ data, merchant, width, onWhatsApp }: { data: SocialStorefront; merchant: string; width: number; onWhatsApp: (n: string) => void }) {
  const p = data.profile || {};
  const banners = (data.banners || []).filter(b => b.imageUrl || b.image_url || b.title);
  const branches = data.branches || [];
  const contact = storeWhatsapp(p);
  const description = storeDescription(p);
  // openingHours comes back as an object ({} when unset) — only render it when there is something
  const hours = typeof p.openingHours === 'string' ? p.openingHours : '';
  if (!description && !hours && !contact && !banners.length && !branches.length) return null;
  const bannerW = Math.max(200, Math.round(width * 0.82));
  const bannerH = Math.round(bannerW * 0.45);
  return (
    <View style={styles.storefront}>
      <Text style={styles.storefrontTitle}>{storeTitle(p) || merchant}</Text>
      {description ? <Text style={styles.desc}>{description}</Text> : null}
      {hours ? <Text style={styles.storefrontMeta}>Hours: {hours}</Text> : null}
      {contact ? (
        <TouchableOpacity onPress={() => onWhatsApp(contact)} hitSlop={6}>
          <Text style={[styles.storefrontMeta, { color: BLUE, fontWeight: '700' }]}>WhatsApp {contact}</Text>
        </TouchableOpacity>
      ) : null}
      {banners.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: spacing.m }} contentContainerStyle={{ gap: spacing.s }}>
          {banners.map((b, i) => (
            <View key={b.id || i} style={{ width: bannerW }}>
              <PostPhoto uri={b.imageUrl || b.image_url || ''} name={b.title || merchant} style={{ width: bannerW, height: bannerH, borderRadius: radii.lg }} />
              {b.title ? <Text style={styles.bannerTitle} numberOfLines={1}>{b.title}</Text> : null}
              {b.subtitle ? <Text style={styles.storefrontMeta} numberOfLines={1}>{b.subtitle}</Text> : null}
            </View>
          ))}
        </ScrollView>
      ) : null}
      {branches.length ? (
        <View style={{ marginTop: spacing.m }}>
          <Text style={styles.offerLabel}>Branches</Text>
          {branches.map((br, i) => (
            <View key={br.id || branchCode(br) || i} style={styles.branchRow}>
              <Text style={styles.branchName} numberOfLines={1}>
                {branchName(br) || branchCode(br) || 'Branch'}
                {br.isDefault ? ' · Main' : ''}
              </Text>
              <Text style={styles.storefrontMeta} numberOfLines={2}>
                {branchWhere(br) || br.contactWhatsapp || br.contact || ''}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function money(amount?: string | number, currency?: string): string {
  const n = Number(amount ?? 0);
  const sym = currency === 'USD' || !currency ? '$' : '';
  return `${sym}${Number.isFinite(n) ? n.toFixed(2) : '0.00'}`;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: SOCIAL_BG },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrim: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(10,30,90,0.18)' },
  heroBar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.base },
  round: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: '#FFFFFF', borderRadius: radii.xxl, marginHorizontal: spacing.base, marginTop: -20, padding: spacing.base },
  eyebrow: { fontSize: 11.5, fontWeight: '800', color: BLUE, textTransform: 'uppercase', letterSpacing: 0.4 },
  name: { fontSize: 20, fontWeight: '800', color: NAVY, marginTop: 4 },
  desc: { fontSize: 13, color: '#4B5563', marginTop: 4, lineHeight: 18 },
  price: { fontSize: 22, fontWeight: '800', color: NAVY, marginTop: spacing.s },
  priceCur: { fontSize: 12, fontWeight: '600', color: '#8C93A8' },
  caption: { fontSize: 13, color: '#4B5563', lineHeight: 19, marginTop: spacing.m },
  actions: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.base },
  follow: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 46, borderRadius: radii.lg, backgroundColor: BLUE },
  followOn: { backgroundColor: '#E8F0FF' },
  followText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' },
  offer: { marginTop: spacing.base, padding: spacing.m, borderRadius: radii.xl, backgroundColor: '#F3F6FF', borderWidth: 1, borderColor: '#D6E2FF', borderStyle: 'dashed' },
  offerLabel: { fontSize: 10.5, fontWeight: '800', color: BLUE, textTransform: 'uppercase', letterSpacing: 0.4 },
  offerName: { fontSize: 15, fontWeight: '800', color: NAVY, marginTop: 4 },
  offerMeta: { fontSize: 11.5, color: '#8C93A8', marginTop: 2 },
  offerBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', marginTop: spacing.s, height: 36, borderRadius: 10, paddingHorizontal: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D6E2FF' },
  offerBtnText: { fontSize: 13, fontWeight: '800', color: BLUE },
  note: { fontSize: 11.5, color: '#8C93A8', marginTop: spacing.s },
  noteErr: { color: '#E5362F' },
  qrPrepare: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: radii.lg, backgroundColor: NAVY, marginTop: spacing.base },
  qrPrepareText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' },
  qrCard: { alignItems: 'center', marginTop: spacing.base, padding: spacing.base, borderRadius: radii.xxl, backgroundColor: '#FFFFFF' },
  qrFrame: { padding: spacing.m, backgroundColor: '#FFFFFF', borderRadius: radii.lg, borderWidth: 1, borderColor: '#E4E9F4' },
  qrAmount: { fontSize: 17, fontWeight: '800', color: NAVY, marginTop: spacing.m },
  pendingPill: { marginTop: 6, height: 26, paddingHorizontal: 12, borderRadius: 13, backgroundColor: '#FFF0DC', alignItems: 'center', justifyContent: 'center' },
  pendingPillText: { fontSize: 11.5, fontWeight: '800', color: '#D97706' },
  qrMeta: { fontSize: 11, color: '#8C93A8', marginTop: spacing.s },
  pendingNote: { marginTop: spacing.m, padding: spacing.m, borderRadius: radii.lg, backgroundColor: '#FFF7E6', alignSelf: 'stretch' },
  pendingNoteTitle: { fontSize: 12.5, fontWeight: '800', color: '#92400E' },
  pendingNoteText: { fontSize: 11.5, color: '#92400E', marginTop: 4, lineHeight: 16 },
  reportForm: { marginTop: spacing.base, gap: spacing.s },
  reportInput: { height: 44, borderRadius: radii.lg, borderWidth: 1, borderColor: '#E4E9F4', paddingHorizontal: spacing.m, fontSize: 13, color: NAVY },
  reportBtn: { alignSelf: 'flex-start', height: 38, borderRadius: 10, paddingHorizontal: 16, backgroundColor: '#F3F6FF', borderWidth: 1, borderColor: '#D6E2FF', alignItems: 'center', justifyContent: 'center' },
  reportBtnText: { fontSize: 13, fontWeight: '800', color: BLUE },
  reportLink: { fontSize: 12.5, fontWeight: '700', color: '#8C93A8', marginTop: spacing.base },
  storefront: { marginTop: spacing.base, paddingTop: spacing.base, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E4E9F4' },
  storefrontTitle: { fontSize: 15, fontWeight: '800', color: NAVY },
  storefrontMeta: { fontSize: 12, color: '#8C93A8', marginTop: 4 },
  bannerTitle: { fontSize: 13, fontWeight: '700', color: NAVY, marginTop: 6 },
  branchRow: { paddingVertical: spacing.s, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEF1F8' },
  branchName: { fontSize: 13.5, fontWeight: '700', color: NAVY },
  engage: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl, marginTop: spacing.m, paddingTop: spacing.m, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#EEF1F8' },
  engageBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  engageText: { fontSize: 13, fontWeight: '700', color: NAVY },
  comments: { marginTop: spacing.base, paddingTop: spacing.base, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E4E9F4' },
  commentsTitle: { fontSize: 15, fontWeight: '800', color: NAVY, marginBottom: spacing.s },
  commentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.s, paddingVertical: spacing.s },
  commentAvatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#E3EDFF', alignItems: 'center', justifyContent: 'center' },
  commentAvatarText: { fontSize: 13, fontWeight: '800', color: BLUE },
  commentHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  commentWho: { fontSize: 12.5, fontWeight: '800', color: NAVY, flexShrink: 1 },
  commentWhen: { fontSize: 10.5, color: '#9BA1B4' },
  commentText: { fontSize: 13, color: '#374151', lineHeight: 18, marginTop: 2 },
  commentForm: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.s, marginTop: spacing.s },
  commentInput: { flex: 1, minHeight: 44, maxHeight: 110, borderRadius: radii.lg, borderWidth: 1, borderColor: '#E4E9F4', paddingHorizontal: spacing.m, paddingVertical: 10, fontSize: 13, color: NAVY, backgroundColor: '#FAFBFF' },
  commentSend: { width: 44, height: 44, borderRadius: 22, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center' },
});
