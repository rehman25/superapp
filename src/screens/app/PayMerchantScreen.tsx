// screens/app/PayMerchantScreen.tsx — Scan & Pay, step 2: the merchant / recipient read from
// the QR (POST /appo-qr/parse + /validate, EMV tags parsed on the device as the fallback),
// amount (preset from the QR when it carries one), pay from the wallet → qrPay()
// (POST /appo-qr/pay, or POST /transfer to the AppO user in a p2p QR) → receipt.

import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import AmountInput, { amountValue, formatAmount } from '../../components/AmountInput';
import { ProcessingDialog } from '../../components/ResultDialog';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { balanceSummary, loadSession, maskAccount, money } from '../../store/sessionSlice';
import { portal, qrPay } from '../../services/portalApi';
import { awardXp } from '../../services/loyalty';
import type { AppStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';

type Props = NativeStackScreenProps<AppStackParamList, 'PayMerchant'>;

function toDigits(preset?: string): string {
  const n = parseFloat(preset || '');
  if (!n || n <= 0) return '';
  return String(Math.round(n * 100));
}

interface AppliedCoupon {
  code: string;
  discount: number;
  final: number;
}

/** Discount for a validated coupon: the server's figure, else the coupon's own % / fixed value. */
function couponDiscount(r: any, amount: number): number {
  const server = Number(r?.discount);
  if (Number.isFinite(server) && server > 0) return Math.min(server, amount);
  const c = r?.coupon || {};
  const value = Number(c.value ?? c.discount_value ?? 0);
  const type = String(c.type || c.discount_type || c.offer_type || '').toLowerCase();
  if (!value) return 0;
  const d = type.includes('fixed') || type.includes('amount') ? value : (amount * value) / 100;
  return Math.min(Math.round(d * 100) / 100, amount);
}

export default function PayMerchantScreen({ navigation, route }: Props) {
  const { payload, merchantName, city, mid, tid, presetAmount } = route.params;
  const dispatch = useAppDispatch();
  const { accounts, user } = useAppSelector(s => s.session);
  const summary = balanceSummary(accounts);
  const account = accounts[0];
  const [digits, setDigits] = useState(toDigits(presetAmount));
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const amount = amountValue(digits);
  const fixed = useMemo(() => !!toDigits(presetAmount), [presetAmount]);

  // coupon (Promotions spec 4.2: validate in real time, show discount + final price)
  const [couponCode, setCouponCode] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState('');
  const [coupon, setCoupon] = useState<AppliedCoupon | null>(null);
  const payAmount = coupon ? coupon.final : amount;
  const ok = amount > 0 && payAmount <= summary.available;

  async function applyCoupon() {
    const code = couponCode.trim().toUpperCase();
    if (!code || amount <= 0) return;
    setCouponBusy(true);
    setCouponError('');
    try {
      const r: any = await portal.promotions.validateCoupon(code, amount);
      if (r?.valid === false) throw new Error(r.error || 'This coupon is not valid');
      const discount = couponDiscount(r, amount);
      const serverFinal = Number(r?.final_amount);
      const final = Number.isFinite(serverFinal) && serverFinal >= 0 ? serverFinal : Math.max(0, Math.round((amount - discount) * 100) / 100);
      setCoupon({ code, discount, final });
    } catch (e: any) {
      setCoupon(null);
      setCouponError(e?.message || 'This coupon is not valid');
    } finally {
      setCouponBusy(false);
    }
  }

  function clearCoupon() {
    setCoupon(null);
    setCouponError('');
  }

  async function pay() {
    setConfirm(false);
    setBusy(true);
    try {
      const note = coupon ? `QR payment to ${merchantName} (coupon ${coupon.code})` : `QR payment to ${merchantName}`;
      const r: any = await qrPay(payload, payAmount, note);
      if (r && r.success === false) throw new Error(r.error || 'Payment failed');
      // loyalty XP only for a payment that went through (Moe's loyalty/award)
      awardXp({ transactionId: r?.transaction_id || r?.transaction?.id || r?.reference || r?.id, amount: payAmount, currency: summary.currency, paymentType: 'qr_payment', merchantName });
      // Loyalty points only after the payment actually went through (Promotions spec 4.2).
      let pointsEarned: number | undefined;
      if (mid && user?.id) {
        try {
          const l: any = await portal.promotions.earnLoyalty({ merchant_id: mid, amount: payAmount, user_id: user.id });
          const pts = Number(l?.points);
          if (Number.isFinite(pts) && pts > 0) pointsEarned = pts;
        } catch {
          /* points are the backend's call; the payment itself succeeded */
        }
      }
      setBusy(false);
      dispatch(loadSession());
      navigation.replace('PayReceipt', {
        amount: payAmount,
        merchantName,
        mid,
        tid,
        cardNumber: account ? `AppO wallet ${maskAccount(account.account_number)}` : 'AppO wallet',
        couponCode: coupon?.code,
        discount: coupon?.discount,
        pointsEarned,
      });
    } catch (e: any) {
      setBusy(false);
      showAlert('Payment failed', e?.message || 'Payment failed');
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>Pay</Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.merchant}>
          <View style={styles.merchantIcon}>
            <Icon name="hotel" size={22} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.merchantName}>{merchantName}</Text>
            <Text style={styles.merchantMeta}>
              {[city, mid ? `MID ${mid}` : null, tid ? `TID ${tid}` : null].filter(Boolean).join(' · ') || 'AppO QR'}
            </Text>
          </View>
          <View style={styles.verified}>
            <Icon name="check" size={12} color={colors.success} />
            <Text style={styles.verifiedText}>QR verified</Text>
          </View>
        </View>

        <View style={styles.amountBox}>
          <Text style={styles.amountLabel}>{fixed ? 'Amount to pay' : 'Enter amount'}</Text>
          {fixed ? <Text style={styles.amountFixed}>$ {formatAmount(digits)}</Text> : <AmountInput digits={digits} onChange={setDigits} autoFocus style={styles.amount} />}
          {payAmount > summary.available ? <Text style={styles.err}>Insufficient balance</Text> : null}
        </View>

        <Text style={styles.label}>Have a coupon?</Text>
        {coupon ? (
          <View style={styles.couponApplied}>
            <View style={styles.merchantIcon}>
              <Icon name="check" size={18} color={colors.success} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.fromName}>{coupon.code}</Text>
              <Text style={styles.merchantMeta}>
                Discount −$ {coupon.discount.toFixed(2)} · You pay $ {coupon.final.toFixed(2)}
              </Text>
            </View>
            <TouchableOpacity onPress={clearCoupon} hitSlop={8}>
              <Text style={styles.couponRemove}>Remove</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.couponRow}>
            <TextInput
              style={styles.couponInput}
              value={couponCode}
              onChangeText={t => {
                setCouponCode(t);
                if (couponError) setCouponError('');
              }}
              placeholder="Coupon code"
              placeholderTextColor={colors.textHint}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={applyCoupon}
            />
            <TouchableOpacity style={[styles.couponBtn, (!couponCode.trim() || amount <= 0) && styles.couponBtnOff]} disabled={couponBusy || !couponCode.trim() || amount <= 0} onPress={applyCoupon}>
              {couponBusy ? <ActivityIndicator size="small" color={colors.onPrimary} /> : <Text style={styles.couponBtnText}>Apply</Text>}
            </TouchableOpacity>
          </View>
        )}
        {couponError ? <Text style={styles.err}>{couponError}</Text> : null}

        <Text style={[styles.label, { marginTop: spacing.base }]}>Pay from</Text>
        <View style={styles.from}>
          <View style={styles.merchantIcon}>
            <Icon name="wallet" size={20} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.fromName}>AppO Wallet {account ? maskAccount(account.account_number) : ''}</Text>
            <Text style={styles.merchantMeta}>Available {money(summary.available, summary.currency)}</Text>
          </View>
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <PrimaryButton title={amount > 0 ? `Pay $ ${payAmount.toFixed(2)}` : 'Pay'} variant="signup" disabled={!ok} onPress={() => setConfirm(true)} />
      </View>

      <Modal visible={confirm} transparent animationType="slide" onRequestClose={() => setConfirm(false)}>
        <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={() => setConfirm(false)} />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Confirm payment</Text>
          <Row k="To" v={merchantName} />
          <Row k="Amount" v={`$ ${formatAmount(digits)}`} />
          {coupon ? <Row k={`Coupon ${coupon.code}`} v={`− $ ${coupon.discount.toFixed(2)}`} /> : null}
          {coupon ? <Row k="You pay" v={`$ ${coupon.final.toFixed(2)}`} /> : null}
          <Row k="From" v="AppO Wallet" />
          <PrimaryButton title="Confirm & Pay" variant="signup" onPress={pay} style={{ marginTop: spacing.xl }} />
        </View>
      </Modal>
      <ProcessingDialog visible={busy} message="Your transaction is being processed" />
    </SafeAreaView>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowKey}>{k}</Text>
      <Text style={styles.rowVal} numberOfLines={1}>
        {v}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 70, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  merchant: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surfaceMuted, borderRadius: radii.xl, padding: spacing.base },
  merchantIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  merchantName: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  merchantMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  verified: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#E7F7EF', borderRadius: radii.chip, paddingHorizontal: 8, paddingVertical: 4 },
  verifiedText: { fontSize: 10, fontWeight: '700', color: colors.success },
  amountBox: { alignItems: 'center', paddingVertical: spacing.giant },
  amountLabel: { fontSize: 13, color: colors.textSecondary, marginBottom: spacing.s },
  amount: { fontSize: 40, fontWeight: '700', color: colors.textBlack, textAlign: 'center', minWidth: 200 },
  amountFixed: { fontSize: 40, fontWeight: '700', color: colors.textBlack },
  err: { color: colors.error, fontSize: 12, marginTop: spacing.s },
  label: { fontSize: 13, color: colors.textSecondary, fontWeight: '600', marginBottom: spacing.s },
  from: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surfaceMuted, borderRadius: radii.xl, padding: spacing.base },
  fromName: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  couponRow: { flexDirection: 'row', gap: spacing.s },
  couponInput: { flex: 1, height: 48, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderSubtle, backgroundColor: colors.surface, paddingHorizontal: spacing.m, fontSize: 14, color: colors.textPrimary },
  couponBtn: { height: 48, paddingHorizontal: spacing.xl, borderRadius: radii.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', minWidth: 84 },
  couponBtnOff: { opacity: 0.45 },
  couponBtnText: { color: colors.onPrimary, fontSize: 14, fontWeight: '700' },
  couponApplied: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: '#E7F7EF', borderRadius: radii.xl, padding: spacing.base },
  couponRemove: { fontSize: 12.5, fontWeight: '700', color: colors.error },
  footer: { padding: spacing.base },
  scrim: { flex: 1, backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, padding: spacing.xl, paddingBottom: spacing.giant },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.m },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.ms, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  rowKey: { color: colors.textSecondary, fontSize: 13 },
  rowVal: { color: colors.textPrimary, fontSize: 13, fontWeight: '600', maxWidth: '60%', textAlign: 'right' },
});
