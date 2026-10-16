// screens/app/GamificationScreens.tsx — AppO Rewards: badges, XP, streaks, rewards, VIP, leaderboard.
// Product spec (client, 2026-09-23) + Complete API doc v3.0 §3/§9/§10, over services/gamification.ts.
//
//   • 5 tiers per badge — Bronze · Silver · Gold · Platinum · Sapphire (AppO blue, the top one).
//   • Categories — Travel (1/5/10/15/25 trips), Marketplace (3/10/25/50/100 items),
//     Payments (10/50/100/250/500), Streaks (10/30/60/180/300 consecutive days). Travel/Marketplace/
//     Payments count over a rolling 18 months.
//   • XP → every 1,000 XP unlocks a reward to choose from; VIP needs Gold+ in 2 of 3 categories
//     and 10,000+ XP.
//
// Honesty rules: the ladders and rules come from the server (`/badges`) or the doc's constants, but a
// customer's own XP, counts, tiers and rewards are only ever shown when `/profile` returned them.
// If the profile could not load, the screen says so instead of drawing progress. Redeem is a real
// write and only happens after the customer confirms it.

import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import BackButton from '../../components/BackButton';
import Icon, { IconName } from '../../components/Icon';
import { shadow } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import { showAlert } from '../../components/AppModal';
import { useAppSelector } from '../../store';
import {
  BadgeCategory,
  GamiProfile,
  gamification,
  isVip,
  LeaderRow,
  RedeemType,
  REDEEM_RATES,
  freezesOf,
  rewardsOf,
  streakOf,
  THRESHOLDS,
  TIERS,
  xpOf,
  XP_RULES,
} from '../../services/gamification';

const BG = '#F6F7FB';
const NAVY = '#0A1E5A';
const BLUE = '#1E6BFF';
const SAPPHIRE = '#1A73E8';
const REWARD_STEP = 1000; // every 1,000 XP unlocks a reward (spec)
const VIP_XP = 10000; // doc §10

const CATS: { key: BadgeCategory; icon: IconName; hint: string }[] = [
  { key: 'travel', icon: 'planeFill', hint: 'Flights booked with AppO' },
  { key: 'marketplace', icon: 'bagFill', hint: 'Items bought on AppO Marketplace' },
  { key: 'payments', icon: 'cardFill', hint: 'Payments & QR with AppO' },
  { key: 'streaks', icon: 'flameFill', hint: 'Days in a row with one action' },
];

/* ------------------------------------------------------------------ data */

type Ladder = Record<BadgeCategory, number[]>;

function useRewardsData() {
  const userId = useAppSelector(s => s.session.user?.id ?? '');
  const [ladder, setLadder] = useState<Ladder>({
    travel: THRESHOLDS.travel.steps,
    marketplace: THRESHOLDS.marketplace.steps,
    payments: THRESHOLDS.payments.steps,
    streaks: THRESHOLDS.streaks.steps,
  });
  const [profile, setProfile] = useState<GamiProfile | null>(null);
  const [profileErr, setProfileErr] = useState('');
  const [leaders, setLeaders] = useState<LeaderRow[]>([]);
  const [busy, setBusy] = useState(true);

  const load = useCallback(async () => {
    setBusy(true);
    const [cfg, prof, board] = await Promise.allSettled([
      gamification.badges(),
      userId ? gamification.profile(userId) : Promise.reject(new Error('Sign in to see your progress.')),
      gamification.leaderboard(10),
    ]);
    if (cfg.status === 'fulfilled') {
      const t = cfg.value.thresholds || {};
      setLadder(l => ({
        travel: t.travel?.length === 5 ? t.travel : l.travel,
        marketplace: t.marketplace?.length === 5 ? t.marketplace : l.marketplace,
        payments: t.payments?.length === 5 ? t.payments : l.payments,
        streaks: t.streaks?.length === 5 ? t.streaks : l.streaks,
      }));
    }
    if (prof.status === 'fulfilled' && prof.value && typeof prof.value === 'object') {
      setProfile(prof.value);
      setProfileErr('');
    } else {
      setProfile(null);
      const e: any = prof.status === 'rejected' ? prof.reason : null;
      setProfileErr(e?.status === 401 ? 'Sign in to see your progress.' : e?.message || 'Your progress could not be loaded right now.');
    }
    if (board.status === 'fulfilled') setLeaders(board.value);
    setBusy(false);
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return { ladder, profile, profileErr, leaders, busy, reload: load };
}

/** Count for a category, only when the server actually sent one. */
function countOf(p: GamiProfile | null, cat: BadgeCategory): number | null {
  if (!p) return null;
  const c = (p.counts as any)?.[cat];
  if (typeof c === 'number') return c;
  if (cat === 'streaks') return streakOf(p);
  return null;
}

/** Tier index 0–4, -1 for "none yet", null when unknown. The server's badge wins over counts. */
function levelOf(p: GamiProfile | null, cat: BadgeCategory, steps: number[]): number | null {
  if (!p) return null;
  const b = p.badges?.find(x => String(x.category || '').toLowerCase() === cat);
  if (b?.tier) {
    const i = TIERS.findIndex(t => t.key === String(b.tier).toLowerCase());
    if (i >= 0 || String(b.tier).toLowerCase() === 'none') return i;
  }
  const n = countOf(p, cat);
  // The server's badge list is authoritative: a category it does not list is not earned yet.
  if (n == null) return Array.isArray(p.badges) ? -1 : null;
  let idx = -1;
  steps.forEach((s, i) => {
    if (n >= s) idx = i;
  });
  return idx;
}

const fmt = (n: number) => n.toLocaleString('en-US');

/* ------------------------------------------------------------------ pieces */

function Header({ title }: { title: string }) {
  return (
    <View style={s.bar}>
      <BackButton />
      <Text style={s.barTitle}>{title}</Text>
      <View style={{ width: 44 }} />
    </View>
  );
}

/** A tier medal: coloured disc with a lighter rim. Sapphire is AppO blue; `none` is a grey outline. */
function Medal({ level, size = 52, icon = 'crown' }: { level: number | null; size?: number; icon?: IconName }) {
  const tier = level != null && level >= 0 ? TIERS[level] : null;
  const fill = tier ? tier.color : '#EEF1F6';
  const rim = tier ? (tier.key === 'sapphire' ? '#9CC3FF' : 'rgba(255,255,255,0.7)') : '#DDE2EA';
  const glyph = tier ? (tier.key === 'platinum' || tier.key === 'silver' ? '#4B5563' : '#FFFFFF') : '#B6BDC9';
  return (
    <View style={[s.medal, { width: size, height: size, borderRadius: size / 2, backgroundColor: fill, borderColor: rim }]}>
      <Icon name={icon} size={Math.round(size * 0.44)} color={glyph} />
    </View>
  );
}

function Bar({ value, color = BLUE, track = '#E7ECF5' }: { value: number; color?: string; track?: string }) {
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View style={[s.track, { backgroundColor: track }]}>
      <View style={[s.fill, { width: `${Math.round(pct * 100)}%`, backgroundColor: color }]} />
    </View>
  );
}

/* ------------------------------------------------------------------ AppO Rewards */

export function AchievementsScreen() {
  const navigation = useNavigation<any>();
  const { ladder, profile, profileErr, leaders, busy, reload } = useRewardsData();
  const [sheet, setSheet] = useState<BadgeCategory | null>(null);
  const [redeeming, setRedeeming] = useState<string | null>(null);

  const known = !!profile;
  const xp = xpOf(profile);
  const streak = streakOf(profile);
  const vip = isVip(profile);
  const levels = useMemo(() => {
    const out = {} as Record<BadgeCategory, number | null>;
    CATS.forEach(c => (out[c.key] = levelOf(profile, c.key, ladder[c.key])));
    return out;
  }, [profile, ladder]);

  const unlocked = Math.floor(xp / REWARD_STEP);
  const toNext = REWARD_STEP - (xp % REWARD_STEP);
  const rewards = rewardsOf(profile);
  const freezes = freezesOf(profile);

  function redeem(r: any) {
    const id = r.reward_id ?? r.id;
    if (id == null) return;
    const name = r.name || r.title || 'this reward';
    const pick = (type: RedeemType) => async () => {
      setRedeeming(String(id));
      try {
        const res: any = await gamification.redeem(id, type);
        if (res?.success === false || res?.error) throw new Error(res?.error || 'Could not redeem this reward.');
        showAlert('Reward redeemed', res?.message || `${name} is yours.`);
        reload();
      } catch (e: any) {
        showAlert('Could not redeem', e?.message || 'Please try again.');
      } finally {
        setRedeeming(null);
      }
    };
    showAlert(
      'Redeem reward',
      `Choose how to take ${name}. Transaction fees apply on redemption.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: `Cash (${REDEEM_RATES.cash.pct})`, onPress: pick('cash') },
        { text: `Merchandise (${REDEEM_RATES.merchandise.pct})`, onPress: pick('merchandise') },
      ],
    );
  }

  // VIP: Gold+ (level ≥ 2) in at least 2 of Marketplace / Payments / Streaks, and 10,000+ XP.
  const goldPlus = (['marketplace', 'payments', 'streaks'] as BadgeCategory[]).filter(c => (levels[c] ?? -1) >= 2).length;

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <Header title="AppO Rewards" />
      <ScrollView
        contentContainerStyle={s.body}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={busy && known} onRefresh={reload} tintColor={colors.primary} />}>
        {/* XP hero */}
        <View style={[s.hero, shadow.float]}>
          <View style={s.heroDecoA} />
          <View style={s.heroDecoB} />
          <View style={s.heroTop}>
            <View>
              <Text style={s.heroLabel}>Your XP</Text>
              {busy && !known ? (
                <ActivityIndicator color="#fff" style={{ alignSelf: 'flex-start', marginTop: 8 }} />
              ) : (
                <Text style={s.heroXp}>{known ? fmt(xp) : '—'}</Text>
              )}
            </View>
            {vip ? (
              <View style={s.vipPill}>
                <Icon name="crown" size={14} color="#FFD700" />
                <Text style={s.vipPillText}>VIP</Text>
              </View>
            ) : null}
          </View>
          {known ? (
            <>
              <Bar value={(xp % REWARD_STEP) / REWARD_STEP} color="#FFD700" track="rgba(255,255,255,0.18)" />
              <Text style={s.heroSub}>
                {fmt(toNext)} XP to your next reward · {unlocked} unlocked so far
              </Text>
            </>
          ) : (
            <Text style={s.heroSub}>{busy ? 'Loading your progress…' : profileErr}</Text>
          )}
        </View>

        {/* Streak */}
        <View style={[s.card, shadow.card, s.streakCard]}>
          <View style={s.streakIcon}>
            <Icon name="flameFill" size={26} color="#F97316" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>{known ? `${streak}-day streak` : 'Daily streak'}</Text>
            <Text style={s.cardSub}>
              {!known
                ? 'Sign in and do one thing every day — pay, shop or travel — to build a streak.'
                : streak < 10
                  ? `${10 - streak} more day${10 - streak === 1 ? '' : 's'} in a row to start earning streak rewards.`
                  : 'Keep it going — one action a day keeps your streak alive.'}
              {known && freezes > 0 ? `  ${freezes} streak freeze${freezes === 1 ? '' : 's'} left this month.` : ''}
            </Text>
          </View>
        </View>

        {/* Badges */}
        <View style={s.sectionRow}>
          <Text style={s.section}>Your badges</Text>
          <Text style={s.sectionNote}>Last 18 months</Text>
        </View>
        <View style={s.grid}>
          {CATS.map(c => {
            const steps = ladder[c.key];
            const lvl = levels[c.key];
            const count = countOf(profile, c.key);
            const next = lvl != null && lvl + 1 < steps.length ? steps[lvl + 1] : null;
            const prevStep = lvl != null && lvl >= 0 ? steps[lvl] : 0;
            const prog = count != null && next ? (count - prevStep) / (next - prevStep) : lvl === 4 ? 1 : 0;
            const unit = THRESHOLDS[c.key].unit;
            return (
              <TouchableOpacity key={c.key} activeOpacity={0.85} style={[s.badgeCard, shadow.card]} onPress={() => setSheet(c.key)}>
                <Medal level={lvl} icon={c.icon} />
                <Text style={s.badgeCat}>{THRESHOLDS[c.key].label}</Text>
                <Text style={[s.badgeTier, { color: lvl != null && lvl >= 0 ? (lvl === 4 ? SAPPHIRE : colors.textPrimary) : colors.textSecondary }]}>
                  {lvl == null ? 'Tap to see tiers' : lvl >= 0 ? TIERS[lvl].label : 'Not earned yet'}
                </Text>
                {lvl != null ? (
                  <>
                    <Bar value={prog} color={lvl === 4 ? SAPPHIRE : BLUE} />
                    <Text style={s.badgeNext}>
                      {next
                        ? count != null
                          ? `${Math.max(0, next - count)} ${unit} to ${TIERS[lvl + 1].label}`
                          : `${TIERS[lvl + 1].label} at ${next}+ ${unit}`
                        : 'Top tier reached'}
                    </Text>
                  </>
                ) : (
                  <Text style={s.badgeNext}>Bronze at {steps[0]}+ {unit}</Text>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Rewards */}
        <Text style={[s.section, { marginTop: spacing.xl }]}>Rewards</Text>
        {rewards.length ? (
          <View style={[s.card, shadow.card, { paddingVertical: spacing.s }]}>
            <Text style={[s.cardSub, { marginBottom: spacing.s }]}>Every {fmt(REWARD_STEP)} XP unlocks one reward — pick the one you want.</Text>
            {rewards.map((r: any, i: number) => {
              const id = String(r.reward_id ?? r.id ?? i);
              const cost = r.xp_cost ?? r.cost;
              return (
                <View key={id} style={[s.rewardRow, i > 0 && s.rowDivider]}>
                  <View style={s.rewardIcon}>
                    <Icon name={r.type === 'cash' ? 'coinsFill' : 'giftFill'} size={20} color={BLUE} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.rowTitle} numberOfLines={1}>{r.name || r.title || 'Reward'}</Text>
                    {cost != null ? <Text style={s.rowSub}>{fmt(Number(cost))} XP</Text> : null}
                  </View>
                  <TouchableOpacity style={s.choose} onPress={() => redeem(r)} disabled={!!redeeming}>
                    {redeeming === id ? <ActivityIndicator size="small" color="#fff" /> : <Text style={s.chooseText}>Choose</Text>}
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        ) : (
          <View style={[s.card, shadow.card, s.inlineEmpty]}>
            <View style={s.rewardIcon}>
              <Icon name="giftFill" size={20} color={BLUE} />
            </View>
            <Text style={[s.cardSub, { flex: 1 }]}>
              {known
                ? xp >= REWARD_STEP
                  ? 'No rewards are listed for you right now — check back soon.'
                  : `Reach ${fmt(REWARD_STEP)} XP to unlock your first reward, like exclusive coupons you pick yourself.`
                : `Every ${fmt(REWARD_STEP)} XP unlocks a reward you choose — like exclusive coupons.`}
            </Text>
          </View>
        )}

        {/* VIP */}
        <View style={[s.vipCard, shadow.card]}>
          <View style={s.vipHead}>
            <View style={s.vipMedal}>
              <View style={s.vipMedalInner}>
                <Icon name="crown" size={18} color="#FFFFFF" />
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.vipTitle}>{vip ? 'You are VIP' : 'AppO VIP'}</Text>
              <Text style={s.vipSub}>The highest rewards tier · re-evaluated monthly</Text>
            </View>
          </View>
          <Req ok={known ? goldPlus >= 2 : null} text="Gold or better in 2 of: Marketplace, Payments, Streaks" />
          <Req ok={known ? xp >= VIP_XP : null} text={`${fmt(VIP_XP)}+ total XP`} />
          <View style={s.perks}>
            {['1% cashback on Marketplace (up to $20/month)', 'Priority support', 'Free card replacement'].map(p => (
              <View key={p} style={s.perkRow}>
                <Icon name="check" size={14} color="#FFD700" />
                <Text style={s.perkText}>{p}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* How to earn */}
        <Text style={[s.section, { marginTop: spacing.xl }]}>How to earn XP</Text>
        <View style={[s.card, shadow.card, { paddingVertical: spacing.xs }]}>
          {XP_RULES.map((r, i) => (
            <View key={r.action} style={[s.earnRow, i > 0 && s.rowDivider]}>
              <Text style={s.earnAction}>{r.action}</Text>
              <Text style={s.earnXp}>{r.xp}</Text>
            </View>
          ))}
        </View>

        {/* Leaderboard preview */}
        <View style={[s.sectionRow, { marginTop: spacing.xl }]}>
          <Text style={s.section}>Leaderboard</Text>
          <TouchableOpacity onPress={() => navigation.navigate('Leaderboard')} hitSlop={8}>
            <Text style={s.link}>See all</Text>
          </TouchableOpacity>
        </View>
        <View style={[s.card, shadow.card, { paddingVertical: spacing.xs }]}>
          {leaders.length ? (
            leaders.slice(0, 3).map((r, i) => <LeaderRowView key={String(r.user_id ?? i)} row={r} index={i} divider={i > 0} />)
          ) : (
            <Text style={[s.cardSub, { paddingVertical: spacing.base, textAlign: 'center' }]}>
              {busy ? 'Loading…' : 'No rankings yet — be the first to earn XP.'}
            </Text>
          )}
        </View>
      </ScrollView>

      <BadgeSheet cat={sheet} steps={sheet ? ladder[sheet] : []} level={sheet ? levels[sheet] : null} count={sheet ? countOf(profile, sheet) : null} onClose={() => setSheet(null)} />
    </SafeAreaView>
  );
}

function Req({ ok, text }: { ok: boolean | null; text: string }) {
  return (
    <View style={s.reqRow}>
      <View style={[s.reqDot, ok === true && { backgroundColor: '#22C55E', borderColor: '#22C55E' }]}>
        {ok === true ? <Icon name="check" size={11} color="#fff" /> : null}
      </View>
      <Text style={s.reqText}>{text}</Text>
    </View>
  );
}

/** The five-tier ladder for one category. */
function BadgeSheet({
  cat,
  steps,
  level,
  count,
  onClose,
}: {
  cat: BadgeCategory | null;
  steps: number[];
  level: number | null;
  count: number | null;
  onClose: () => void;
}) {
  const meta = cat ? CATS.find(c => c.key === cat) : null;
  const unit = cat ? THRESHOLDS[cat].unit : '';
  return (
    <Modal visible={!!cat} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={s.scrim} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity activeOpacity={1} style={s.sheet}>
          <View style={s.grabber} />
          {cat && meta ? (
            <>
              <Text style={s.sheetTitle}>{THRESHOLDS[cat].label} badge</Text>
              <Text style={s.sheetSub}>
                {meta.hint}
                {cat === 'streaks' ? ' — counted in consecutive days.' : ' — counted over the last 18 months.'}
                {count != null ? `  You: ${fmt(count)} ${unit}.` : ''}
              </Text>
              {TIERS.map((t, i) => {
                const earned = level != null && level >= i;
                return (
                  <View key={t.key} style={[s.tierRow, i > 0 && s.rowDivider]}>
                    <Medal level={i} size={38} icon={meta.icon} />
                    <View style={{ flex: 1 }}>
                      <Text style={[s.rowTitle, t.key === 'sapphire' && { color: SAPPHIRE }]}>{t.label}</Text>
                      <Text style={s.rowSub}>
                        {fmt(steps[i] ?? 0)}+ {unit}
                      </Text>
                    </View>
                    {earned ? (
                      <View style={s.earnedPill}>
                        <Icon name="check" size={12} color="#16A34A" />
                        <Text style={s.earnedText}>Earned</Text>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </>
          ) : null}
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Leaderboard */

const RANK = ['#FFD700', '#C0C0C0', '#CD7F32'];

function LeaderRowView({ row, index, divider }: { row: LeaderRow; index: number; divider?: boolean }) {
  const name = row.full_name || row.name || `Customer ${row.user_id ?? index + 1}`;
  const rank = row.rank ?? index + 1;
  const pts = Number(row.total_xp ?? row.xp ?? 0);
  return (
    <View style={[s.leadRow, divider && s.rowDivider]}>
      <View style={[s.rank, rank <= 3 && { backgroundColor: RANK[rank - 1] }]}>
        <Text style={[s.rankText, rank <= 3 && { color: rank === 2 ? '#374151' : '#fff' }]}>{rank}</Text>
      </View>
      <View style={s.avatar}>
        <Text style={s.avatarText}>{name.trim().charAt(0).toUpperCase()}</Text>
      </View>
      <Text style={[s.rowTitle, { flex: 1 }]} numberOfLines={1}>
        {name}
      </Text>
      <Text style={s.leadXp}>{fmt(pts)} XP</Text>
    </View>
  );
}

export function LeaderboardScreen() {
  const [rows, setRows] = useState<LeaderRow[]>([]);
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setRows(await gamification.leaderboard(50));
      setErr('');
    } catch (e: any) {
      setErr(e?.message || 'The leaderboard could not be loaded.');
    } finally {
      setBusy(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <Header title="Leaderboard" />
      <ScrollView
        contentContainerStyle={s.body}
        refreshControl={<RefreshControl refreshing={busy && rows.length > 0} onRefresh={load} tintColor={colors.primary} />}>
        {busy && !rows.length ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.giant }} />
        ) : err ? (
          <Text style={[s.cardSub, { textAlign: 'center', marginTop: spacing.giant }]}>{err}</Text>
        ) : rows.length ? (
          <View style={[s.card, shadow.card, { paddingVertical: spacing.xs }]}>
            {rows.map((r, i) => (
              <LeaderRowView key={String(r.user_id ?? i)} row={r} index={i} divider={i > 0} />
            ))}
          </View>
        ) : (
          <View style={s.empty}>
            <View style={s.emptyIcon}>
              <Icon name="crown" size={26} color={colors.primary} />
            </View>
            <Text style={s.emptyTitle}>No rankings yet</Text>
            <Text style={s.emptyBody}>Earn XP by paying, shopping and travelling with AppO to climb the board.</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/* ------------------------------------------------------------------ styles */

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },

  hero: { backgroundColor: NAVY, borderRadius: radii.card, padding: spacing.xl, overflow: 'hidden' },
  heroDecoA: { position: 'absolute', width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(30,107,255,0.35)', top: -70, right: -50 },
  heroDecoB: { position: 'absolute', width: 110, height: 110, borderRadius: 55, backgroundColor: 'rgba(255,215,0,0.12)', bottom: -40, right: 60 },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: spacing.base },
  heroLabel: { color: 'rgba(255,255,255,0.72)', fontSize: 13, fontWeight: '600' },
  heroXp: { color: '#FFFFFF', fontSize: 34, fontWeight: '800', marginTop: 2, letterSpacing: 0.3 },
  heroSub: { color: 'rgba(255,255,255,0.8)', fontSize: 12.5, marginTop: spacing.s, lineHeight: 18 },
  vipPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,215,0,0.16)', borderRadius: radii.full, paddingHorizontal: spacing.m, paddingVertical: 5, borderWidth: 1, borderColor: 'rgba(255,215,0,0.5)' },
  vipPillText: { color: '#FFD700', fontWeight: '800', fontSize: 12, letterSpacing: 0.6 },

  track: { height: 7, borderRadius: 4, overflow: 'hidden', width: '100%' },
  fill: { height: 7, borderRadius: 4 },

  card: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, marginTop: spacing.base },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  cardSub: { fontSize: 12.5, color: colors.textSecondary, lineHeight: 18, marginTop: 2 },
  streakCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  streakIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#FFF1E6', alignItems: 'center', justifyContent: 'center' },

  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xl },
  section: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  sectionNote: { fontSize: 12, color: colors.textSecondary },
  link: { fontSize: 13, fontWeight: '700', color: colors.primary },

  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  badgeCard: { width: '48%', backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, marginTop: spacing.m, alignItems: 'flex-start', gap: 6 },
  badgeCat: { fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.xs },
  badgeTier: { fontSize: 12.5, fontWeight: '700' },
  badgeNext: { fontSize: 11.5, color: colors.textSecondary },
  medal: { alignItems: 'center', justifyContent: 'center', borderWidth: 3 },

  rewardRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m },
  rewardIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#E8F0FF', alignItems: 'center', justifyContent: 'center' },
  rowDivider: { borderTopWidth: 1, borderTopColor: '#EEF1F6' },
  rowTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  rowSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  choose: { backgroundColor: BLUE, borderRadius: radii.full, paddingHorizontal: spacing.base, height: 34, minWidth: 76, alignItems: 'center', justifyContent: 'center' },
  chooseText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  inlineEmpty: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },

  vipCard: { backgroundColor: NAVY, borderRadius: radii.card, padding: spacing.xl, marginTop: spacing.xl, borderWidth: 1.5, borderColor: 'rgba(255,215,0,0.55)' },
  vipHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, marginBottom: spacing.base },
  vipMedal: { width: 50, height: 50, borderRadius: 25, backgroundColor: '#FFD700', alignItems: 'center', justifyContent: 'center' },
  vipMedalInner: { width: 38, height: 38, borderRadius: 19, backgroundColor: SAPPHIRE, alignItems: 'center', justifyContent: 'center' },
  vipTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  vipSub: { color: 'rgba(255,255,255,0.7)', fontSize: 12, marginTop: 2 },
  reqRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: spacing.s },
  reqDot: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.45)', alignItems: 'center', justifyContent: 'center' },
  reqText: { color: '#FFFFFF', fontSize: 13, flex: 1 },
  perks: { marginTop: spacing.base, paddingTop: spacing.m, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)', gap: 6 },
  perkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  perkText: { color: 'rgba(255,255,255,0.85)', fontSize: 12.5 },

  earnRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.m },
  earnAction: { fontSize: 13.5, color: colors.textPrimary, flex: 1 },
  earnXp: { fontSize: 13, fontWeight: '800', color: BLUE },

  leadRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m },
  rank: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#EEF1F6', alignItems: 'center', justifyContent: 'center' },
  rankText: { fontSize: 12, fontWeight: '800', color: colors.textSecondary },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#E8F0FF', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: BLUE, fontWeight: '800', fontSize: 15 },
  leadXp: { fontSize: 13, fontWeight: '800', color: NAVY },

  scrim: { flex: 1, backgroundColor: 'rgba(10,30,90,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, padding: spacing.xl, paddingBottom: spacing.giant },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#DDE2EA', marginBottom: spacing.base },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: colors.textPrimary },
  sheetSub: { fontSize: 12.5, color: colors.textSecondary, marginTop: 4, marginBottom: spacing.s, lineHeight: 18 },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m },
  earnedPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#E6F8EE', borderRadius: radii.full, paddingHorizontal: spacing.s, paddingVertical: 4 },
  earnedText: { fontSize: 11.5, fontWeight: '700', color: '#16A34A' },

  empty: { alignItems: 'center', paddingVertical: spacing.giant },
  emptyIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#E8F0FF', alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.base },
  emptyBody: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.s, lineHeight: 19, paddingHorizontal: spacing.xl },
});
