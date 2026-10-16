// screens/app/AddCardScreen.tsx — link an existing bank card or bank account to the AppO account,
// tokenized server-side: POST /wa-pay/cards/link and POST /wa-pay/bank-accounts/link. The app never
// keeps the card number.
//
// This screen was briefly moved onto the SEM "Link Card Api" (mobile_app_addon_card_validation →
// mobile_app_exist_cust_instcard_register). That was wrong: SEM answers
// "The Hashcardnum provided in the input was not found" for any card that is not already in AppO's
// own CMS, so it links **AppO-issued instant cards**, not a customer's external Visa/Mastercard.
// BaaS tokenization is the right path here — see CLAUDE.md "Add Card".

import React, { useMemo, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import InputRow from '../../components/InputRow';
import PrimaryButton from '../../components/PrimaryButton';
import { ProcessingDialog, ResultSheet } from '../../components/ResultDialog';
import { colors, radii, spacing } from '../../theme';
import { useAppSelector } from '../../store';
import { cardHolderName } from '../../store/sessionSlice';
import { portal } from '../../services/portalApi';
import { Bank, useBanks, useCountries } from '../../services/catalog';
import { bankLogo } from '../../assets/banks';
import { validateCardNumber, validateCvv, validateExpiryMMYY } from '../../utils/validators';
import type { AppStackParamList } from '../../navigation/types';
import SamilgoLinkCardScreen from './SamilgoLinkCardScreen';

type Props = NativeStackScreenProps<AppStackParamList, 'AddCard'>;
type Kind = 'card' | 'bank';

// bank country + bank come from the live catalogue (GET /countries, GET /institutions — see
// services/catalog.ts); a bank the platform does not list yet can still be typed in.
const ACCOUNT_TYPES: { id: string; label: string }[] = [
  { id: 'checking', label: 'Checking' },
  { id: 'savings', label: 'Savings' },
];

function formatCardNumber(v: string): string {
  return v.replace(/\D/g, '').slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiry(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)} / ${d.slice(2)}` : d;
}

/** Network from the BIN — display only; the server decides the real scheme. */
function schemeOf(digits: string): string {
  if (/^4/.test(digits)) return 'Visa';
  if (/^62/.test(digits)) return 'UnionPay';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  return '';
}

/** A Samilgo (Mobile PIN) session gets the live old app's Add Card (LinkCardActivity) on Samilgo; a BaaS
 *  session keeps the BaaS card / bank-account linking below. */
export default function AddCardScreen(props: Props) {
  const semOnly = useAppSelector(s => s.auth.semOnly);
  return semOnly ? <SamilgoLinkCardScreen {...props} /> : <BaasAddCardScreen {...props} />;
}

function BaasAddCardScreen({ navigation, route }: Props) {
  const user = useAppSelector(s => s.session.user);
  const phone = (user?.phone || '').replace(/\D/g, '');
  const [kind, setKind] = useState<Kind>(route.params?.kind || 'card');

  // card
  const [number, setNumber] = useState('');
  const [holder, setHolder] = useState(cardHolderName(user));
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');

  // bank account
  const [bankName, setBankName] = useState('');
  const [bankCode, setBankCode] = useState(''); // institution code when picked from the list
  const [otherBank, setOtherBank] = useState(false);
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState(cardHolderName(user));
  const [accountType, setAccountType] = useState('checking');
  const [country, setCountry] = useState('PA');
  const { value: countries } = useCountries();
  const { value: banks, loading: banksLoading } = useBanks(country);
  const typeBank = otherBank || banks.length === 0;

  function pickCountry(code: string) {
    setCountry(code);
    setBankCode('');
    setBankName('');
    setOtherBank(false);
  }
  function pickBank(b: Bank | null) {
    setOtherBank(!b);
    setBankCode(b?.code || '');
    setBankName(b?.name || '');
  }

  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ kind: 'success' | 'failed'; title: string; message: string } | null>(null);

  const digits = number.replace(/\s/g, '');
  const scheme = useMemo(() => schemeOf(digits), [digits]);
  const cardErrors = {
    number: validateCardNumber(digits).ok ? null : 'Enter a valid card number',
    holder: holder.trim().length >= 3 ? null : 'Enter the name on the card',
    expiry: validateExpiryMMYY(expiry).ok ? null : 'Use MM / YY',
    cvv: validateCvv(cvv).ok ? null : '3 or 4 digits',
  };
  const bankErrors = {
    bankName: bankName.trim().length >= 2 ? null : 'Enter the bank name',
    accountNumber: /^\d{6,24}$/.test(accountNumber.replace(/\s/g, '')) ? null : 'Enter the account number',
    accountHolder: accountHolder.trim().length >= 3 ? null : 'Enter the account holder',
  };
  const cardValid = Object.values(cardErrors).every(e => !e);
  const bankValid = Object.values(bankErrors).every(e => !e);
  const valid = !!phone && (kind === 'card' ? cardValid : bankValid);
  const show = (e: string | null) => (touched ? e : null);

  async function submit() {
    setTouched(true);
    if (!valid) return;
    setBusy(true);
    try {
      if (kind === 'bank') {
        const r = await portal.linked.linkBank({
          phone,
          bank_name: bankName.trim(),
          account_number: accountNumber.replace(/\s/g, ''),
          account_holder: accountHolder.trim().toUpperCase(),
          account_type: accountType,
          country,
        });
        if (r?.success === false) throw new Error(r.error || 'Could not link this bank account');
        const last4 = r?.account_last4 || r?.last4 || accountNumber.replace(/\s/g, '').slice(-4);
        setResult({ kind: 'success', title: 'Bank account linked', message: `${r?.bank_name || bankName.trim()} •••• ${last4} is linked and tokenized.` });
      } else {
        const exp = expiry.replace(/\D/g, '');
        const r = await portal.linked.linkCard({
          phone,
          card_number: digits,
          card_holder: holder.trim().toUpperCase(),
          expiry_month: exp.slice(0, 2),
          expiry_year: exp.slice(2, 4),
          cvv,
        });
        if (r?.success === false) throw new Error(r.error || 'Could not link this card');
        const last4 = (r as any)?.card_last4 || r?.last4 || digits.slice(-4);
        setResult({
          kind: 'success',
          title: 'Card linked',
          message: `${r?.scheme ? String(r.scheme).toUpperCase() : scheme || 'Card'} •••• ${last4} is linked and tokenized. Your card number is never stored on this phone.`,
        });
      }
    } catch (e: any) {
      setResult({ kind: 'failed', title: 'Could not link', message: e?.message || 'Please check the details and try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>Add Card</Text>
        <View style={{ width: 44 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={styles.segment}>
              {(
                [
                  ['card', 'Card'],
                  ['bank', 'Bank account'],
                ] as [Kind, string][]
              ).map(([k, label]) => (
                <TouchableOpacity key={k} style={[styles.segBtn, kind === k && styles.segOn]} onPress={() => setKind(k)}>
                  <Text style={[styles.segText, kind === k && styles.segTextOn]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {!phone ? <Text style={styles.err}>Add a mobile number to your profile to link cards.</Text> : null}

            {kind === 'card' ? (
              <>
                <View style={styles.form}>
                  <InputRow
                    label="Card number"
                    value={number}
                    onChangeText={t => setNumber(formatCardNumber(t))}
                    keyboardType="number-pad"
                    placeholder="0000 0000 0000 0000"
                    placeholderTextColor={colors.textHint}
                    maxLength={23}
                    error={show(cardErrors.number)}
                    right={scheme ? <Text style={styles.scheme}>{scheme}</Text> : undefined}
                  />
                  <InputRow
                    label="Name on card"
                    value={holder}
                    onChangeText={setHolder}
                    autoCapitalize="characters"
                    placeholder="NAME ON CARD"
                    placeholderTextColor={colors.textHint}
                    error={show(cardErrors.holder)}
                  />
                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <InputRow label="Expiry" value={expiry} onChangeText={t => setExpiry(formatExpiry(t))} keyboardType="number-pad" placeholder="MM / YY" placeholderTextColor={colors.textHint} maxLength={7} error={show(cardErrors.expiry)} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <InputRow label="CVV" value={cvv} onChangeText={t => setCvv(t.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" secureTextEntry placeholder="•••" placeholderTextColor={colors.textHint} maxLength={4} error={show(cardErrors.cvv)} />
                    </View>
                  </View>
                </View>
              </>
            ) : (
              <View style={styles.form}>
                <Text style={styles.label}>Bank country</Text>
                <View style={styles.chips}>
                  {countries.map(c => (
                    <TouchableOpacity key={c.code} style={[styles.chip, country === c.code && styles.chipOn]} onPress={() => pickCountry(c.code)}>
                      <Text style={[styles.chipText, country === c.code && styles.chipTextOn]}>{c.flag} {c.name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.label}>Bank</Text>
                {banks.length === 0 ? (
                  <Text style={styles.typeHint}>{banksLoading ? 'Loading banks…' : 'No partner bank is listed for this country yet — type the bank name below.'}</Text>
                ) : (
                  <View style={styles.chips}>
                    {banks.map(b => (
                      <TouchableOpacity key={b.code} style={[styles.chip, styles.bankChip, bankCode === b.code && styles.chipOn]} onPress={() => pickBank(b)}>
                        {bankLogo(b.code) ? <Image source={bankLogo(b.code)} style={styles.bankLogo} resizeMode="contain" /> : null}
                        <Text style={[styles.chipText, bankCode === b.code && styles.chipTextOn]} numberOfLines={1}>{b.name}</Text>
                      </TouchableOpacity>
                    ))}
                    <TouchableOpacity style={[styles.chip, otherBank && styles.chipOn]} onPress={() => pickBank(null)}>
                      <Text style={[styles.chipText, otherBank && styles.chipTextOn]}>Other bank</Text>
                    </TouchableOpacity>
                  </View>
                )}
                {typeBank ? (
                  <InputRow label="Bank name" value={bankName} onChangeText={setBankName} placeholder="e.g. Banco General" placeholderTextColor={colors.textHint} error={show(bankErrors.bankName)} />
                ) : touched && bankErrors.bankName ? (
                  <Text style={styles.err}>Choose your bank</Text>
                ) : null}
                <InputRow label="Account number" value={accountNumber} onChangeText={t => setAccountNumber(t.replace(/[^\d\s]/g, ''))} keyboardType="number-pad" placeholder="Account number" placeholderTextColor={colors.textHint} error={show(bankErrors.accountNumber)} />
                <InputRow label="Account holder" value={accountHolder} onChangeText={setAccountHolder} autoCapitalize="characters" placeholder="ACCOUNT HOLDER" placeholderTextColor={colors.textHint} error={show(bankErrors.accountHolder)} />
                <Text style={styles.label}>Account type</Text>
                <View style={styles.chips}>
                  {ACCOUNT_TYPES.map(t => (
                    <TouchableOpacity key={t.id} style={[styles.chip, accountType === t.id && styles.chipOn]} onPress={() => setAccountType(t.id)}>
                      <Text style={[styles.chipText, accountType === t.id && styles.chipTextOn]}>{t.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            <View style={styles.secure}>
              <Icon name="lock" size={16} color={colors.success} />
              <Text style={styles.secureText}>Your card is tokenized and encrypted. We never store your card number.</Text>
            </View>
          </ScrollView>

        <View style={styles.footer}>
          <PrimaryButton
            title={kind === 'bank' ? 'Link bank account' : 'Link card'}
            variant="signup"
            disabled={touched && !valid}
            onPress={submit}
          />
        </View>
      </KeyboardAvoidingView>

      <ProcessingDialog visible={busy} message="Your card is being verified. Please wait..." />
      <ResultSheet
        visible={!!result}
        kind={result?.kind || 'success'}
        title={result?.title}
        message={result?.message || ''}
        primaryLabel={result?.kind === 'success' ? 'Done' : 'Try again'}
        onPrimary={() => {
          const ok = result?.kind === 'success';
          setResult(null);
          if (ok) navigation.goBack();
        }}
        onRequestClose={() => setResult(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 70, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant },
  segment: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radii.xxl, padding: 4, marginBottom: spacing.base },
  segBtn: { flex: 1, height: 42, borderRadius: radii.xl, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.primary },
  segText: { fontSize: 14, fontWeight: '700', color: colors.textSecondary },
  segTextOn: { color: colors.onPrimary },
  form: { backgroundColor: colors.surface, borderRadius: radii.xxl, padding: spacing.base },
  twoCol: { flexDirection: 'row', gap: spacing.m },
  scheme: { fontSize: 12, fontWeight: '700', color: colors.primary },
  label: { fontSize: 13, color: colors.textSecondary, fontWeight: '600', marginTop: spacing.s, marginBottom: spacing.s },
  typeHint: { fontSize: 12.5, color: colors.textSecondary, lineHeight: 18, marginBottom: spacing.base },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginBottom: spacing.s },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: radii.chip, borderWidth: 1, borderColor: colors.borderSubtle, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.surfaceSelected },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  chipTextOn: { color: colors.primary },
  bankChip: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, maxWidth: '100%' },
  bankLogo: { width: 18, height: 18, borderRadius: 4 },
  secure: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: spacing.base, paddingHorizontal: spacing.xs },
  secureText: { flex: 1, fontSize: 12, color: colors.textSecondary, lineHeight: 17 },
  err: { color: colors.error, fontSize: 12, marginBottom: spacing.m },
  footer: { padding: spacing.base },
  otpTitle: { fontSize: 20, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.xl },
  otpSub: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.s, lineHeight: 19 },
  otpBoxes: { alignItems: 'center', marginTop: spacing.giant },
  resend: { color: colors.primary, fontSize: 13, fontWeight: '700' },
});
