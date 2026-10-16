// screens/app/CardsScreen.tsx — "My Cards", laid out like the client's own AppO app
// (docs/flow-screens/24-appo-cards.png, 2026-09-25 "make like previous given apk"): one white card
// per card — product name + "Default" pill, the masked number, type + status pill, a divider, then
// Set Default · Block / Unblock. Tapping a card opens its details. The old three "0" sections were
// dropped; with no card at all a single honest empty card is shown.
//
// Data is unchanged: BaaS GET /cards (UnionPay) + GET /visa-issuing/cards/{userId} (Visa) from the
// session, plus the linked (tokenized) cards / bank accounts from GET /wa-pay/cards/{phone}.
// "Default" is a device preference (AsyncStorage) — BaaS has no default-card flag yet; block /
// unblock go to PATCH /cards/{id} {status} (UnionPay) and /visa-issuing/cards/{id}/unblock (Visa);
// blocking a Visa card needs the issuing spec's reason sheet, which lives on CardDetail.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { brandLogos } from '../../assets/home';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import Icon, { IconName } from '../../components/Icon';
import { shadow } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { humanize, loadSession } from '../../store/sessionSlice';
import { Card, cardLast4, LinkedBankAccount, LinkedCard, portal, VisaCard } from '../../services/portalApi';
import type { AppStackParamList } from '../../navigation/types';
import { showAlert, showToast } from '../../components/AppModal';
import { loadSemProfile } from '../../store/authSlice';
import { allowedCards, isDefaultCard, isInactive, walletBalance, walletCurrency } from '../../services/superapp';
import { setDefaultCard } from '../../services/cards';
import CardArt from '../../components/CardArt';
import CardUnmaskSheet from '../../components/CardUnmaskSheet';
import TransactionPinSheet from '../../components/TransactionPinSheet';
import { money } from '../../store/sessionSlice';
import type { CardSummary } from '../../api/types';

type Nav = NativeStackNavigationProp<AppStackParamList>;
const DEFAULT_KEY = 'appo_default_card_v1';

interface Row {
  id: string;
  kind: 'unionpay' | 'visa';
  title: string; // "UNIONPAY VIRTUAL", "VISA DEBIT"
  masked: string; // 622964******4307
  typeLabel: string; // PREPAID / DEBIT / VIRTUAL …
  status: string;
  blocked: boolean;
  /** a card from mobile_app_cust_enq (Samilgo sign-in): no BaaS id, so no CardDetail / block via BaaS */
  sem?: boolean;
  /** that card's wallet balance, already formatted ("$ 0.00") */
  balance?: string;
}

/** "6229641234564307" → "622964******4307"; anything shorter keeps only the last 4 */
function masked(full?: string | null, last4?: string | null): string {
  const d = String(full || '').replace(/\D/g, '');
  if (d.length >= 12) return `${d.slice(0, 6)}******${d.slice(-4)}`;
  if (full && /\*|•/.test(full)) return full.replace(/\s+/g, '');
  return `••••••••••••${last4 || '••••'}`;
}

function rowOfCard(c: Card): Row {
  const network = (c.network || 'unionpay').replace(/_/g, ' ');
  return {
    id: c.id,
    kind: /visa/i.test(c.network || '') ? 'visa' : 'unionpay',
    title: `${network} ${c.card_type || ''}`.trim().toUpperCase(),
    masked: masked(c.card_number, cardLast4(c)),
    typeLabel: String(c.card_type || 'card').toUpperCase(),
    status: c.status || 'active',
    blocked: /block|frozen/i.test(c.status || ''),
  };
}

function rowOfVisa(c: VisaCard): Row {
  const type = String(c.raw?.card_type || c.raw?.product_type || 'virtual');
  return {
    id: c.id,
    kind: 'visa',
    title: `VISA ${type}`.toUpperCase(),
    masked: masked(c.masked_number || c.card_number, c.last4),
    typeLabel: type.toUpperCase(),
    status: c.status || 'active',
    blocked: /block|frozen/i.test(c.status || ''),
  };
}

const STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  active: { bg: '#DDF5E8', fg: colors.success },
  blocked: { bg: '#FDE3E3', fg: colors.error },
  frozen: { bg: '#FFF1DB', fg: '#B26B00' },
  pending: { bg: colors.surfaceSelected, fg: colors.primary },
};
const toneOf = (status: string) => STATUS_TONE[status.toLowerCase()] || STATUS_TONE.pending;

export default function CardsScreen() {
  const navigation = useNavigation<Nav>();
  const dispatch = useAppDispatch();
  const { width } = useWindowDimensions();
  const { user, cards, visaCards, loading } = useAppSelector(s => s.session);
  // Samilgo (Mobile PIN) sign-in: the old app's My Cards (CardListActivity / AllCardsHostFragment /
  // ListCardAdapter) — the enquiry's cards on the allowed BINs, in the switch's order, "(Primary)" on the
  // server's default; a radio + Confirm sets a new default (mobile_app_set_default_card), View opens the
  // PIN-gated card details, Activate sets the transaction PIN. Nothing else exists on that screen.
  const semOnly = useAppSelector(s => s.auth.semOnly);
  const semProfile = useAppSelector(s => s.auth.profile);
  // every allowed card, whichever logo on Home opened this (user 2026-10-05: no filtering — "jaisy purana
  // tha"); `brand` only picks the icon drawn on each card's header (AppoPay circle vs UnionPay logo)
  const semList = useMemo(() => allowedCards(semProfile), [semProfile]);
  const apiDefaultRef = semProfile?.default_card_data?.card_ref_num;
  // the radio moves straight away (old adapter), Confirm sends it; selection starts on the API default
  const [selectedRef, setSelectedRef] = useState<string | null>(null);
  const [pickedOne, setPickedOne] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [unmaskCard, setUnmaskCard] = useState<CardSummary | null>(null);
  const [pinCard, setPinCard] = useState<CardSummary | null>(null);
  useEffect(() => {
    setSelectedRef(apiDefaultRef && apiDefaultRef !== 'NA' ? apiDefaultRef : semList[0]?.card_ref_num ?? null);
    setPickedOne(false);
  }, [apiDefaultRef, semList]);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [defaultId, setDefaultId] = useState<string | null>(null);
  const phone = (user?.phone || '').replace(/\D/g, '');

  // linked (tokenized) external cards + bank accounts — GET /wa-pay/cards/{phone}
  const [linked, setLinked] = useState<{ cards: LinkedCard[]; bank_accounts: LinkedBankAccount[] }>({ cards: [], bank_accounts: [] });
  const loadLinked = useCallback(async () => {
    if (!phone) return;
    try {
      setLinked(await portal.linked.list(phone));
    } catch {
      /* keep what we have */
    }
  }, [phone]);

  useFocusEffect(
    useCallback(() => {
      loadLinked();
    }, [loadLinked]),
  );

  useEffect(() => {
    AsyncStorage.getItem(DEFAULT_KEY)
      .then(v => v && setDefaultId(v))
      .catch(() => {});
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    if (semOnly) await dispatch(loadSemProfile());
    else await Promise.all([dispatch(loadSession()), loadLinked()]);
    setRefreshing(false);
  }, [dispatch, loadLinked, semOnly]);

  const rows = useMemo<Row[]>(() => (semOnly ? [] : [...cards.map(rowOfCard), ...visaCards.map(rowOfVisa)]), [semOnly, cards, visaCards]);
  const effectiveDefault = defaultId && rows.some(r => r.id === defaultId) ? defaultId : rows[0]?.id ?? null;

  const setDefault = useCallback((id: string) => {
    setDefaultId(id);
    AsyncStorage.setItem(DEFAULT_KEY, id).catch(() => {});
  }, []);

  /** old radio tap: an Inactive card cannot become the default */
  const pickSem = (c: CardSummary) => {
    if (isInactive(c)) {
      showToast('Please activate your card first to set it as default.');
      return;
    }
    setSelectedRef(c.card_ref_num);
    setPickedOne(true);
  };

  /** old "Confirm": mobile_app_set_default_card → "Default card updated successfully" → back to Home, which re-runs the enquiry */
  const confirmSemDefault = async () => {
    const c = semList.find(x => x.card_ref_num === selectedRef);
    if (!c || !semProfile) {
      showToast('Please select card');
      return;
    }
    setConfirming(true);
    try {
      await setDefaultCard(semProfile, c);
      showToast('Default card updated successfully');
      dispatch(loadSemProfile());
      navigation.goBack();
    } catch (e: any) {
      showAlert('My Cards', e?.message || 'The default card could not be updated.');
    } finally {
      setConfirming(false);
    }
  };

  const toggleBlock = useCallback(
    (r: Row) => {
      const run = async (fn: () => Promise<any>, done: string) => {
        setBusy(r.id);
        try {
          await fn();
          await dispatch(loadSession());
          showAlert('My Cards', done);
        } catch (e: any) {
          showAlert('Could not update the card', e?.message || 'Please try again.');
        } finally {
          setBusy(null);
        }
      };
      if (r.kind === 'visa') {
        if (r.blocked) {
          showAlert('Unblock card', `Unblock ${r.title} ${r.masked.slice(-4)}?`, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Unblock', onPress: () => run(() => portal.visa.unblock(r.id), 'Your Visa card is unblocked.') },
          ]);
        } else {
          // the issuing spec asks for a reason — that sheet lives on the card's detail screen
          navigation.navigate('CardDetail', { kind: 'visa', id: r.id });
        }
        return;
      }
      const next = r.blocked ? 'active' : 'blocked';
      showAlert(
        r.blocked ? 'Unblock card' : 'Block card',
        r.blocked ? `Unblock ${r.title} ${r.masked.slice(-4)}?` : `${r.title} ${r.masked.slice(-4)} stops working straight away. You can unblock it later.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: r.blocked ? 'Unblock' : 'Block',
            style: r.blocked ? 'default' : 'destructive',
            onPress: () => run(() => portal.setCardStatus(r.id, next), r.blocked ? 'Your card is unblocked.' : 'Your card is blocked.'),
          },
        ],
      );
    },
    [dispatch, navigation],
  );

  const unlink = useCallback(
    (kind: 'card' | 'bank', id: string, label: string) => {
      showAlert('Unlink', `Remove ${label} from your AppO account?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unlink',
          style: 'destructive',
          onPress: async () => {
            try {
              await (kind === 'card' ? portal.linked.unlinkCard(id) : portal.linked.unlinkBank(id));
              await loadLinked();
            } catch (e: any) {
              showAlert('Could not unlink', e?.message || 'Please try again.');
            }
          },
        },
      ]);
    },
    [loadLinked],
  );

  const hasLinked = linked.cards.length > 0 || linked.bank_accounts.length > 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>My Cards</Text>
        <TouchableOpacity style={styles.back} onPress={() => navigation.navigate('AddCard')} hitSlop={8} accessibilityLabel="Add card">
          <Icon name="plus" size={20} color={colors.textInput} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing || loading} onRefresh={refresh} tintColor={colors.primary} />}>
        {semOnly && semList.length ? (
          <>
            {semList.map(c => {
              const primary = isDefaultCard(semProfile, c) || (!apiDefaultRef && semList[0] === c);
              const inactive = isInactive(c);
              const sel = selectedRef === c.card_ref_num;
              const ccy = walletCurrency(c.wallet_info) || 'USD';
              const pre = Number(c.wallet_info?.preauth_bal);
              const artW = width - spacing.base * 2 - spacing.xl * 2 - 36;
              return (
                <View key={c.card_ref_num || c.mask_card_num} style={[styles.card, shadow.card]}>
                  {/* header: title · (Primary) · View */}
                  <View style={styles.rowBetween}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      {/* every card is UnionPay (Moe 2026-10-10), whichever Home logo opened this list */}
                      <Image source={brandLogos.unionClean} style={styles.unionLogo} resizeMode="contain" />
                      <Text style={styles.cardTitle} numberOfLines={1}>UnionPay Card</Text>
                      {primary ? <Text style={styles.primary}>(Primary)</Text> : null}
                    </View>
                    <TouchableOpacity onPress={() => setUnmaskCard(c)} hitSlop={8} accessibilityRole="button" accessibilityLabel="View card details">
                      <Text style={styles.view}>View</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.semStatus}>
                    Card Status : <Text style={{ color: inactive ? colors.error : colors.primary }}>{c.card_status_desc || 'Active'}</Text>
                  </Text>

                  {/* radio + the card back, Activate over an Inactive one */}
                  <View style={styles.semArtRow}>
                    <TouchableOpacity onPress={() => pickSem(c)} hitSlop={10} accessibilityRole="radio" accessibilityState={{ selected: sel }}>
                      <View style={[styles.radio, sel && styles.radioOn]}>{sel ? <View style={styles.radioDot} /> : null}</View>
                    </TouchableOpacity>
                    <View>
                      <CardArt card={c} width={artW} dimmed={inactive} />
                      {inactive ? (
                        <View style={styles.activateWrap} pointerEvents="box-none">
                          <TouchableOpacity style={styles.activate} onPress={() => setPinCard(c)} accessibilityRole="button">
                            <Text style={styles.activateText}>Activate</Text>
                          </TouchableOpacity>
                        </View>
                      ) : null}
                    </View>
                  </View>

                  <View style={styles.rowBetween}>
                    <View>
                      <Text style={styles.metaText}>Available Balance</Text>
                      <Text style={styles.semAmount}>{money(walletBalance(c.wallet_info), ccy)}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.metaText}>Pre Auth Balance</Text>
                      <Text style={styles.semAmount}>{money(Number.isFinite(pre) ? pre : 0, ccy)}</Text>
                    </View>
                  </View>
                </View>
              );
            })}
            {/* old "Confirm" (btnDefault): enabled once a radio was picked */}
            <TouchableOpacity
              style={[styles.confirm, (!pickedOne || confirming) && { opacity: 0.5 }]}
              disabled={!pickedOne || confirming}
              onPress={confirmSemDefault}
              accessibilityRole="button">
              <Text style={styles.confirmText}>{confirming ? 'Updating your default card…' : 'Confirm'}</Text>
            </TouchableOpacity>
          </>
        ) : rows.length === 0 ? (
          <View style={[styles.card, styles.emptyCard, shadow.card]}>
            <View style={styles.emptyIcon}>
              <Icon name="cardsFill" size={26} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>No cards yet</Text>
            <Text style={styles.emptySub}>Apply for your AppO card or get a virtual Visa card instantly — it shows up here.</Text>
          </View>
        ) : (
          rows.map(r => {
            const isDefault = r.id === effectiveDefault;
            const tone = toneOf(r.status);
            const working = busy === r.id;
            return (
              <View key={`${r.kind}:${r.id}`} style={[styles.card, shadow.card]}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  disabled={r.sem}
                  onPress={() => navigation.navigate('CardDetail', { kind: r.kind, id: r.id })}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{r.title}</Text>
                    {isDefault ? (
                      <View style={styles.defaultPill}>
                        <Text style={styles.defaultPillText}>Default</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.number}>{r.masked}</Text>
                  {r.balance ? <Text style={styles.typeLabel}>Wallet balance  {r.balance}</Text> : null}
                  <View style={styles.rowBetween}>
                    <Text style={styles.typeLabel}>{r.typeLabel}</Text>
                    <View style={[styles.statusPill, { backgroundColor: tone.bg }]}>
                      <Text style={[styles.statusText, { color: tone.fg }]}>{humanize(r.status)}</Text>
                    </View>
                  </View>
                </TouchableOpacity>

                <View style={styles.divider} />
                <View style={styles.actions}>
                  <TouchableOpacity style={styles.action} disabled={isDefault} onPress={() => setDefault(r.id)} accessibilityRole="button">
                    <Icon name={isDefault ? 'star' : 'star'} size={20} color={isDefault ? colors.textTertiary : colors.primary} strokeWidth={2} />
                    <Text style={[styles.actionText, { color: isDefault ? colors.textTertiary : colors.primary }]}>{isDefault ? 'Default' : 'Set Default'}</Text>
                  </TouchableOpacity>
                  <View style={styles.actionLine} />
                  <TouchableOpacity
                    style={styles.action}
                    disabled={working}
                    onPress={() =>
                      r.sem
                        ? showAlert('My Cards', 'Blocking a card is not available when you are signed in with your Mobile PIN yet.')
                        : toggleBlock(r)
                    }
                    accessibilityRole="button">
                    <Icon name="lock" size={20} color={r.blocked ? colors.success : colors.error} strokeWidth={2} />
                    <Text style={[styles.actionText, { color: r.blocked ? colors.success : colors.error }]}>{working ? 'Please wait…' : r.blocked ? 'Unblock' : 'Block'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}

        {hasLinked ? (
          <>
            <Text style={styles.sectionTitle}>Linked Cards & Accounts</Text>
            <View style={[styles.card, styles.linkedCard, shadow.card]}>
              {linked.cards.map((c, i) => {
                const label = `${(c.scheme || c.network_provider || 'Card').toString().toUpperCase()} •••• ${c.card_last4 || c.last4 || '••••'}`;
                return (
                  <View key={c.id} style={[styles.linkedRow, i > 0 && styles.linkedLine]}>
                    <View style={styles.linkedIcon}>
                      <Icon name="card" size={18} color={colors.primary} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.linkedTitle} numberOfLines={1}>{label}</Text>
                      <Text style={styles.metaText} numberOfLines={1}>
                        {[c.card_holder, c.expiry_month && c.expiry_year ? `${c.expiry_month}/${String(c.expiry_year).slice(-2)}` : null, c.tokenized ? 'Tokenized' : null].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => unlink('card', c.id, label)} hitSlop={8}>
                      <Text style={styles.unlink}>Unlink</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
              {linked.bank_accounts.map((b, i) => {
                const label = `${b.bank_name || 'Bank account'} •••• ${b.account_last4 || b.last4 || '••••'}`;
                return (
                  <View key={b.id} style={[styles.linkedRow, (i > 0 || linked.cards.length > 0) && styles.linkedLine]}>
                    <View style={styles.linkedIcon}>
                      <Icon name="balance" size={18} color={colors.primary} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.linkedTitle} numberOfLines={1}>{label}</Text>
                      <Text style={styles.metaText} numberOfLines={1}>
                        {[b.account_holder, b.account_type, b.country, b.tokenized ? 'Tokenized' : null].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => unlink('bank', b.id, label)} hitSlop={8}>
                      <Text style={styles.unlink}>Unlink</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          </>
        ) : null}

        {semOnly ? (
          <>
            <Text style={styles.sectionTitle}>Get more</Text>
            <View style={[styles.card, styles.menuCard, shadow.card]}>
              {(
                [
                  // the live old app: Profile → "Request a card" (AddOnCardFragment) and Home → "Add Card" (LinkCardActivity)
                  { icon: 'walletFill', title: 'Request a card', sub: 'A new AppO virtual wallet card', go: () => navigation.navigate('RequestWallet') },
                  { icon: 'cardFill', title: 'Add Card', sub: 'Bank · Gift · Discount · Loyalty · Coupon', go: () => navigation.navigate('AddCard') },
                ] as { icon: IconName; title: string; sub: string; go: () => void }[]
              ).map((m, i) => (
                <TouchableOpacity key={m.title} style={[styles.menuRow, i > 0 && styles.linkedLine]} onPress={m.go} activeOpacity={0.7}>
                  <View style={styles.linkedIcon}>
                    <Icon name={m.icon} size={18} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.linkedTitle}>{m.title}</Text>
                    <Text style={styles.metaText} numberOfLines={1}>{m.sub}</Text>
                  </View>
                  <Icon name="chevron" size={16} color={colors.textTertiary} strokeWidth={2.2} />
                </TouchableOpacity>
              ))}
            </View>
          </>
        ) : (
        <>
        <Text style={styles.sectionTitle}>Get more</Text>
        <View style={[styles.card, styles.menuCard, shadow.card]}>
          {(
            [
              { icon: 'cardFill', title: 'Apply for a Card', sub: 'Your AppO card, after KYC', go: () => navigation.navigate('RequestCard') },
              { icon: 'shieldFill', title: 'Get a Virtual Card', sub: 'Visa virtual card for online payments', go: () => navigation.navigate('GetCard') },
              { icon: 'bankFill', title: 'Add Bank Card / Account', sub: 'Link a card or bank account to pay and top up', go: () => navigation.navigate('AddCard') },
            ] as { icon: IconName; title: string; sub: string; go: () => void }[]
          ).map((m, i) => (
            <TouchableOpacity key={m.title} style={[styles.menuRow, i > 0 && styles.linkedLine]} onPress={m.go} activeOpacity={0.7}>
              <View style={styles.linkedIcon}>
                <Icon name={m.icon} size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.linkedTitle}>{m.title}</Text>
                <Text style={styles.metaText} numberOfLines={1}>{m.sub}</Text>
              </View>
              <Icon name="chevron" size={16} color={colors.textTertiary} strokeWidth={2.2} />
            </TouchableOpacity>
          ))}
        </View>
        </>
        )}
      </ScrollView>

      {/* the old app's card dialogs */}
      <CardUnmaskSheet visible={!!unmaskCard} profile={semProfile} card={unmaskCard} onClose={() => setUnmaskCard(null)} />
      <TransactionPinSheet
        visible={!!pinCard}
        profile={semProfile}
        card={pinCard}
        onClose={() => setPinCard(null)}
        onDone={() => {
          setPinCard(null);
          dispatch(loadSemProfile());
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 70, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },

  card: { backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl, marginBottom: spacing.base },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.m },
  cardTitle: { flex: 1, fontSize: 17, fontWeight: '800', color: colors.textPrimary, letterSpacing: 0.2 },
  defaultPill: { backgroundColor: colors.surfaceSelected, borderRadius: radii.chip, paddingHorizontal: 12, paddingVertical: 5 },
  defaultPillText: { fontSize: 12.5, fontWeight: '700', color: colors.primary },
  number: { fontSize: 20, fontWeight: '500', color: colors.textPrimary, letterSpacing: 2.4, marginTop: spacing.ml, marginBottom: spacing.ml, fontVariant: ['tabular-nums'] },
  typeLabel: { fontSize: 13, fontWeight: '600', color: colors.textSecondary, letterSpacing: 0.6 },
  statusPill: { borderRadius: radii.chip, paddingHorizontal: 12, paddingVertical: 5 },
  statusText: { fontSize: 12.5, fontWeight: '700' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.borderSubtle, marginTop: spacing.lg, marginBottom: spacing.s },
  actions: { flexDirection: 'row', alignItems: 'center' },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.s, paddingVertical: spacing.m },
  actionLine: { width: StyleSheet.hairlineWidth, height: 26, backgroundColor: colors.borderSubtle },
  actionText: { fontSize: 15, fontWeight: '700' },

  emptyCard: { alignItems: 'center', paddingVertical: spacing.huge },
  emptyIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.base },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  emptySub: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', lineHeight: 19, marginTop: spacing.s, paddingHorizontal: spacing.base },

  // the old My Cards item (item_all_list_card): "(Primary)" in red, View, "Card Status : …", radio + card back
  primary: { fontSize: 12.5, fontWeight: '700', color: '#ED2525' },
  unionLogo: { width: 34, height: 22 },
  appoBadge: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#E3EEFF', alignItems: 'center', justifyContent: 'center' },
  appoEmblem: { width: 24, height: 24 },
  view: { fontSize: 13, fontWeight: '700', color: colors.primary },
  semStatus: { fontSize: 12.5, fontWeight: '600', color: colors.textSecondary, marginTop: 4 },
  semArtRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, marginTop: spacing.m, marginBottom: spacing.m },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.borderSubtle, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: colors.primary },
  activateWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  activate: { paddingHorizontal: 22, height: 32, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', elevation: 4 },
  activateText: { color: '#fff', fontSize: 12.5, fontWeight: '800' },
  semAmount: { fontSize: 15, fontWeight: '800', color: colors.textPrimary, marginTop: 2 },
  confirm: { height: 50, borderRadius: radii.cta, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: spacing.s, marginBottom: spacing.base },
  confirmText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.s, marginBottom: spacing.m },
  linkedCard: { paddingVertical: 0, paddingHorizontal: spacing.base },
  menuCard: { paddingVertical: 0, paddingHorizontal: spacing.base },
  linkedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.ml },
  linkedLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSubtle },
  linkedIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  linkedTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  metaText: { fontSize: 12, color: colors.textSecondary, fontWeight: '600', marginTop: 1 },
  unlink: { fontSize: 12.5, fontWeight: '700', color: colors.error },
});
