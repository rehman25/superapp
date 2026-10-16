// screens/app/CashScreen.tsx — portal "Cash In" / "Cash Out" (/cash-in, /cash-out):
//   1. choose a method (the portal's static method lists)
//   2. details for that method (+ amount)   bank → Validate account (POST validate-account)
//   3. Review & Confirm → POST /advanced-banking/{cash-in|cash-out}/request-otp
//   4. Enter OTP → POST /advanced-banking/{…}/confirm { …details, otp }
//   5. result
// "Fund from Visa Card" hands over to the Visa Direct screen (eligibility + AFT pay-in).

import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import Icon, { IconName } from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { balanceSummary, loadSession, money } from '../../store/sessionSlice';
import { Institution, portal } from '../../services/portalApi';
import type { AppStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';

type Props = NativeStackScreenProps<AppStackParamList, 'Cash'>;

interface Method {
  id: string;
  name: string;
  type: 'bank' | 'visa' | 'agent' | 'card' | 'wallet' | 'qr' | 'mobile' | 'branch' | 'atm';
  description: string;
  icon: IconName;
}

// portal mI (cash-in) / hI (cash-out)
const CASH_IN: Method[] = [
  { id: 'bank_transfer', name: 'Bank Transfer', type: 'bank', description: 'Transfer from your bank account', icon: 'balance' },
  { id: 'visa_card', name: 'Fund from Visa Card', type: 'visa', description: 'Pull funds from your Visa card (Visa Direct AFT)', icon: 'card' },
  { id: 'agent_deposit', name: 'Agent Deposit', type: 'agent', description: 'Deposit cash via authorized agent', icon: 'user' },
  { id: 'card_deposit', name: 'Card Deposit', type: 'card', description: 'Deposit from debit/credit card', icon: 'addCard' },
  { id: 'wallet_transfer', name: 'Wallet Transfer', type: 'wallet', description: 'Transfer from digital wallet', icon: 'wallet' },
  { id: 'qr_scan', name: 'QR Scan and Pay', type: 'qr', description: 'Scan any QR code to pay. No bank selection needed.', icon: 'scan' },
  { id: 'mobile_money', name: 'Mobile Money', type: 'mobile', description: 'Deposit via mobile money (M-Pesa, etc.)', icon: 'device' },
  { id: 'cash_deposit', name: 'Cash Deposit (Branch)', type: 'branch', description: 'Deposit cash at bank branch', icon: 'hotel' },
];
const CASH_OUT: Method[] = [
  { id: 'bank_transfer', name: 'Bank Transfer', type: 'bank', description: 'Transfer to your bank account', icon: 'balance' },
  { id: 'agent_withdraw', name: 'Agent Withdrawal', type: 'agent', description: 'Withdraw cash via authorized agent', icon: 'user' },
  { id: 'card_withdraw', name: 'Card Withdrawal', type: 'card', description: 'Withdraw to card', icon: 'card' },
  { id: 'wallet_transfer', name: 'Wallet Transfer', type: 'wallet', description: 'Transfer to digital wallet', icon: 'wallet' },
  { id: 'cash_withdraw', name: 'ATM Withdrawal', type: 'atm', description: 'Visit any ATM with your AppO Pay card to withdraw.', icon: 'balance' },
  { id: 'cash_branch', name: 'Branch Withdrawal', type: 'branch', description: 'Withdraw cash at a bank branch', icon: 'hotel' },
];

const ICONS: Record<string, IconName> = { bank: 'balance', visa: 'card', agent: 'user', card: 'addCard', wallet: 'wallet', qr: 'scan', mobile: 'device', branch: 'hotel', atm: 'balance', bill: 'bill' };

interface Agent {
  id: string;
  name: string;
  location?: string;
}

/**
 * Mobile PIN (Samilgo) session: the old app's Add Fund (AddMoneyActivity) is a UI with no API behind it
 * (`btnPay` is a TODO), and this screen's cash-in / cash-out run on BaaS, which a Samilgo session has no token
 * for — so it says "coming soon" honestly instead of failing at the last step.
 */
export default function CashScreen(props: Props) {
  const semOnly = useAppSelector(s => s.auth.semOnly);
  if (semOnly) return <CashComingSoon cashIn={(props.route.params?.kind ?? 'cash-in') === 'cash-in'} />;
  return <BaasCashScreen {...props} />;
}

function CashComingSoon({ cashIn }: { cashIn: boolean }) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <View style={{ height: 62, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.base, gap: spacing.m }}>
        <BackButton />
        <Text style={{ fontSize: 18, fontWeight: '800', color: colors.textPrimary }}>{cashIn ? 'Add Money' : 'Cash Out'}</Text>
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="wallet" size={32} color={colors.primary} />
        </View>
        <Text style={{ fontSize: 18, fontWeight: '800', color: colors.textPrimary, marginTop: spacing.base }}>Coming soon</Text>
        <Text style={{ fontSize: 13.5, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.s, lineHeight: 20 }}>
          {cashIn ? 'Adding money to your AppO card' : 'Cashing out from your AppO card'} will be available in a coming update.
        </Text>
      </View>
    </SafeAreaView>
  );
}

function BaasCashScreen({ navigation, route }: Props) {
  const kind = route.params?.kind ?? 'cash-in';
  const isIn = kind === 'cash-in';
  const dispatch = useAppDispatch();
  const { accounts, visaCards } = useAppSelector(s => s.session);
  const summary = balanceSummary(accounts);
  const methods = isIn ? CASH_IN : CASH_OUT;

  const [step, setStep] = useState(1);
  const [method, setMethod] = useState<Method | null>(null);
  const [amount, setAmount] = useState('');
  const [methodList, setMethodList] = useState<Method[]>(methods);
  const [banks, setBanks] = useState<Institution[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [bank, setBank] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [verified, setVerified] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [agent, setAgent] = useState('');
  const [visaCardId, setVisaCardId] = useState('');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [result, setResult] = useState<any>(null);

  // GET /advanced-banking/{cash-in|cash-out}/initiate → methods, banks, agents (the portal's
  // static lists stay as the fallback when the call fails)
  useEffect(() => {
    (async () => {
      try {
        const r: any = await portal.advancedBanking.initiate(kind);
        const ms: Method[] = (r?.methods ?? []).map((m: any) => ({
          id: m.id,
          name: m.name,
          type: m.type,
          description: methods.find(x => x.id === m.id)?.description || m.description || '',
          icon: ICONS[m.type] || 'wallet',
        }));
        if (ms.length) setMethodList(ms);
        const bs: Institution[] = (r?.banks ?? []).map((b: any) => ({ code: b.code, name: b.name, country: b.country, currency: b.currency }));
        setBanks(bs);
        if (bs[0]) setBank(bs[0].code);
        setAgents((r?.agents ?? []).map((a: any) => ({ id: a.id, name: a.name, location: a.location })));
      } catch {
        const all = await portal.allInstitutions().catch(() => [] as Institution[]);
        setBanks(all);
        if (all[0]) setBank(all[0].code);
      }
    })();
  }, [kind, methods]);

  const t = method?.type;
  const amt = Number(amount);
  const detailsOk = useMemo(() => {
    if (!(amt > 0)) return false;
    if (t === 'bank') return !!bank && accountNumber.trim().length >= 6 && (!isIn || !!verified);
    if (t === 'card') return cardNumber.replace(/\s/g, '').length >= 12 && !!cardHolder.trim() && /^\d{2}\/\d{2}$/.test(cardExpiry) && cardCvv.length >= 3;
    if (t === 'agent') return !!agent;
    if (t === 'visa') return !!visaCardId;
    return true;
  }, [amt, t, bank, accountNumber, verified, isIn, cardNumber, cardHolder, cardExpiry, cardCvv, agent, visaCardId]);

  /** portal Se(): the body shared by request-otp and confirm */
  function body(): Record<string, any> {
    const e: Record<string, any> = { method: method?.id, amount: amt };
    if (t === 'bank') {
      e.bank = bank;
      e.account_number = accountNumber.trim();
    } else if (t === 'card') {
      e.card_number = cardNumber.replace(/\s/g, '');
      e.card_holder = cardHolder.trim();
      e.card_expiry = cardExpiry;
      e.card_cvv = cardCvv;
    } else if (t === 'agent') e.agent = agent;
    else if (t === 'visa') e.visa_card_id = visaCardId;
    return e;
  }

  function pick(m: Method) {
    setErr('');
    if (m.type === 'visa' && isIn) {
      navigation.replace('VisaDirect');
      return;
    }
    if (m.type === 'qr') {
      navigation.replace('ScanQr');
      return;
    }
    if (m.type === 'atm' || m.type === 'branch') {
      showAlert(m.name, m.description);
      return;
    }
    setMethod(m);
    setStep(2);
  }

  async function validateAccount() {
    setBusy(true);
    setErr('');
    setVerified('');
    try {
      const r: any = await portal.advancedBanking.validateAccount(kind, { bank, account_number: accountNumber.trim() });
      if (r?.valid) setVerified(r.account_name || 'Account verified');
      else setErr(r?.message || r?.error || 'Account could not be verified');
    } catch (e: any) {
      setErr(e?.message || 'Account could not be verified');
    } finally {
      setBusy(false);
    }
  }

  async function requestOtp() {
    setBusy(true);
    setErr('');
    try {
      const r: any = await portal.advancedBanking.requestOtp(kind, body());
      if (r?.otp_sent) {
        setInfo(r.message || 'OTP sent to your phone');
        setOtp('');
        setStep(4);
      } else setErr(r?.message || r?.error || 'Could not send OTP');
    } catch (e: any) {
      setErr(e?.message || 'Could not send OTP');
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setBusy(true);
    setErr('');
    try {
      const r: any = await portal.advancedBanking.confirm(kind, { ...body(), otp: otp.trim() });
      if (r?.success) {
        setResult(r);
        setStep(5);
        dispatch(loadSession());
      } else setErr(r?.message || r?.error || 'Verification failed');
    } catch (e: any) {
      setErr(e?.message || 'Verification failed');
    } finally {
      setBusy(false);
    }
  }

  const title = isIn ? 'Cash In' : 'Cash Out';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton onPress={() => (step > 1 && step < 5 ? setStep(s => (s === 4 ? 3 : s - 1)) : navigation.goBack())} />
        <View style={{ alignItems: 'center' }}>
          <Text style={styles.barTitle}>{title}</Text>
          <Text style={styles.barSub}>
            Balance {money(summary.available, summary.currency)}
          </Text>
        </View>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* progress */}
        <View style={styles.steps}>
          {['Method', 'Details', 'Review', 'OTP'].map((s, i) => (
            <View key={s} style={styles.stepItem}>
              <View style={[styles.stepDot, step >= i + 1 && styles.stepDotOn]}>
                <Text style={[styles.stepNum, step >= i + 1 && { color: colors.onPrimary }]}>{i + 1}</Text>
              </View>
              <Text style={[styles.stepLabel, step === i + 1 && { color: colors.primary }]}>{s}</Text>
            </View>
          ))}
        </View>

        {step === 1 ? (
          <>
            <Text style={styles.title}>{isIn ? 'How would you like to add money?' : 'How would you like to withdraw?'}</Text>
            {methodList.map(m => (
              <TouchableOpacity key={m.id} style={styles.method} onPress={() => pick(m)}>
                <View style={styles.methodIcon}>
                  <Icon name={m.icon} size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.methodName}>{m.name}</Text>
                  <Text style={styles.methodDesc}>{m.description}</Text>
                </View>
                <Icon name="chevron" size={18} color={colors.textTertiary} />
              </TouchableOpacity>
            ))}
          </>
        ) : null}

        {step === 2 && method ? (
          <>
            <Text style={styles.title}>{method.name}</Text>
            <Text style={styles.sub}>{method.description}</Text>

            <Text style={styles.label}>Amount ({summary.currency})</Text>
            <View style={styles.inputRow}>
              <Text style={styles.addon}>{summary.currency === 'PEN' ? 'S/' : '$'}</Text>
              <TextInput value={amount} onChangeText={v => setAmount(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={colors.textHint} style={styles.input} />
            </View>

            {t === 'bank' ? (
              <>
                <Text style={styles.label}>Select Bank</Text>
                {banks.length === 0 ? (
                  <Text style={styles.note}>No banks available for your country yet.</Text>
                ) : (
                  <View style={styles.chips}>
                    {banks.map(b => (
                      <TouchableOpacity key={b.code} style={[styles.chip, bank === b.code && styles.chipOn]} onPress={() => setBank(b.code)}>
                        <Text style={[styles.chipText, bank === b.code && styles.chipTextOn]}>{b.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
                <Text style={styles.label}>Account Number</Text>
                <View style={styles.inputRow}>
                  <TextInput value={accountNumber} onChangeText={v => { setAccountNumber(v); setVerified(''); }} keyboardType="number-pad" placeholder="Bank account number" placeholderTextColor={colors.textHint} style={styles.input} />
                  {isIn ? (
                    <TouchableOpacity onPress={validateAccount} disabled={busy || accountNumber.trim().length < 6}>
                      {busy ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.link}>Validate</Text>}
                    </TouchableOpacity>
                  ) : null}
                </View>
                {verified ? <Text style={styles.ok}>✓ {verified}</Text> : null}
              </>
            ) : null}

            {t === 'card' ? (
              <>
                <Text style={styles.label}>Card Number</Text>
                <View style={styles.inputRow}>
                  <TextInput value={cardNumber} onChangeText={v => setCardNumber(v.replace(/\D/g, '').slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 '))} keyboardType="number-pad" placeholder="•••• •••• •••• ••••" placeholderTextColor={colors.textHint} style={styles.input} />
                </View>
                <Text style={styles.label}>Card Holder</Text>
                <View style={styles.inputRow}>
                  <TextInput value={cardHolder} onChangeText={setCardHolder} autoCapitalize="words" placeholder="Name on card" placeholderTextColor={colors.textHint} style={styles.input} />
                </View>
                <View style={{ flexDirection: 'row', gap: spacing.m }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>Expiry</Text>
                    <View style={styles.inputRow}>
                      <TextInput value={cardExpiry} onChangeText={v => { const d = v.replace(/\D/g, '').slice(0, 4); setCardExpiry(d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d); }} keyboardType="number-pad" placeholder="MM/YY" placeholderTextColor={colors.textHint} style={styles.input} />
                    </View>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>CVV</Text>
                    <View style={styles.inputRow}>
                      <TextInput value={cardCvv} onChangeText={v => setCardCvv(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" secureTextEntry placeholder="•••" placeholderTextColor={colors.textHint} style={styles.input} />
                    </View>
                  </View>
                </View>
              </>
            ) : null}

            {t === 'agent' ? (
              <>
                <Text style={styles.label}>Select Agent</Text>
                {agents.length === 0 ? <Text style={styles.note}>No agents available right now.</Text> : null}
                {agents.map(a => (
                  <TouchableOpacity key={a.id} style={[styles.option, agent === a.id && styles.optionOn]} onPress={() => setAgent(a.id)}>
                    <Text style={styles.optionText}>
                      {a.name}
                      {a.location ? ` · ${a.location}` : ''}
                    </Text>
                    {agent === a.id ? <Icon name="check" size={18} color={colors.primary} /> : null}
                  </TouchableOpacity>
                ))}
              </>
            ) : null}

            {t === 'visa' ? (
              <>
                <Text style={styles.label}>Select Visa Card</Text>
                {visaCards.length === 0 ? (
                  <Text style={styles.note}>No Visa cards yet.</Text>
                ) : (
                  visaCards.map(c => (
                    <TouchableOpacity key={c.id} style={[styles.option, visaCardId === c.id && styles.optionOn]} onPress={() => setVisaCardId(c.id)}>
                      <Text style={styles.optionText}>VISA •••• {c.last4 || '••••'}</Text>
                      {visaCardId === c.id ? <Icon name="check" size={18} color={colors.primary} /> : null}
                    </TouchableOpacity>
                  ))
                )}
              </>
            ) : null}

            {t === 'wallet' || t === 'mobile' ? <Text style={styles.note}>You will be asked to confirm on your {t === 'wallet' ? 'wallet' : 'mobile money'} app.</Text> : null}

            {err ? <Text style={styles.err}>{err}</Text> : null}
            <PrimaryButton title="Continue" variant="signup" disabled={!detailsOk} onPress={() => { setErr(''); setStep(3); }} style={{ marginTop: spacing.xl }} />
          </>
        ) : null}

        {step === 3 && method ? (
          <>
            <Text style={styles.title}>Review & Confirm</Text>
            <View style={styles.card}>
              <Row k="Type" v={title} />
              <Row k="Method" v={method.name} />
              <Row k="Amount" v={money(amt, summary.currency)} />
              {t === 'bank' ? <Row k="Bank" v={banks.find(b => b.code === bank)?.name || bank} /> : null}
              {t === 'bank' ? <Row k="Account" v={accountNumber} /> : null}
              {t === 'card' ? <Row k="Card" v={`•••• ${cardNumber.replace(/\s/g, '').slice(-4)}`} /> : null}
              {t === 'agent' ? <Row k="Agent" v={agents.find(a => a.id === agent)?.name || agent} /> : null}
              {t === 'visa' ? <Row k="Visa Card" v={`•••• ${visaCards.find(c => c.id === visaCardId)?.last4 || ''}`} /> : null}
              <Row k="Fee" v={money(0, summary.currency)} />
            </View>
            {err ? <Text style={styles.err}>{err}</Text> : null}
            <PrimaryButton title="Send OTP & Continue" variant="signup" loading={busy} onPress={requestOtp} style={{ marginTop: spacing.xl }} />
          </>
        ) : null}

        {step === 4 ? (
          <>
            <Text style={styles.title}>Enter OTP</Text>
            <Text style={styles.sub}>{info || 'We sent a one-time code to your phone.'}</Text>
            <View style={styles.inputRow}>
              <TextInput value={otp} onChangeText={v => setOtp(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" placeholder="000000" placeholderTextColor={colors.textHint} style={[styles.input, { letterSpacing: 8, textAlign: 'center', fontSize: 20 }]} autoFocus maxLength={6} />
            </View>
            <TouchableOpacity onPress={requestOtp} disabled={busy} style={{ alignSelf: 'center', marginTop: spacing.m }}>
              <Text style={styles.link}>Resend OTP</Text>
            </TouchableOpacity>
            {err ? <Text style={styles.err}>{err}</Text> : null}
            <PrimaryButton title={isIn ? 'Confirm Cash In' : 'Confirm Cash Out'} variant="signup" loading={busy} disabled={otp.trim().length < 4} onPress={confirm} style={{ marginTop: spacing.xl }} />
          </>
        ) : null}

        {step === 5 ? (
          <View style={{ alignItems: 'center', paddingTop: spacing.xl }}>
            <View style={styles.successIcon}>
              <Icon name="check" size={34} color={colors.onPrimary} strokeWidth={2.4} />
            </View>
            <Text style={styles.title}>{isIn ? 'Money Added' : 'Withdrawal Requested'}</Text>
            <Text style={styles.sub}>{result?.message || `${money(amt, summary.currency)} ${isIn ? 'has been added to your wallet.' : 'is on its way.'}`}</Text>
            <View style={[styles.card, { alignSelf: 'stretch' }]}>
              <Row k="Reference" v={result?.reference || result?.transaction_id || '—'} />
              <Row k="Method" v={method?.name || ''} />
              <Row k="Amount" v={money(amt, summary.currency)} />
              {result?.new_balance != null ? <Row k="New Balance" v={money(result.new_balance, summary.currency)} /> : null}
              <Row k="Status" v={result?.status || 'completed'} />
            </View>
            <PrimaryButton title="Done" variant="signup" onPress={() => navigation.goBack()} style={{ alignSelf: 'stretch', marginTop: spacing.xl }} />
          </View>
        ) : null}
      </ScrollView>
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
  barSub: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  steps: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.xl, paddingHorizontal: spacing.s },
  stepItem: { alignItems: 'center', gap: 4 },
  stepDot: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.borderAlt },
  stepDotOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  stepNum: { fontSize: 12, fontWeight: '700', color: colors.textSecondary },
  stepLabel: { fontSize: 11, color: colors.textSecondary },
  title: { fontSize: 20, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.s },
  sub: { fontSize: 13, color: colors.textSecondary, marginBottom: spacing.m, textAlign: 'left' },
  method: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, marginBottom: spacing.s },
  methodIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  methodName: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  methodDesc: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  label: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.base, marginBottom: spacing.sm, fontWeight: '600' },
  inputRow: { flexDirection: 'row', alignItems: 'center', height: 50, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m, backgroundColor: colors.surface },
  addon: { color: colors.textSecondary, fontSize: 15, marginRight: spacing.s },
  input: { flex: 1, fontSize: 15, color: colors.textInput, padding: 0 },
  link: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  ok: { color: colors.success, fontSize: 12, marginTop: spacing.s, fontWeight: '600' },
  err: { color: colors.error, fontSize: 12, marginTop: spacing.m },
  note: { fontSize: 12, color: colors.textSecondary, marginTop: spacing.s },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  chip: { backgroundColor: colors.surface, borderRadius: radii.chip, paddingHorizontal: spacing.m, paddingVertical: 8, borderWidth: 1, borderColor: colors.surface },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.surfaceSelected },
  chipText: { fontSize: 13, color: colors.textPrimary, fontWeight: '600' },
  chipTextOn: { color: colors.primary },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.m, marginBottom: spacing.s, borderWidth: 1.5, borderColor: colors.surface },
  optionOn: { borderColor: colors.primary },
  optionText: { fontSize: 14, color: colors.textPrimary, fontWeight: '600' },
  card: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, marginTop: spacing.m },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.ms, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  rowKey: { color: colors.textSecondary, fontSize: 13 },
  rowVal: { color: colors.textPrimary, fontSize: 13, fontWeight: '600', maxWidth: '60%', textAlign: 'right' },
  successIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.base },
});
