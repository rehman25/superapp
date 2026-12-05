// screens/app/TransferAmountScreen.tsx — Transfer, step 2 + confirm (portal /transfer: amount,
// optional description, Review & Confirm → POST /transfer { to, amount, description } →
// "Transfer successful! New balance …"). Amount entry keeps the ATM-style input of the design.

import React, { useState } from 'react';
import { Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import AmountInput, { amountValue, formatAmount } from '../../components/AmountInput';
import PrimaryButton from '../../components/PrimaryButton';
import { ProcessingDialog } from '../../components/ResultDialog';
import StepUpSheet from '../../components/StepUpSheet';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { balanceSummary, loadSession, money } from '../../store/sessionSlice';
import { longDate } from '../../data/transfer';
import { portal } from '../../services/portalApi';
import type { AppStackParamList } from '../../navigation/types';
import { awardXp } from '../../services/loyalty';
import { showAlert } from '../../components/AppModal';
import SamilgoTransferScreen from './SamilgoTransferScreen';

type Props = NativeStackScreenProps<AppStackParamList, 'TransferAmount'>;

/** Samilgo session: the old app's "Transfer Money" (amount → transaction PIN → mapp_card_cardtocard → receipt). */
export default function TransferAmountScreen(props: Props) {
  const semOnly = useAppSelector(s => s.auth.semOnly);
  return semOnly ? <SamilgoTransferScreen {...props} /> : <BaasTransferAmountScreen {...props} />;
}

function BaasTransferAmountScreen({ navigation, route }: Props) {
  const { receiverName, receiverMobile, verified } = route.params;
  const dispatch = useAppDispatch();
  const { accounts, user } = useAppSelector(s => s.session);
  const summary = balanceSummary(accounts);
  const [digits, setDigits] = useState('');
  const [note, setNote] = useState('');
  const [review, setReview] = useState(false);
  const [otp, setOtp] = useState(false);
  const [busy, setBusy] = useState(false);
  const amount = amountValue(digits);
  const ok = amount > 0;

  const to = receiverMobile || receiverName;

  /** Step 4 of the Transaction Flows guide — sends the transfer OTP. */
  async function requestOtp(): Promise<string> {
    const r: any = await portal.transferRequestOtp(to, amount, note.trim() || undefined);
    if (r?.otp_sent === false) throw new Error(r?.error || 'Could not send the code.');
    return r?.message || 'Enter the code we sent you to confirm this transfer.';
  }

  /** Step 5 — the confirm call verifies the OTP *and* moves the money, so its result is kept
   *  here for the receipt instead of calling /transfer again. */
  const confirmed = React.useRef<any>(null);
  async function confirmOtp(code: string) {
    const r: any = await portal.transferConfirm(code, to, amount, note.trim() || undefined);
    if (r?.success === false) throw new Error(r?.error || 'That code did not work.');
    confirmed.current = r;
  }

  async function send() {
    setOtp(false);
    setBusy(true);
    try {
      // the confirm call already transferred; fall back to /transfer only if it gave us nothing
      const r: any = confirmed.current ?? (await portal.transfer(to, amount, note.trim() || undefined));
      confirmed.current = null;
      setBusy(false);
      if (r?.success === false) throw new Error(r?.error || 'Transfer failed');
      // loyalty XP only once the transfer succeeded (Moe's loyalty/award)
      awardXp({ transactionId: r?.transaction_id || r?.transaction?.id || r?.reference || r?.id, amount, currency: summary.currency, paymentType: 'transfer', merchantName: receiverName });
      dispatch(loadSession());
      navigation.replace('TransferReceipt', {
        digits,
        recipient: receiverName,
        detail: receiverMobile,
        transactionId: r.reference || r.transaction_id || r.id || '—',
        date: longDate(),
        notes: r.new_balance != null ? `New balance ${money(r.new_balance, summary.currency)}` : note.trim() || undefined,
      });
    } catch (e: any) {
      setBusy(false);
      showAlert('Transfer', e?.message || 'Transfer failed');
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <View style={{ alignItems: 'center' }}>
          <Text style={styles.barTitle}>Transfer Money</Text>
          <Text style={styles.barSub}>Balance : {money(summary.available, summary.currency)}</Text>
        </View>
        <View style={{ width: 44 }} />
      </View>

      <View style={styles.center}>
        <View style={styles.toRow}>
          <Text style={styles.to}>To {receiverName}</Text>
          {verified ? (
            <View style={styles.verified}>
              <Icon name="check" size={11} color={colors.success} strokeWidth={3} />
              <Text style={styles.verifiedText}>Verified</Text>
            </View>
          ) : null}
        </View>
        <AmountInput digits={digits} onChange={setDigits} autoFocus style={styles.amount} />
        <View style={styles.noteRow}>
          <Icon name="doc" size={16} color={colors.textIconGrey} />
          <TextInput value={note} onChangeText={setNote} placeholder="Description (optional)" placeholderTextColor={colors.textHint} style={styles.note} />
        </View>
      </View>

      <View style={styles.footer}>
        <PrimaryButton title="Send Money" variant="signup" disabled={!ok} onPress={() => setReview(true)} />
      </View>

      {/* Review & Confirm */}
      <Modal visible={review} transparent animationType="slide" onRequestClose={() => setReview(false)}>
        <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={() => setReview(false)} />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Review & Confirm</Text>
          <Row k="Recipient" v={receiverName} />
          {receiverMobile && receiverMobile !== receiverName ? <Row k="Send to" v={receiverMobile} /> : null}
          <Row k="Amount" v={`$ ${formatAmount(digits)}`} />
          <Row k="Fee" v="$ 0.00" />
          {note.trim() ? <Row k="Description" v={note.trim()} /> : null}
          <PrimaryButton
            title="Confirm Transfer"
            variant="signup"
            onPress={() => {
              setReview(false);
              setOtp(true);
            }}
            style={{ marginTop: spacing.xl }}
          />
        </View>
      </Modal>

      <StepUpSheet
        visible={otp}
        phone={user?.phone}
        title={`Confirm transfer to ${receiverName}`}
        amount={`$ ${formatAmount(digits)}`}
        send={requestOtp}
        verify={confirmOtp}
        onCancel={() => setOtp(false)}
        onVerified={send}
      />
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
  barSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl },
  toRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginBottom: spacing.s },
  to: { fontSize: 13, color: colors.textSecondary },
  verified: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: colors.surfaceSelected, borderRadius: radii.chip, paddingHorizontal: spacing.s, paddingVertical: 2 },
  verifiedText: { fontSize: 11, fontWeight: '700', color: colors.success },
  amount: { fontSize: 40, fontWeight: '700', color: colors.textBlack, textAlign: 'center', minWidth: 200 },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: spacing.xl, borderRadius: radii.chip, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.base, height: 44, minWidth: 240 },
  note: { flex: 1, fontSize: 14, color: colors.textInput, padding: 0 },
  footer: { padding: spacing.base },
  scrim: { flex: 1, backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, padding: spacing.xl, paddingBottom: spacing.giant },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.m },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.ms, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  rowKey: { color: colors.textSecondary, fontSize: 13 },
  rowVal: { color: colors.textPrimary, fontSize: 13, fontWeight: '600', maxWidth: '60%', textAlign: 'right' },
});
