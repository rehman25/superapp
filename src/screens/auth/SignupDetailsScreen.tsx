// screens/auth/SignupDetailsScreen.tsx — Figma "17. Sign up – Name": "Enter Your Name in ID".
// Prefilled from the Didit result (reference BasicInfo/IdentityInfo/ContactInfo fragments),
// then mobile_app_cust_register (reference CustSignUp.makeRequest) → Sign in.

import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Linking, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { CommonActions } from '@react-navigation/native';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import SignupHeader, { TermsFooter } from '../../components/SignupHeader';
import { Flag } from '../../components/CountryPicker';
import { ProcessingDialog } from '../../components/ResultDialog';
import { colors, radii, spacing } from '../../theme';
import { ENV } from '../../config/env';
import { countryByCode } from '../../data/countries';
import { useAppDispatch, useAppSelector } from '../../store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { doCreatePin, resetSignup, updateForm } from '../../store/signupSlice';
import { setPhone } from '../../store/authSlice';
import { KYC_BEFORE_PIN, OLD_APP_SIGNUP } from '../../services/authBackend';
import { walletProducts, type CardProduct } from '../../services/linkCard';
import { showAlert } from '../../components/AppModal';
import { nationalNumber } from '../../utils/validators';
import { formatDob } from '../../utils/format';
import { required, validateDob, validateEmail, validateNationalId } from '../../utils/validators';
import type { AuthStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AuthStackParamList, 'SignupDetails'>;

const GENDERS = [
  { label: 'Male', value: 'M' },
  { label: 'Female', value: 'F' },
  { label: 'Other', value: 'O' },
];
const MARITAL = [
  { label: 'Married', value: 'M' },
  { label: 'Single', value: 'S' },
  { label: 'Divorced', value: 'D' },
  { label: 'Widow', value: 'W' },
];

function Field({
  label, value, placeholder, onChangeText, keyboardType, multiline, editable = true, right, onPress, autoCapitalize,
}: {
  label: string; value: string; placeholder?: string; onChangeText?: (t: string) => void;
  keyboardType?: 'default' | 'email-address' | 'number-pad' | 'phone-pad'; multiline?: boolean;
  editable?: boolean; right?: React.ReactNode; onPress?: () => void; autoCapitalize?: 'none' | 'words' | 'sentences';
}) {
  const box = (
    <View style={[styles.input, multiline && styles.inputMulti, !editable && !onPress && styles.inputReadonly]}>
      {onPress ? (
        <Text style={[styles.inputText, !value && { color: colors.textHint }]}>{value || placeholder}</Text>
      ) : (
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textHint}
          keyboardType={keyboardType}
          multiline={multiline}
          editable={editable}
          autoCapitalize={autoCapitalize}
          style={[styles.inputText, multiline && { textAlignVertical: 'top', paddingTop: 12 }]}
        />
      )}
      {right}
    </View>
  );
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {onPress ? <TouchableOpacity onPress={onPress} activeOpacity={0.8}>{box}</TouchableOpacity> : box}
    </View>
  );
}

export default function SignupDetailsScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const { form, status } = useAppSelector(s => s.signup);
  const set = (patch: Partial<typeof form>) => dispatch(updateForm(patch));
  const [picker, setPicker] = useState<'gender' | 'marital' | 'product' | null>(null);
  // old app: PEP has no default — "Please select PEP status" until the customer picks one
  const [pepPicked, setPepPicked] = useState(!OLD_APP_SIGNUP);
  const [products, setProducts] = useState<CardProduct[] | null>(null);
  const [productErr, setProductErr] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const country = countryByCode(form.countryCode);

  // old app's Card Info step: mobile_app_card_product_type, virtual wallets (bin 62296496) only
  useEffect(() => {
    if (!OLD_APP_SIGNUP) return;
    let live = true;
    walletProducts()
      .then(list => {
        if (!live) return;
        setProducts(list);
        if (list.length === 1 && !form.productId) pickProduct(list[0]);
      })
      .catch(e => live && setProductErr(e?.message || 'Card products could not be loaded.'));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pickProduct(p: CardProduct) {
    set({
      bin: String(p.bin || ''),
      subproductId: String(p.subproduct_id || ''),
      productId: String(p.product_id || ''),
      productName: String(p.subproduct_name || p.product_name || p.bin_name || 'Virtual card'),
    });
  }

  const checks = useMemo(
    () => [
      required(form.custName, 'Customer name'),
      validateEmail(form.email.trim()),
      validateNationalId(form.nationalId),
      validateDob(form.dob),
      required(form.gender, 'Gender'),
      required(form.maritalStatus, 'Marital status'),
      required(form.address, 'Address'),
      ...(OLD_APP_SIGNUP
        ? [
            form.productId ? { ok: true } : { ok: false, error: 'Select virtual card type' },
            ...(form.hasCard
              ? [
                  form.cardNum.replace(/\D/g, '').length === 16 ? { ok: true } : { ok: false, error: 'Card number is required' },
                  /^(0[1-9]|1[0-2])\d{2}$/.test(form.cardExpiry) ? { ok: true } : { ok: false, error: 'Expiry date is required' },
                  /^\d{3}$/.test(form.cardCvv) ? { ok: true } : { ok: false, error: 'CVV is required' },
                ]
              : []),
            required(form.nameOnCard, 'Name on card'),
            pepPicked ? { ok: true } : { ok: false, error: 'Please select PEP status' },
          ]
        : []),
    ],
    [form, pepPicked],
  );
  const canSubmit = checks.every(c => c.ok);

  function goToLogin() {
    dispatch(setPhone({ cc: form.phoneCc, phone: form.mobile }));
    dispatch(resetSignup());
    navigation.dispatch(CommonActions.reset({ index: 1, routes: [{ name: 'AuthHub' }, { name: 'Login' }] }));
  }

  /** The account is created by `create-pin`, so this screen only collects and moves on. */
  function onContinue() {
    const bad = checks.find(c => !c.ok);
    if (bad) return setErr(bad.error!);
    setErr(null);
    if (OLD_APP_SIGNUP) {
      register();
      return;
    }
    // Order depends on the auth backend (services/authBackend.ts). On the switch (today)
    // mobile_app_cust_register carries `didit_session_info`, so the identity check comes first and
    // the PIN screen — which is the register call itself — comes last. On BaaS `create-pin`
    // registers and opens the session, so the PIN comes first and KYC runs against that token.
    if (KYC_BEFORE_PIN) navigation.navigate('KycDocType');
    else navigation.navigate('CreatePin', { flow: 'signup' });
  }

  /** Old app, last step: mobile_app_cust_register → "SUCCESS" → Login (no auto sign-in), number remembered. */
  async function register() {
    const res = await dispatch(doCreatePin());
    if (doCreatePin.rejected.match(res)) {
      const msg = (res.payload as string) || 'Registration failed';
      if (/already (exists|registered)/i.test(msg)) {
        showAlert('Account Already Exists', 'This number already has an AppO wallet. Please sign in.', [
          { text: 'Sign in', onPress: goToLogin },
        ]);
        return;
      }
      setErr(msg);
      return;
    }
    try {
      await AsyncStorage.setItem(
        'appo_last_login_v1',
        JSON.stringify({ cc: form.phoneCc, phone: nationalNumber(form.mobile, form.phoneCc) }),
      );
    } catch {}
    showAlert('SUCCESS', 'Your AppO account has been created. Please sign in with your mobile number and PIN.', [
      { text: 'Sign in', onPress: goToLogin },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <SignupHeader
          onBack={() => navigation.goBack()}
          title="Enter Your Name in ID"
          subtitle="Please verify your full legal name exactly as it appears on your government-issued ID."
        />

        <View style={styles.card}>
        <Field label="Customer Name" value={form.custName} placeholder="e.g., John" onChangeText={t => set({ custName: t })} autoCapitalize="words" />

        <View style={styles.fieldWrap}>
          <Text style={styles.fieldLabel}>Mobile Number</Text>
          <View style={[styles.input, styles.inputReadonly]}>
            <Flag country={country} size={22} />
            <Text style={styles.cc}>{form.phoneCc}</Text>
            <View style={styles.vDivider} />
            <Text style={[styles.inputText, { color: colors.textInput }]}>{form.mobile}</Text>
            <Icon name="shield" size={16} color={colors.success} />
          </View>
        </View>

        <Field label="Email" value={form.email} placeholder="e.g., johndoe@gmail.com" keyboardType="email-address" autoCapitalize="none" onChangeText={t => set({ email: t })} />
        <Field label="ID Number" value={form.nationalId} placeholder="0210799588207568" onChangeText={t => set({ nationalId: t.replace(/[^a-zA-Z0-9]/g, '') })} autoCapitalize="none" />
        <Field
          label="Date of Birth"
          value={formatDob(form.dob)}
          placeholder="e.g., DD/MM/YYYY"
          keyboardType="number-pad"
          onChangeText={t => set({ dob: t.replace(/\D/g, '').slice(0, 8) })}
          right={<Icon name="calendar" size={18} color={colors.textIconGrey} />}
        />
        <Field
          label="Gender"
          value={GENDERS.find(g => g.value === form.gender)?.label || ''}
          placeholder="Male"
          onPress={() => setPicker('gender')}
          right={<Icon name="chevronDown" size={16} color={colors.textIconGrey} />}
        />
        <Field
          label="Marital Status"
          value={MARITAL.find(m => m.value === form.maritalStatus)?.label || ''}
          placeholder="Married"
          onPress={() => setPicker('marital')}
          right={<Icon name="chevronDown" size={16} color={colors.textIconGrey} />}
        />
        <Field label="Address" value={form.address} placeholder="5, Dacres Lane, Chittaranjan Avenue, S. O, Kolkata, West Bengal, 700073" multiline onChangeText={t => set({ address: t })} />

        {OLD_APP_SIGNUP ? (
          <>
            {/* old app's Card Info step */}
            <View style={styles.fieldWrap}>
              <Text style={styles.fieldLabel}>Do you have an AppO Card?</Text>
              <View style={styles.pepRow}>
                {[{ label: 'Yes', v: true }, { label: 'No', v: false }].map(o => {
                  const sel = form.hasCard === o.v;
                  return (
                    <TouchableOpacity key={o.label} style={styles.pepOpt} onPress={() => set({ hasCard: o.v })}>
                      <View style={[styles.radio, sel && styles.radioSel]}>{sel ? <View style={styles.radioDot} /> : null}</View>
                      <Text style={[styles.pepText, sel && { color: colors.textPrimary }]}>{o.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
            {form.hasCard ? (
              <>
                <Field
                  label="Card Number"
                  value={form.cardNum.replace(/(\d{4})(?=\d)/g, '$1 ')}
                  placeholder="0000 0000 0000 0000"
                  keyboardType="number-pad"
                  onChangeText={t => set({ cardNum: t.replace(/\D/g, '').slice(0, 16) })}
                />
                <Field
                  label="Expiry Date (MM/YY)"
                  value={form.cardExpiry.length > 2 ? `${form.cardExpiry.slice(0, 2)}/${form.cardExpiry.slice(2)}` : form.cardExpiry}
                  placeholder="MM/YY"
                  keyboardType="number-pad"
                  onChangeText={t => set({ cardExpiry: t.replace(/\D/g, '').slice(0, 4) })}
                />
                <Field label="CVV" value={form.cardCvv} placeholder="123" keyboardType="number-pad" onChangeText={t => set({ cardCvv: t.replace(/\D/g, '').slice(0, 3) })} />
              </>
            ) : null}
            <Field
              label="Virtual Card Type"
              value={form.productName}
              placeholder={products === null && !productErr ? 'Loading…' : 'Select virtual card type'}
              onPress={() => (products && products.length ? setPicker('product') : productErr && showAlert('Card type', productErr))}
              right={<Icon name="chevronDown" size={16} color={colors.textIconGrey} />}
            />
            {productErr ? <Text style={styles.error}>{productErr}</Text> : null}
            <Field
              label="Name on Card"
              value={form.nameOnCard}
              placeholder="As it should be printed"
              autoCapitalize="words"
              onChangeText={t => set({ nameOnCard: t.replace(/[^a-zA-Z ]/g, '').toUpperCase() })}
            />
          </>
        ) : null}

        {/* Required by mobile_app_cust_register (reference ContactInfoFragment) */}
        <View style={styles.fieldWrap}>
          <Text style={styles.fieldLabel}>Are you a Politically Exposed Person (PEP) or were you two years ago?</Text>
          <View style={styles.pepRow}>
            {[{ label: 'Yes', v: true }, { label: 'No', v: false }].map(o => {
              const sel = pepPicked && form.isPep === o.v;
              return (
                <TouchableOpacity key={o.label} style={styles.pepOpt} onPress={() => { setPepPicked(true); set({ isPep: o.v }); }}>
                  <View style={[styles.radio, sel && styles.radioSel]}>{sel ? <View style={styles.radioDot} /> : null}</View>
                  <Text style={[styles.pepText, sel && { color: colors.textPrimary }]}>{o.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
        </View>

        {err ? <Text style={styles.error}>{err}</Text> : null}
        <View style={{ height: spacing.lg }} />
        <PrimaryButton title="Continue" variant="signup" disabled={!canSubmit} loading={status === 'loading'} onPress={onContinue} />
        <TermsFooter onPrivacy={() => Linking.openURL(ENV.PRIVACY_URL)} />
      </ScrollView>

      <OptionSheet
        visible={picker === 'gender'}
        title="Select Gender"
        options={GENDERS}
        value={form.gender}
        onSelect={v => { set({ gender: v }); setPicker(null); }}
        onClose={() => setPicker(null)}
      />
      <OptionSheet
        visible={picker === 'marital'}
        title="Select Marital Status"
        options={MARITAL}
        value={form.maritalStatus}
        onSelect={v => { set({ maritalStatus: v }); setPicker(null); }}
        onClose={() => setPicker(null)}
      />
      <OptionSheet
        visible={picker === 'product'}
        title="Select Virtual Card Type"
        options={(products || []).map(p => ({
          label: String(p.subproduct_name || p.product_name || p.bin_name || p.bin || 'Virtual card'),
          value: `${p.product_id}|${p.subproduct_id}`,
        }))}
        value={form.productId ? `${form.productId}|${form.subproductId}` : ''}
        onSelect={v => {
          const p = (products || []).find(x => `${x.product_id}|${x.subproduct_id}` === v);
          if (p) pickProduct(p);
          setPicker(null);
        }}
        onClose={() => setPicker(null)}
      />
      <ProcessingDialog visible={status === 'loading'} message="We are creating your account. Please wait a moment..." />
    </SafeAreaView>
  );
}

function OptionSheet({
  visible, title, options, value, onSelect, onClose,
}: {
  visible: boolean; title: string; options: Array<{ label: string; value: string }>; value: string;
  onSelect: (v: string) => void; onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.sheetScrim} activeOpacity={1} onPress={onClose}>
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>{title}</Text>
          {options.map(o => {
            const sel = o.value === value;
            return (
              <TouchableOpacity key={o.value} style={styles.sheetRow} onPress={() => onSelect(o.value)}>
                <Text style={[styles.sheetRowText, sel && { color: colors.primaryStrong, fontWeight: '600' }]}>{o.label}</Text>
                {sel ? <Icon name="check" size={18} color={colors.primaryStrong} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
  card: { backgroundColor: colors.surface, borderRadius: radii.card, borderWidth: 1, borderColor: colors.borderSubtle, paddingHorizontal: spacing.base, paddingBottom: spacing.base, marginTop: spacing.lg, shadowColor: '#0A1E5A', shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
  fieldWrap: { marginTop: spacing.base },
  fieldLabel: { fontSize: 13, color: colors.textPrimary, marginBottom: 8, fontWeight: '600' },
  input: { minHeight: 52, borderWidth: 1, borderColor: colors.borderSubtle, borderRadius: radii.lg, paddingHorizontal: spacing.ml, flexDirection: 'row', alignItems: 'center', gap: spacing.s, backgroundColor: colors.surfaceMuted2 },
  inputMulti: { minHeight: 92, alignItems: 'flex-start' },
  inputReadonly: { backgroundColor: colors.surfaceMuted },
  inputText: { flex: 1, fontSize: 14, color: colors.textInput, padding: 0, paddingVertical: 12 },
  cc: { fontSize: 14, fontWeight: '600', color: colors.textInput },
  vDivider: { width: 1, height: 20, backgroundColor: colors.divider },
  pepRow: { flexDirection: 'row', gap: spacing.huge, marginTop: 4 },
  pepOpt: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  pepText: { fontSize: 14, color: colors.textSecondary },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: colors.disabledBorder, alignItems: 'center', justifyContent: 'center' },
  radioSel: { borderColor: colors.primaryStrong },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primaryStrong },
  error: { color: colors.error, fontSize: 12, marginTop: spacing.m },
  sheetScrim: { flex: 1, backgroundColor: colors.scrimStrong, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, padding: spacing.xxl, paddingBottom: spacing.huge },
  sheetTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.s },
  sheetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 48, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  sheetRowText: { fontSize: 15, color: colors.textInput },
});
