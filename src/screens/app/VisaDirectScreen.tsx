// screens/app/VisaDirectScreen.tsx — portal "Visa Direct" (/visa-direct): load money to the
// wallet from any Visa card. Card number + expiry + CVV + cardholder first/last name →
// POST /visa/eligibility/check → amount (1–500) → POST /visa/aft/payin { sender*, recipient*,
// amount, currency } → success (reference + new balance). Card can be remembered on the device.

import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import BankCard from '../../components/BankCard';
import PrimaryButton from '../../components/PrimaryButton';
import StepUpSheet from '../../components/StepUpSheet';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { loadSession, money, num } from '../../store/sessionSlice';
import { portal } from '../../services/portalApi';
import { printReceipt } from '../../utils/receipt';
import { openAppoWhatsApp } from '../../utils/whatsapp';
import type { AppStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AppStackParamList, 'VisaDirect'>;
// v2: only non-sensitive details are kept. `vd_saved_card` (v1) held the full PAN in clear text —
// it is deleted on first run below and never written again.
const SAVED_KEY = 'vd_card_v2';
const LEGACY_SAVED_KEY = 'vd_saved_card';
type Stage = 'landing' | 'card' | 'amount' | 'processing' | 'success' | 'error';

export default function VisaDirectScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const { user, accounts } = useAppSelector(s => s.session);
  const account = accounts[0];
  const walletTotal = accounts.reduce((s, a) => s + num(a.balance), 0);
  const [first, last] = useMemo(() => {
    const p = (user?.full_name || '').trim().split(/\s+/);
    return [p[0] || '', p.slice(1).join(' ') || p[0] || ''];
  }, [user]);

  const [stage, setStage] = useState<Stage>('landing');
  const [number, setNumber] = useState('');
  const [mm, setMm] = useState('');
  const [yy, setYy] = useState('');
  const [cvv, setCvv] = useState('');
  const [fn, setFn] = useState(first);
  const [ln, setLn] = useState(last);
  const [amount, setAmount] = useState('');
  const [currency] = useState('USD');
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [otp, setOtp] = useState(false);
  const [savedLast4, setSavedLast4] = useState('');
  const [saving, setSaving] = useState('');
  const [done, setDone] = useState<{ txn: string; newBalance?: any } | null>(null);

  useEffect(() => {
    // drop the v1 record, which stored the full card number on the device
    AsyncStorage.removeItem(LEGACY_SAVED_KEY).catch(() => {});
    AsyncStorage.getItem(SAVED_KEY)
      .then(v => {
        if (!v) return;
        const c = JSON.parse(v);
        setMm(c.mm || '');
        setYy(c.yy || '');
        setFn(c.fn || first);
        setLn(c.ln || last);
        setSavedLast4(String(c.last4 || ''));
        setRemember(true);
      })
      .catch(() => {});
  }, [first, last]);

  const pan = number.replace(/\D/g, '');
  const expiry = mm && yy ? `${mm}/${yy}` : '';
  const cardOk = pan.length === 16 && !!mm && !!yy && /^\d{3}$/.test(cvv) && !!fn.trim() && !!ln.trim();
  const amt = Number(amount);
  const amountOk = amt >= 1 && amt <= 500;

  async function checkEligibility() {
    setBusy(true);
    setErr('');
    try {
      const r: any = await portal.visaEligibility({ cardNumber: pan, cardExpiry: expiry, amount: amountOk ? amt : 1, currency });
      if (r?.error || r?.eligible === false || r?.success === false) {
        setErr(r?.error || r?.message || 'Card eligibility check failed');
        setStage('error');
      } else setStage('amount');
    } catch (e: any) {
      setErr(e?.message || 'Card eligibility check failed');
      setStage('error');
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    setBusy(true);
    setErr('');
    setStage('processing');
    try {
      const r: any = await portal.visaAftPayIn({
        senderCardNumber: pan,
        senderCardExpiry: expiry,
        senderFirstName: fn.trim(),
        senderLastName: ln.trim(),
        recipientAccountNumber: account?.account_number ?? '',
        recipientFirstName: first,
        recipientLastName: last,
        amount: amt,
        currency,
      });
      if (r?.success) {
        // never the PAN or the CVV — only what is safe to show back on the next visit
        if (remember) {
          await AsyncStorage.setItem(SAVED_KEY, JSON.stringify({ last4: pan.slice(-4), mm, yy, fn: fn.trim(), ln: ln.trim() })).catch(() => {});
        } else {
          await AsyncStorage.removeItem(SAVED_KEY).catch(() => {});
        }
        setDone({ txn: r.reference || r.transactionNumber || r.transaction_id || '—', newBalance: r.new_balance ?? r.newBalance });
        setStage('success');
        dispatch(loadSession());
      } else {
        setErr(r?.error || r?.message || 'Payment failed');
        setStage('error');
      }
    } catch (e: any) {
      setErr(e?.message || 'Payment failed');
      setStage('error');
    } finally {
      setBusy(false);
    }
  }

  /** "Download Receipt (PDF)" — Android's print sheet renders it and offers Save as PDF. */
  async function downloadReceipt() {
    setSaving('receipt');
    try {
      await printReceipt({
        title: 'Visa Direct top-up receipt',
        amount: money(amt, currency),
        rows: [
          ['Transaction Number', done?.txn || '—'],
          ['From card', `VISA •••• ${pan.slice(-4)}`],
          ['Cardholder', `${fn.trim()} ${ln.trim()}`],
          ['To', account ? `AppO wallet •••• ${account.account_number.slice(-4)}` : 'AppO wallet'],
          ['Fee', money(0, currency)],
          ['Total', money(amt, currency)],
          ['New wallet balance', done?.newBalance != null ? money(done.newBalance, currency) : ''],
          ['Date', new Date().toLocaleString()],
        ],
      });
    } catch (e: any) {
      setErr(e?.message || 'Could not prepare the receipt.');
    } finally {
      setSaving('');
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton onPress={() => (stage === 'card' || stage === 'amount' || stage === 'error' ? setStage(stage === 'amount' ? 'card' : 'landing') : navigation.goBack())} />
        <Text style={styles.barTitle}>Visa Direct</Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {stage === 'landing' ? (
          <>
            <BankCard network="visa" holder={`${fn} ${ln}`} last4={pan.slice(-4) || '••••'} expiry={expiry || '••/••'} />
            <Text style={styles.title}>Fund from Visa Card</Text>
            <Text style={styles.sub}>Load money to your wallet instantly from any Visa card.</Text>
            <View style={styles.card}>
              <Row k="Wallet Balance" v={money(walletTotal, account?.currency || 'USD')} />
              <Row k="Funding account" v={account ? `•••• ${account.account_number.slice(-4)}` : '—'} />
              <Row k="Limits" v="$1 – $500 per top-up" />
            </View>
            <PrimaryButton title="Get Started" variant="signup" onPress={() => setStage('card')} style={{ marginTop: spacing.xl }} />
          </>
        ) : null}

        {stage === 'card' ? (
          <>
            <Text style={styles.title}>Card Details</Text>
            <Text style={styles.sub}>Enter the Visa card you want to load money from.</Text>
            {savedLast4 ? (
              <Text style={styles.savedHint}>
                Saved details for the card ending {savedLast4}. Re-enter the card number and CVV to continue — they are never
                stored on this phone.
              </Text>
            ) : null}
            <Text style={styles.label}>Card Number</Text>
            <View style={styles.inputRow}>
              <TextInput value={number} onChangeText={v => setNumber(v.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 '))} keyboardType="number-pad" placeholder="4111 1111 1111 1111" placeholderTextColor={colors.textHint} style={styles.input} />
            </View>
            <View style={{ flexDirection: 'row', gap: spacing.m }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Month</Text>
                <View style={styles.inputRow}><TextInput value={mm} onChangeText={v => setMm(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" placeholder="MM" placeholderTextColor={colors.textHint} style={styles.input} /></View>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Year</Text>
                <View style={styles.inputRow}><TextInput value={yy} onChangeText={v => setYy(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" placeholder="YY" placeholderTextColor={colors.textHint} style={styles.input} /></View>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>CVV</Text>
                <View style={styles.inputRow}><TextInput value={cvv} onChangeText={v => setCvv(v.replace(/\D/g, '').slice(0, 3))} keyboardType="number-pad" secureTextEntry placeholder="•••" placeholderTextColor={colors.textHint} style={styles.input} /></View>
              </View>
            </View>
            <Text style={styles.label}>First Name</Text>
            <View style={styles.inputRow}><TextInput value={fn} onChangeText={setFn} autoCapitalize="words" style={styles.input} /></View>
            <Text style={styles.label}>Last Name</Text>
            <View style={styles.inputRow}><TextInput value={ln} onChangeText={setLn} autoCapitalize="words" style={styles.input} /></View>
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.switchText}>Remember this card for next time</Text>
                <Text style={styles.switchNote}>Only the name, expiry and last 4 digits are kept. The card number and CVV are never saved on this phone.</Text>
              </View>
              <Switch value={remember} onValueChange={setRemember} trackColor={{ true: colors.primary, false: colors.borderAlt }} thumbColor={colors.surface} />
            </View>
            <PrimaryButton title="Check Eligibility" variant="signup" loading={busy} disabled={!cardOk} onPress={checkEligibility} style={{ marginTop: spacing.xl }} />
          </>
        ) : null}

        {stage === 'amount' ? (
          <>
            <BankCard network="visa" holder={`${fn} ${ln}`} last4={pan.slice(-4)} expiry={expiry} status="active" />
            <Text style={styles.title}>Amount</Text>
            <Text style={styles.sub}>Between $1 and $500 per top-up.</Text>
            <View style={styles.inputRow}>
              <Text style={styles.addon}>$</Text>
              <TextInput value={amount} onChangeText={v => setAmount(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={colors.textHint} style={[styles.input, { fontSize: 22, fontWeight: '700' }]} autoFocus />
              <Text style={styles.addon}>{currency}</Text>
            </View>
            <View style={styles.card}>
              <Row k="From" v={`VISA •••• ${pan.slice(-4)}`} />
              <Row k="To" v={account ? `AppO wallet •••• ${account.account_number.slice(-4)}` : 'AppO wallet'} />
              <Row k="Fee" v="$ 0.00" />
              <Row k="Total" v={amountOk ? money(amt, currency) : '—'} />
            </View>
            <PrimaryButton
              title={amountOk ? `Pay ${money(amt, currency)}` : 'Enter an amount'}
              variant="signup"
              loading={busy}
              disabled={!amountOk}
              onPress={() => setOtp(true)}
              style={{ marginTop: spacing.xl }}
            />
          </>
        ) : null}

        {stage === 'processing' ? (
          <View style={styles.center}>
            <Text style={styles.title}>Processing your payment…</Text>
            <Text style={styles.sub}>Please wait while Visa confirms the transfer.</Text>
          </View>
        ) : null}

        {stage === 'success' ? (
          <View style={styles.center}>
            <View style={styles.successIcon}><Icon name="check" size={34} color={colors.onPrimary} strokeWidth={2.4} /></View>
            <Text style={styles.title}>Payment Successful</Text>
            <Text style={styles.sub}>{money(amt, currency)} has been added to your wallet.</Text>
            <View style={[styles.card, { alignSelf: 'stretch' }]}>
              <Row k="Transaction Number" v={done?.txn || '—'} />
              <Row k="Card" v={`VISA •••• ${pan.slice(-4)}`} />
              {done?.newBalance != null ? <Row k="New Wallet Balance" v={money(done.newBalance, currency)} /> : null}
            </View>
            <PrimaryButton
              title="Download Receipt"
              variant="ghost"
              loading={saving === 'receipt'}
              onPress={downloadReceipt}
              style={{ alignSelf: 'stretch', marginTop: spacing.xl }}
            />
            <PrimaryButton title="Done" variant="signup" onPress={() => navigation.goBack()} style={{ alignSelf: 'stretch', marginTop: spacing.s }} />
          </View>
        ) : null}

        {stage === 'error' ? (
          <View style={styles.center}>
            <View style={[styles.successIcon, { backgroundColor: colors.error }]}><Icon name="close" size={30} color={colors.onPrimary} strokeWidth={2.4} /></View>
            <Text style={styles.title}>Payment failed</Text>
            <Text style={[styles.sub, { textAlign: 'center' }]}>{err}</Text>
            <PrimaryButton title="Try Again" variant="signup" onPress={() => setStage('card')} style={{ alignSelf: 'stretch', marginTop: spacing.xl }} />
            <PrimaryButton
              title="Contact Support"
              variant="ghost"
              onPress={() =>
                openAppoWhatsApp(
                  `Hi, my Visa Direct top-up failed.\nCard: VISA •••• ${pan.slice(-4)}\nAmount: ${money(amt || 0, currency)}\nError: ${err}`,
                )
              }
              style={{ alignSelf: 'stretch', marginTop: spacing.s }}
            />
          </View>
        ) : null}
      </ScrollView>

      <StepUpSheet
        visible={otp}
        phone={user?.phone}
        title="Confirm your top-up"
        amount={amountOk ? money(amt, currency) : undefined}
        onCancel={() => setOtp(false)}
        onVerified={() => {
          setOtp(false);
          pay();
        }}
      />
    </SafeAreaView>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowKey}>{k}</Text>
      <Text style={styles.rowVal}>{v}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 70, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  title: { fontSize: 20, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.xl },
  sub: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.xs, marginBottom: spacing.m },
  card: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, marginTop: spacing.m },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.ms, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  rowKey: { color: colors.textSecondary, fontSize: 13 },
  rowVal: { color: colors.textPrimary, fontSize: 13, fontWeight: '600', maxWidth: '60%', textAlign: 'right' },
  label: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.base, marginBottom: spacing.sm, fontWeight: '600' },
  inputRow: { flexDirection: 'row', alignItems: 'center', height: 50, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m, backgroundColor: colors.surface },
  addon: { color: colors.textSecondary, fontSize: 15, marginHorizontal: spacing.xs },
  input: { flex: 1, fontSize: 15, color: colors.textInput, padding: 0 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.m, marginTop: spacing.base },
  switchText: { fontSize: 13, color: colors.textPrimary },
  switchNote: { fontSize: 11.5, color: colors.textSecondary, marginTop: 2, lineHeight: 16 },
  savedHint: { fontSize: 12.5, color: colors.textSecondary, backgroundColor: colors.surfaceSelected, borderRadius: radii.md, padding: spacing.m, lineHeight: 18 },
  center: { alignItems: 'center', paddingTop: spacing.giant },
  successIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
});
