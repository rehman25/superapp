// screens/app/SamilgoMerchantPayScreen.tsx — the old Kotlin app's "Pay to Merchant" (PurchaseFragment +
// TipsFragmentBottom + CommonPinDialogFragment + layout_payment), for a Samilgo (Mobile PIN) session.
// User 2026-10-06: *"Scan merchant QR & pay … yeh wala point karo"*.
//
// Old screen, kept as-is in structure: merchant name · city · "MID: …" · "TID: …" (from analyze_qrc_data's
// `fields`; the NONUPI inquiry's trxInfo overrides name / currency / MCC) · "<CCY> : " amount — locked when the
// QR carries one, typed otherwise · "Pay Now" (min "The minimum amount is USD 1.00") → tip sheet ("Paid Amount",
// 10 / 15 / 20 %, "Final Amount: $…", Pay) → "Paid to <merchant>" 4-digit transaction PIN → the default card's
// clear PAN (`decrypt_cms_card_num`) → ISO-0 PIN block → by QR kind:
//   UPI · EMV          → umps_mpqrc_payment_emv
//   URL · NONUPI       → umps_mpqrc_payment_url (with the inquiry's txnID / trxCurrency / qrcUseCase)
//   AP  · EMV · STATIC → mapp_card_purchase (ISO 0100 / 000000, fld41 TID, fld42 MID, fld18 MCC)
// → receipt. Money comes from the server's default card, like the old app (it re-reads it with cust_enq
// right before the PIN; here it is the enquiry already in the session).
//
// Honest states: "Payment Successful" only on `responseCode "00"` / a zero `resp_code`; anything else is "Failed"
// with the switch's own words. Every call here is a real payment on production Samilgo — the user drives it.

import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import AmountInput, { amountValue } from '../../components/AmountInput';
import PrimaryButton from '../../components/PrimaryButton';
import TransactionPinPrompt from '../../components/TransactionPinPrompt';
import MerchantReceipt from '../../components/MerchantReceipt';
import { shadow } from '../../components/ui';
import { showToast } from '../../components/AppModal';
import { colors, radii, spacing } from '../../theme';
import { brandLogos } from '../../assets/home';
import { useAppDispatch, useAppSelector } from '../../store';
import { loadSemProfile } from '../../store/authSlice';
import { money } from '../../store/sessionSlice';
import { clearPan } from '../../services/cards';
import { merchantInfo, MerchantPayResult, payAppoMerchant, payEmv, payNonUpi } from '../../services/merchantPay';
import { awardXp } from '../../services/loyalty';
import { defaultCard, walletBalance, walletCurrency } from '../../services/superapp';
import type { AppStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AppStackParamList, 'MerchantPay'>;

const NAVY = '#0A1E5A';
const TIPS = [0.1, 0.15, 0.2];

export default function SamilgoMerchantPayScreen({ navigation, route }: Props) {
  const dispatch = useAppDispatch();
  const profile = useAppSelector(s => s.auth.profile);
  const { scanText, qr } = route.params;
  const m = useMemo(() => merchantInfo(qr), [qr]);
  const card = defaultCard(profile);
  const senderName = String(profile?.cust_name || '').replace(/\s+/g, ' ').trim();
  const qrCcy = walletCurrency({ wallet_currency: m.currency } as any) || 'USD';
  const cardCcy = walletCurrency(card?.wallet_info) || 'USD';

  // old: a QR amount locks the field; otherwise the customer types it (ATM-style, digits are cents)
  const fixed = useMemo(() => {
    const n = Number(m.amount);
    return m.amount && Number.isFinite(n) ? n : null;
  }, [m.amount]);
  const [digits, setDigits] = useState('');
  const base = fixed ?? amountValue(digits);

  const [tipOpen, setTipOpen] = useState(false);
  const [tipRate, setTipRate] = useState(0);
  const [pinOpen, setPinOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<MerchantPayResult | null>(null);
  const [paid, setPaid] = useState<{ total: string; tip: number }>({ total: '0.00', tip: 0 });

  const tip = base * tipRate;
  const total = Number((base + tip).toFixed(2));

  const payNow = () => {
    if (!(base > 0)) return showToast('Please enter amount');
    if (base < 1) return showToast('The minimum amount is USD 1.00');
    setTipRate(0);
    setTipOpen(true);
  };

  const confirmTip = () => {
    setTipOpen(false);
    if (!card) return showToast('No default card found');
    setPinOpen(true);
  };

  const pay = async (pin: string) => {
    setPinOpen(false);
    if (!profile || !card) return;
    const amount = total.toFixed(2);
    setPaid({ total: amount, tip: Number(tip.toFixed(2)) });
    let r: MerchantPayResult;
    try {
      setBusy('Verifying your card, please wait...');
      const pan = await clearPan(profile, card);
      setBusy('Your payment to the merchant is being processed...');
      if (qr.kind === 'emv') r = await payEmv({ profile, pan, scanText, amount, pin });
      else if (qr.kind === 'nonupi') r = await payNonUpi({ profile, pan, scanText, amount, merchant: m, trxInfo: qr.trxInfo || {}, pin });
      else r = await payAppoMerchant({ profile, card, pan, amount, merchant: m, pin });
    } catch (e: any) {
      r = { ok: false, message: e?.message || 'Payment failed' };
    } finally {
      setBusy(null);
    }
    setResult(r);
    if (r.ok) {
      awardXp({
        transactionId: r.msgInfo?.msgID || r.txnInfo?.req_id || r.trxInfo?.retrievalReferenceNumber,
        amount,
        currency: cardCcy,
        paymentType: 'qr_payment',
        merchantName: r.trxInfo?.merchantName || m.name,
      });
    }
  };

  const done = () => {
    setResult(null);
    dispatch(loadSemProfile());
    navigation.navigate('Tabs', { screen: 'Home' } as any);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>Pay to Merchant</Text>
        <View style={styles.back} />
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={[styles.card, shadow.card]}>
          <View style={styles.storeIcon}>
            <Icon name="bag" size={24} color={colors.primary} />
          </View>
          <Text style={styles.mName}>{m.name}</Text>
          <Text style={styles.mCity}>{m.city}</Text>
          <View style={styles.ids}>
            <Text style={styles.id}>MID: {m.mid}</Text>
            <Text style={styles.id}>TID: {m.tid}</Text>
          </View>
        </View>

        <Text style={styles.section}>From</Text>
        <View style={[styles.card, shadow.card, styles.fromRow]}>
          <Image source={brandLogos.unionClean} style={styles.logo} resizeMode="contain" />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.mask} numberOfLines={1}>{card?.mask_card_num || 'No default card'}</Text>
            {card ? <Text style={styles.meta}>Balance : {money(walletBalance(card.wallet_info), cardCcy)}</Text> : null}
          </View>
        </View>

        <Text style={styles.section}>Amount ({qrCcy})</Text>
        {fixed != null ? (
          <View style={[styles.card, shadow.card]}>
            <Text style={styles.fixed}>
              {qrCcy} : {fixed.toFixed(2)}
            </Text>
            <Text style={styles.meta}>Amount set by the merchant</Text>
          </View>
        ) : (
          <AmountInput digits={digits} onChange={setDigits} autoFocus style={{ marginTop: spacing.xs }} />
        )}

        <PrimaryButton title="Pay Now" variant="signup" disabled={!(base > 0) || !!busy} onPress={payNow} style={{ marginTop: spacing.xl }} />
      </ScrollView>

      {/* old TipsFragmentBottom */}
      <Modal visible={tipOpen} transparent animationType="slide" onRequestClose={() => setTipOpen(false)}>
        <Pressable style={styles.sheetDim} onPress={() => setTipOpen(false)} />
        <View style={styles.sheet}>
          <View style={styles.grab} />
          <Text style={styles.sheetTitle}>Add a tip?</Text>
          <Text style={styles.meta}>Paid Amount: {base.toFixed(2)}</Text>
          <View style={styles.tips}>
            {TIPS.map(t => {
              const on = tipRate === t;
              return (
                <TouchableOpacity
                  key={t}
                  style={[styles.tip, on && styles.tipOn]}
                  onPress={() => setTipRate(on ? 0 : t)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}>
                  <Text style={[styles.tipText, on && { color: '#fff' }]}>{Math.round(t * 100)}%</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.final}>Final Amount: ${total.toFixed(2)}</Text>
          <PrimaryButton title="Pay" variant="signup" onPress={confirmTip} style={{ marginTop: spacing.base }} />
        </View>
      </Modal>

      <TransactionPinPrompt visible={pinOpen} title={m.name !== 'NA' ? `Paid to ${m.name}` : 'Paid to Merchant'} onCancel={() => setPinOpen(false)} onConfirm={pay} />

      <Modal visible={!!busy} transparent animationType="fade">
        <View style={styles.dim}>
          <View style={styles.dialog}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.busyText}>{busy}</Text>
          </View>
        </View>
      </Modal>

      <MerchantReceipt
        result={result}
        merchantName={result?.trxInfo?.merchantName || m.name}
        merchantId={m.mid}
        terminalId={m.tid}
        senderName={senderName}
        maskedCard={card?.mask_card_num || ''}
        total={paid.total}
        tip={paid.tip}
        currency={cardCcy}
        onDone={done}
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
  card: { backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.base },
  storeIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#E3EEFF', alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  mName: { fontSize: 18, fontWeight: '800', color: NAVY, textAlign: 'center', marginTop: spacing.m },
  mCity: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginTop: 2 },
  ids: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xl, marginTop: spacing.m },
  id: { fontSize: 12.5, fontWeight: '700', color: colors.textPrimary },
  section: { fontSize: 12.5, fontWeight: '700', color: colors.textSecondary, marginTop: spacing.xl, marginBottom: spacing.s },
  fromRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  logo: { width: 40, height: 26 },
  mask: { fontSize: 14, fontWeight: '700', color: colors.textPrimary, letterSpacing: 1 },
  meta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  fixed: { fontSize: 24, fontWeight: '800', color: NAVY },
  sheetDim: { flex: 1, backgroundColor: 'rgba(10,30,90,0.45)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, padding: spacing.xl, paddingBottom: spacing.xxl },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderSubtle, marginBottom: spacing.base },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: NAVY, marginBottom: spacing.xs },
  tips: { flexDirection: 'row', gap: spacing.m, marginTop: spacing.base },
  tip: { flex: 1, height: 48, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderSubtle, alignItems: 'center', justifyContent: 'center' },
  tipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  tipText: { fontSize: 15, fontWeight: '700', color: NAVY },
  final: { fontSize: 16, fontWeight: '800', color: NAVY, marginTop: spacing.base },
  dim: { flex: 1, backgroundColor: 'rgba(10,30,90,0.45)', alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  dialog: { width: '100%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl, alignItems: 'center' },
  busyText: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', lineHeight: 18, marginTop: spacing.m },
});
