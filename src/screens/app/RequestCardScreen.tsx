// screens/app/RequestCardScreen.tsx — "Apply for a Card".
//
// Sept-22 Mobile App handoff §2.7–2.8: KYC and the card were deliberately separated, so this is
// its own screen rather than a step inside signup. GET /signup/card-product lists what the
// customer may request; POST /signup/request-card issues one.
//
// Two rules from the handoff shape this screen:
//   • request-card answers 403 until KYC is verified — so the KYC state is read first and shown
//     plainly, instead of letting the customer walk into a wall.
//   • `cvv2` comes back **once**. It is rendered from component state and never written to
//     storage, Redux or a log.

import React, { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { ProcessingDialog } from '../../components/ResultDialog';
import { shadow } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch } from '../../store';
import { loadSession } from '../../store/sessionSlice';
import { portal, SignupCardProduct, SignupIssuedCard } from '../../services/portalApi';

const key = (p: SignupCardProduct) => `${p.product_id}/${p.subproduct_id}`;

export default function RequestCardScreen() {
  const navigation = useNavigation<any>();
  const dispatch = useAppDispatch();
  const [products, setProducts] = useState<SignupCardProduct[]>([]);
  const [kyc, setKyc] = useState('');
  const [picked, setPicked] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [issued, setIssued] = useState<SignupIssuedCard | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    Promise.all([
      portal.signup.cardProducts().catch(() => [] as SignupCardProduct[]),
      // a 404 "No KYC session found" just means the customer never started KYC here
      portal.signup.kycStatus().then(r => r?.kyc_status || '').catch(() => ''),
    ])
      .then(([list, status]) => {
        setProducts(list);
        setKyc(status);
        setPicked(prev => prev || (list[0] ? key(list[0]) : ''));
      })
      .catch(e => setError(e?.message || 'Could not load card products'))
      .finally(() => setLoading(false));
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const verified = kyc === 'verified';

  async function apply() {
    const p = products.find(x => key(x) === picked);
    if (!p) return;
    setBusy(true);
    setError('');
    try {
      const r = await portal.signup.requestCard(p.product_id, p.subproduct_id);
      // v7 answers FLAT ({ card_ref_num, card_status, mask_card_num, product_name }); the older
      // handoff nested it under `card`. Accept both.
      const card = r?.card ?? (r?.card_ref_num ? { ...r, masked_number: r.masked_number ?? r.mask_card_num } : undefined);
      if (!card) throw new Error(r?.error || 'The card could not be issued.');
      setIssued(card);
      dispatch(loadSession());
    } catch (e: any) {
      setError(e?.message || 'The card could not be issued.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>{issued ? 'Your new card' : 'Apply for a Card'}</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {issued ? (
          <Issued card={issued} onDone={() => navigation.goBack()} />
        ) : loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.giant }} />
        ) : (
          <>
            {/* KYC gate — request-card is 403 until this says verified */}
            <View style={[styles.kyc, shadow.card, verified ? styles.kycOk : styles.kycWait]}>
              <Icon name={verified ? 'check' : 'alert'} size={18} color={verified ? colors.success : colors.error} />
              <View style={{ flex: 1 }}>
                <Text style={styles.kycTitle}>{verified ? 'Identity verified' : 'Identity check required'}</Text>
                <Text style={styles.kycSub}>
                  {verified
                    ? 'You can request a card.'
                    : kyc
                      ? `Your verification is ${kyc}. A card can only be issued once it is verified.`
                      : 'Complete the identity check before requesting a card.'}
                </Text>
              </View>
            </View>

            <Text style={styles.section}>Choose a card</Text>
            {products.length === 0 ? (
              <View style={styles.empty}>
                <View style={styles.emptyIcon}>
                  <Icon name="card" size={26} color={colors.primary} />
                </View>
                <Text style={styles.emptyTitle}>No card products available</Text>
                <Text style={styles.emptyBody}>
                  {error || 'There are no cards to request on this account yet. Please check back later.'}
                </Text>
              </View>
            ) : (
              products.map(p => {
                const k = key(p);
                const on = picked === k;
                return (
                  <TouchableOpacity key={k} style={[styles.card, shadow.card, on && styles.cardOn]} onPress={() => setPicked(k)} activeOpacity={0.85}>
                    <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.dot} /> : null}</View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.cardName}>{p.subproduct_name || p.bin_name || 'Card'}</Text>
                      <Text style={styles.cardMeta} numberOfLines={2}>
                        {[p.card_type, p.card_issuance_type, p.bin ? `BIN ${p.bin}` : null].filter(Boolean).join(' · ')}
                      </Text>
                      {p.max_wallet ? <Text style={styles.cardMeta}>Max wallet {String(p.max_wallet)}</Text> : null}
                    </View>
                  </TouchableOpacity>
                );
              })
            )}

            {error && products.length > 0 ? <Text style={styles.err}>{error}</Text> : null}

            {products.length > 0 ? (
              <PrimaryButton
                title={verified ? 'Request this card' : 'Verify your identity first'}
                variant="signup"
                disabled={!verified || !picked}
                onPress={apply}
                style={{ marginTop: spacing.xl }}
              />
            ) : null}
          </>
        )}
      </ScrollView>

      <ProcessingDialog visible={busy} message="Issuing your card. Please wait..." />
    </SafeAreaView>
  );
}

/** The one and only time cvv2 is available — shown here, never stored. */
function Issued({ card, onDone }: { card: SignupIssuedCard; onDone: () => void }) {
  const inactive = String(card.card_status || '') === '005' || /inactive/i.test(card.card_status_desc || '');
  return (
    <>
      <View style={[styles.issued, shadow.card]}>
        <Text style={styles.issuedName}>{card.product_name || 'Card'}</Text>
        <Text style={styles.issuedNum}>{card.masked_number || card.card_ref_num || ''}</Text>
        <View style={styles.issuedRow}>
          <View>
            <Text style={styles.issuedLabel}>Expires</Text>
            <Text style={styles.issuedValue}>{card.exp_date || '—'}</Text>
          </View>
          {card.cvv2 ? (
            <View>
              <Text style={styles.issuedLabel}>CVV</Text>
              <Text style={styles.issuedValue}>{card.cvv2}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {card.cvv2 ? (
        <View style={[styles.warn, shadow.card]}>
          <Icon name="alert" size={18} color={colors.error} />
          <Text style={styles.warnText}>
            Write your CVV down now. It is shown only this once and is never saved on your phone or in the app.
          </Text>
        </View>
      ) : null}

      {inactive ? <Text style={styles.note}>Your card is issued but still inactive. Activate it from My Cards before using it.</Text> : null}

      <PrimaryButton title="Done" variant="signup" onPress={onDone} style={{ marginTop: spacing.xl }} />
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 70, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },

  kyc: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, borderLeftWidth: 4 },
  kycOk: { borderLeftColor: colors.success },
  kycWait: { borderLeftColor: colors.error },
  kycTitle: { fontSize: 14.5, fontWeight: '700', color: colors.textPrimary },
  kycSub: { fontSize: 12.5, color: colors.textSecondary, marginTop: 3, lineHeight: 18 },

  section: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.xl, marginBottom: spacing.m },
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, marginBottom: spacing.m, borderWidth: 1.5, borderColor: colors.surface },
  cardOn: { borderColor: colors.primary },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.borderAlt, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary },
  cardName: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  cardMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },

  empty: { alignItems: 'center', paddingVertical: spacing.giant },
  emptyIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.base },
  emptyBody: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.s, lineHeight: 19, paddingHorizontal: spacing.xl },
  err: { color: colors.error, fontSize: 12.5, marginTop: spacing.m },

  issued: { backgroundColor: colors.surface, borderRadius: radii.xxl, padding: spacing.xl },
  issuedName: { fontSize: 13, color: colors.textSecondary },
  issuedNum: { fontSize: 22, fontWeight: '700', color: colors.textBlack, letterSpacing: 1.5, marginTop: spacing.s },
  issuedRow: { flexDirection: 'row', gap: spacing.giant, marginTop: spacing.xl },
  issuedLabel: { fontSize: 11.5, color: colors.textSecondary },
  issuedValue: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginTop: 2 },
  warn: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, marginTop: spacing.base, borderLeftWidth: 4, borderLeftColor: colors.error },
  warnText: { flex: 1, fontSize: 12.5, color: colors.textPrimary, lineHeight: 18 },
  note: { fontSize: 12.5, color: colors.textSecondary, marginTop: spacing.base, lineHeight: 18 },
});
