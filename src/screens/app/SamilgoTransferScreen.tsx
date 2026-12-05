// screens/app/SamilgoTransferScreen.tsx — the old Kotlin app's Send Money, step 2 (EnterMoneyFragment +
// CommonPinDialogFragment + the layout_payment receipt), for a Samilgo (Mobile PIN) session.
//
// Old screen, kept as-is in structure: "Transfer Money" · "Balance : $…" (the sender's default card) ·
// Sender Details (name, masked card) · Receiver Details (name, masked card, logo) · ATM-style amount ("$0.00",
// digits are cents) · "Send Money" (enabled once the amount is > 0) → "Paid to {name}" 4-digit transaction PIN
// → `mapp_card_cardtocard` (fld2 sender PAN, fld56 receiver PAN, fld52 PIN block) → receipt. Both clear PANs
// come from `decrypt_cms_card_num` before the amount is typed ("Preparing sender/receiver card details…").
// Money goes FROM the server's default card, and — like the old app's legacy CardToCardActivity ("Sender
// Details" → CardsActivity with ENABLE_TAP) — the sender can pick another of their own cards ("Change");
// a new choice re-fetches that card's clear PAN.
//
// Honest states: the receipt (components/PaymentReceipt, the client's design) says "Payment Successful" only when the switch answered with a success
// code; a refusal shows "Failed" with the switch's own words and the same rows it managed to return.
// Receipt "Back to Home" refreshes the enquiry (the old `result_message` → `updateBalance()`).

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import AmountInput, { amountValue, formatAmount } from '../../components/AmountInput';
import PrimaryButton from '../../components/PrimaryButton';
import TransactionPinPrompt from '../../components/TransactionPinPrompt';
import PaymentReceipt, { orNA, receiptDate, receiptTime } from '../../components/PaymentReceipt';
import { shadow } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import { brandLogos } from '../../assets/home';
import { useAppDispatch, useAppSelector } from '../../store';
import { loadSemProfile } from '../../store/authSlice';
import { money } from '../../store/sessionSlice';
import { cardToCard, CardToCardResult, clearPanFor } from '../../services/cards';
import { awardXp } from '../../services/loyalty';
import { allowedCards, cardGroup, defaultCard, isInactive, walletBalance, walletCurrency } from '../../services/superapp';
import type { CardSummary } from '../../api/types';
import type { AppStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AppStackParamList, 'TransferAmount'>;

const NAVY = '#0A1E5A';

export default function SamilgoTransferScreen({ navigation, route }: Props) {
  const dispatch = useAppDispatch();
  const profile = useAppSelector(s => s.auth.profile);
  const p = route.params;
  // the server's default card first; "Change" lets the sender pick another of their own (legacy CardToCardActivity)
  const [fromCard, setFromCard] = useState<CardSummary | null>(() => defaultCard(profile));
  const [pickOpen, setPickOpen] = useState(false);
  const ownCards = allowedCards(profile);
  const senderName = String(profile?.cust_name || '').replace(/\s+/g, ' ').trim();
  const myMobile = String(profile?.primary_mobile_num || '').replace(/\D/g, '');
  const ccy = walletCurrency(fromCard?.wallet_info) || 'USD';

  const [digits, setDigits] = useState('');
  const [prep, setPrep] = useState<'sender' | 'receiver' | 'ready' | 'error'>('sender');
  const [prepError, setPrepError] = useState<string | null>(null);
  const [pans, setPans] = useState<{ from: string; to: string } | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<(CardToCardResult & { amount: number }) | null>(null);

  const amount = amountValue(digits);

  // the old app decrypts the sender card on step 1 and the receiver card on entering step 2
  const prepare = useCallback(async () => {
    if (!profile || !fromCard || !p.receiverCardRef || !p.receiverCustId) {
      setPrepError('Card details are not available.');
      setPrep('error');
      return;
    }
    setPrepError(null);
    try {
      setPrep('sender');
      const from = await clearPanFor({ custId: String(profile.cust_id), cardRefNum: fromCard.card_ref_num, mobile: myMobile });
      setPrep('receiver');
      const to = await clearPanFor({ custId: p.receiverCustId, cardRefNum: p.receiverCardRef, mobile: myMobile });
      setPans({ from, to });
      setPrep('ready');
    } catch (e: any) {
      setPrepError(e?.message || 'The card details could not be prepared.');
      setPrep('error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.cust_id, fromCard?.card_ref_num, p.receiverCardRef, p.receiverCustId, myMobile]);

  useEffect(() => {
    prepare();
  }, [prepare]);

  const send = async (pin: string) => {
    setPinOpen(false);
    if (!profile || !fromCard || !pans) return;
    setSending(true);
    try {
      const r = await cardToCard({ profile, fromCard, fromPan: pans.from, toPan: pans.to, amountCents: Math.round(amount * 100), pin });
      setResult({ ...r, amount });
      // loyalty XP for a transfer the switch approved (never blocks the receipt)
      if (r.ok) awardXp({ transactionId: r.txn?.req_id || r.txn?.rrn, amount, currency: 'USD', paymentType: 'transfer', merchantName: r.toName || p.receiverName });
    } catch (e: any) {
      setResult({ ok: false, message: e?.message || 'Transaction failed. Please try again.', amount });
    } finally {
      setSending(false);
    }
  };

  const backHome = () => {
    setResult(null);
    dispatch(loadSemProfile());
    navigation.navigate('Tabs', { screen: 'Home' } as any);
  };

  const union = String(p.receiverBin || '').startsWith('622964');

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>Transfer Money</Text>
        <View style={styles.back} />
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Text style={styles.balance}>Balance : {money(walletBalance(fromCard?.wallet_info), ccy)}</Text>

        <View style={[styles.card, shadow.card]}>
          <View style={styles.sectionRow}>
            <Text style={styles.section}>Sender Details</Text>
            {ownCards.length > 1 ? (
              <TouchableOpacity onPress={() => setPickOpen(true)} hitSlop={8} accessibilityRole="button">
                <Text style={styles.change}>Change card</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <Text style={styles.name}>{senderName || '—'}</Text>
          <View style={styles.cardRow}>
            <Image source={brandLogos.unionClean} style={styles.logo} resizeMode="contain" />
            <Text style={styles.mask}>{fromCard?.mask_card_num || '—'}</Text>
          </View>

          <View style={styles.divider} />

          <Text style={styles.section}>Receiver Details</Text>
          <Text style={styles.name}>{p.receiverName || '—'}</Text>
          <View style={styles.cardRow}>
            {union ? (
              <Image source={brandLogos.unionClean} style={styles.logo} resizeMode="contain" />
            ) : (
              <View style={styles.logoBox}>
                <Icon name="card" size={18} color={colors.primary} />
              </View>
            )}
            <Text style={styles.mask}>{p.receiverMask || '—'}</Text>
          </View>
        </View>

        {prep === 'ready' ? (
          <>
            <Text style={styles.section}>Amount</Text>
            <AmountInput digits={digits} onChange={setDigits} autoFocus style={styles.amount} />
            <PrimaryButton title="Send Money" variant="signup" disabled={amount <= 0 || sending} loading={sending} onPress={() => setPinOpen(true)} style={{ marginTop: spacing.xl }} />
          </>
        ) : prep === 'error' ? (
          <View style={styles.prep}>
            <Text style={styles.err}>{prepError}</Text>
            <TouchableOpacity style={styles.retry} onPress={prepare} accessibilityRole="button">
              <Text style={styles.retryText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.prep}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.prepText}>{prep === 'sender' ? 'Preparing sender card details...\nPlease wait.' : 'Preparing receiver card details...\nPlease wait.'}</Text>
          </View>
        )}
      </ScrollView>

      {/* the sender's own cards (legacy "Sender Details" tap → CardsActivity): pick which one pays */}
      <Modal visible={pickOpen} transparent animationType="fade" onRequestClose={() => setPickOpen(false)}>
        <View style={styles.dim}>
          <View style={styles.dialog}>
            <Text style={styles.dTitle}>Pay from</Text>
            <ScrollView style={{ maxHeight: 360, marginTop: spacing.m }}>
              {ownCards.map(c => {
                const sel = c.card_ref_num === fromCard?.card_ref_num;
                const off = isInactive(c);
                return (
                  <TouchableOpacity
                    key={c.card_ref_num || c.mask_card_num}
                    style={[styles.pickRow, sel && styles.pickRowOn, off && { opacity: 0.45 }]}
                    disabled={off}
                    onPress={() => {
                      setPickOpen(false);
                      if (!sel) {
                        setDigits('');
                        setFromCard(c);
                      }
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: sel, disabled: off }}>
                    <View style={[styles.radio, sel && styles.radioOn]}>{sel ? <View style={styles.radioDot} /> : null}</View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.mask} numberOfLines={1}>{c.mask_card_num}</Text>
                      <Text style={styles.pickMeta} numberOfLines={1}>
                        {cardGroup(c.bin)} · {money(walletBalance(c.wallet_info), walletCurrency(c.wallet_info) || 'USD')}
                        {off ? ' · Inactive' : ''}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TouchableOpacity style={[styles.btn, styles.ghost, { marginTop: spacing.base }]} onPress={() => setPickOpen(false)} accessibilityRole="button">
              <Text style={[styles.btnText, { color: NAVY }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <TransactionPinPrompt visible={pinOpen} title={`Paid to ${p.receiverName || ''}`.trim()} onCancel={() => setPinOpen(false)} onConfirm={send} />

      {/* sending overlay (old: "Sending money securely...") */}
      <Modal visible={sending} transparent animationType="fade">
        <View style={styles.dim}>
          <View style={styles.dialog}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.prepText}>Sending money securely...{'\n'}Please wait.</Text>
          </View>
        </View>
      </Modal>

      {/* receipt — the client's design (PaymentReceipt), data as the old layout_payment */}
      <PaymentReceipt
        visible={!!result}
        ok={!!result?.ok}
        message={result?.message}
        name={String(result?.toName || p.receiverName || '').replace(/\s+/g, ' ').trim()}
        rows={[
          ['Transaction No', orNA(result?.txn?.req_id)],
          ['Transaction Time', receiptTime(result?.txn?.local_time)],
          ['Transaction Date', receiptDate(result?.txn?.local_date, 'dmy')],
          ['Currency', 'USD'],
          ['Sender Name', orNA(senderName)],
          ['Transaction Type', orNA(result?.txn?.txn_type)],
          ['Card No', orNA(result?.cardNum || fromCard?.mask_card_num)],
          ['Voucher No', 'NA'],
          ['Trade Reference No', orNA(result?.txn?.rrn)],
          ['Tracing No', orNA(result?.txn?.stan)],
          ['Amount', formatAmount(digits)],
        ]}
        cardMask={String(result?.cardNum || fromCard?.mask_card_num || '')}
        shareText={`${result?.ok ? 'Sent' : 'Transfer failed'} · USD ${formatAmount(digits)} to ${p.receiverName}${result?.txn?.req_id ? ` · Txn ${result.txn.req_id}` : ''}${result?.txn?.rrn ? ` · Ref ${result.txn.rrn}` : ''}`}
        onDone={backHome}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '800', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  balance: { fontSize: 14, fontWeight: '800', color: NAVY, textAlign: 'right' },
  card: { backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.base, marginTop: spacing.m },
  section: { fontSize: 12.5, fontWeight: '700', color: colors.textSecondary, marginTop: spacing.base, marginBottom: 4 },
  sectionRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  change: { fontSize: 12.5, fontWeight: '700', color: colors.primary, marginTop: spacing.base, marginBottom: 4 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m, paddingHorizontal: spacing.s, borderRadius: radii.lg },
  pickRowOn: { backgroundColor: colors.surfaceSelected },
  pickMeta: { fontSize: 11.5, color: colors.textSecondary, marginTop: 2 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.borderSubtle, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: colors.primary },
  name: { fontSize: 16, fontWeight: '800', color: NAVY },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, marginTop: spacing.s },
  logo: { width: 36, height: 24 },
  logoBox: { width: 36, height: 24, borderRadius: 6, backgroundColor: '#E3EEFF', alignItems: 'center', justifyContent: 'center' },
  mask: { fontSize: 14, fontWeight: '700', color: colors.textPrimary, letterSpacing: 1 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.borderSubtle, marginTop: spacing.base },
  amount: { marginTop: spacing.s },
  prep: { alignItems: 'center', paddingVertical: spacing.huge, gap: spacing.s },
  prepText: { fontSize: 12.5, color: colors.textSecondary, textAlign: 'center', lineHeight: 18, marginTop: spacing.s },
  err: { fontSize: 13, color: colors.error, textAlign: 'center', marginTop: spacing.s, lineHeight: 18 },
  retry: { marginTop: spacing.base, paddingHorizontal: 20, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  retryText: { color: '#fff', fontWeight: '700' },
  dim: { flex: 1, backgroundColor: 'rgba(10,30,90,0.45)', alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  dialog: { width: '100%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl, alignItems: 'stretch' },
  mark: { alignSelf: 'center', width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.m },
  dTitle: { fontSize: 17, fontWeight: '800', color: NAVY, textAlign: 'center' },
  paidTo: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.s },
  big: { fontSize: 24, fontWeight: '800', color: NAVY, textAlign: 'center', marginTop: spacing.xs },
  rows: { marginTop: spacing.base, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSubtle },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.m, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderSubtle },
  k: { fontSize: 12.5, color: colors.textSecondary },
  v: { fontSize: 12.5, fontWeight: '700', color: colors.textPrimary, flexShrink: 1, textAlign: 'right' },
  row: { flexDirection: 'row', gap: spacing.m, marginTop: spacing.xl },
  btn: { flex: 1, height: 48, borderRadius: radii.cta, alignItems: 'center', justifyContent: 'center' },
  ghost: { backgroundColor: colors.surfaceSelected },
  solid: { backgroundColor: colors.primary },
  btnText: { fontSize: 15, fontWeight: '700' },
});
