// screens/auth/PhoneEntryScreen.tsx — SIGNUP STEP 1 (Figma "10–12. Sign up – Number";
// reference CommonPhoneFragment): country + number → "Send verification code?" consent →
// mobile_app_cust_validation (200 = already registered → Login) → mobile_app_send_otp → OTP.

import React, { useState } from 'react';
import { Linking, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { images } from '../../assets';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import CountryPicker, { Flag } from '../../components/CountryPicker';
import SignupHeader, { TermsFooter } from '../../components/SignupHeader';
import { ConfirmDialog, ProcessingDialog } from '../../components/ResultDialog';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch } from '../../store';
import { doCheckPhone, doSendOtp, updateForm } from '../../store/signupSlice';
import * as backend from '../../services/authBackend';
import { errText } from '../../api/baas';
import { setPhone } from '../../store/authSlice';
import { ALLOW_PREVIEW, ENV } from '../../config/env';
import { Country, DEFAULT_COUNTRY } from '../../data/countries';
import { nationalNumber, validateMobile } from '../../utils/validators';
import type { AuthStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';

type Props = NativeStackScreenProps<AuthStackParamList, 'PhoneEntry'>;

export default function PhoneEntryScreen({ navigation, route }: Props) {
  const dispatch = useAppDispatch();
  // reference CommonPhoneFragment is reused for re-binding (LoginFragment1 tvTapToRebind)
  const mode = route.params?.mode ?? 'signup';
  const [country, setCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [mobile, setMobile] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const cc = `+${country.dial}`;
  // The preview fallbacks below pretend a failed call worked. With BaaS authoritative (v7) that would
  // hide the real server error, so they are off whenever auth runs on BaaS.
  const PREVIEW = ALLOW_PREVIEW && !backend.USE_BAAS_AUTH;
  const valid = validateMobile(mobile, cc).ok;

  function onContinue() {
    const v = validateMobile(mobile, cc);
    if (!v.ok) return setErr(v.error!);
    setErr(null);
    setConsent(true);
  }

  function goToOtp() {
    navigation.navigate('Otp', {
      flow: mode === 'rebind' ? 'rebind' : 'signup',
      mobile,
      cc,
      countryCode: country.code,
    });
  }

  async function onAgree() {
    setConsent(false);
    if (mode === 'signup') {
      dispatch(updateForm({ mobile, phoneCc: cc, countryCode: country.code, countryName: country.name }));
    }
    dispatch(setPhone({ cc, phone: mobile }));

    // Re-bind ("Tap to Rebind Your Device") runs entirely on the SEM switch, exactly like the
    // reference app: mobile_app_cust_validation → mobile_app_send_otp → (Otp) verify → change_device_id.
    if (mode === 'rebind') return onAgreeRebind();

    // 1) POST /signup/check-phone — an existing number is sent to Login instead
    setBusy('Verifying your number...');
    let exists: boolean | null = null;
    try {
      const res = await dispatch(doCheckPhone({ mobile, cc })).unwrap();
      exists = res?.exists === true;
    } catch (e: any) {
      setBusy(null);
      if (!PREVIEW) return setErr(e?.message || 'Something went wrong. Please try again.');
      showAlert('Preview mode', `Could not reach the server (${e?.message || 'network'}). Continuing with the test code ${ENV.OTP_TEST_BYPASS}.`);
      goToOtp();
      return;
    }
    if (exists) {
      // The old Kotlin app (CommonPhoneFragment.isNumberExists): a number that already has a wallet is
      // told so and sent to the Login screen — it is not put through a signup OTP.
      setBusy(null);
      showAlert('Account Already Exists', 'This number already has an AppO wallet. Please sign in.', [
        { text: 'Sign in', onPress: () => navigation.navigate('Login') },
      ]);
      return;
    }

    // 2) mobile_app_send_otp on the switch — delivered by SMS
    setBusy(`Sending your code by ${backend.otpChannel('signup')}...`);
    const res = await dispatch(doSendOtp({ mobile, cc }));
    setBusy(null);
    if (doSendOtp.rejected.match(res)) {
      if (!PREVIEW) return setErr((res.payload as string) || 'Failed to send the code');
      showAlert('Preview mode', `The code could not be sent (${res.payload}). Use test code ${ENV.OTP_TEST_BYPASS} on the next screen.`);
    }
    goToOtp();
  }

  /** Rebind: the number must already have a wallet, then a code is sent, then [Otp] verifies it and
   *  moves the binding to this phone.
   *
   *  With `ENV.USE_BAAS_AUTH` false (today) this runs **directly on the Samilgo switch** — the
   *  user's call 2026-09-27 ("rebind follow main semigo use hoga"), exactly what the client's own
   *  Kotlin app does: mobile_app_cust_validation → mobile_app_send_otp (SMS) → [Otp]
   *  mobile_app_verify_otp → mobile_app_change_device_id, gated by the SMS code alone with no BaaS
   *  token involved. With the flag on it is BaaS v2.0 /signup/rebind/* instead; `authBackend` picks. */
  async function onAgreeRebind() {
    const said = (e: any) => errText(e?.body?.error) || e?.message || null;
    setBusy('Verifying your number...');
    let exists = false;
    try {
      exists = await backend.isRegistered(mobile, cc, 'rebind');
    } catch (e: any) {
      setBusy(null);
      return setErr(said(e) || 'Could not reach the switch. Please try again.');
    }
    if (!exists) {
      setBusy(null);
      return setErr('No AppO wallet is registered on this number.');
    }
    setBusy('Sending your code...');
    try {
      await backend.sendOtp(mobile, cc, 'rebind');
    } catch (e: any) {
      setBusy(null);
      return setErr(said(e) || 'Failed to send the code');
    }
    setBusy(null);
    goToOtp();
  }


  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <SignupHeader
          onBack={() => navigation.goBack()}
          title={mode === 'rebind' ? 'Rebind Your Device' : 'Enter Your Phone Number'}
          subtitle={
            mode === 'rebind'
              ? 'Enter the number registered to your AppO wallet. We\'ll send an SMS code to confirm it is you before linking this phone.'
              : `We'll send a 6-digit verification code to this number by ${backend.otpChannel('signup')}.`
          }
        />

        <View style={[styles.field, err ? { borderColor: colors.error } : null]}>
          <TouchableOpacity style={styles.ccBtn} onPress={() => setPicker(true)}>
            <Flag country={country} />
            <Text style={styles.cc}>{cc}</Text>
            <Icon name="chevronDown" size={14} color={colors.textIconGrey} />
          </TouchableOpacity>
          <View style={styles.divider} />
          <TextInput
            value={mobile}
            onChangeText={t => { setMobile(nationalNumber(t).slice(0, 15)); setErr(null); }}
            keyboardType="phone-pad"
            placeholder="2XX-XXX-XXXX"
            placeholderTextColor={colors.textHint}
            style={styles.input}
            maxLength={15}
          />
        </View>
        {err ? <Text style={styles.error}>{err}</Text> : null}

        <View style={{ flex: 1 }} />
        <PrimaryButton title="Continue" variant="signup" disabled={!valid} onPress={onContinue} />
        <TermsFooter onPrivacy={() => Linking.openURL(ENV.PRIVACY_URL)} />
      </View>

      <CountryPicker
        visible={picker}
        selected={country.code}
        onSelect={c => { setCountry(c); setPicker(false); setErr(null); }}
        onClose={() => setPicker(false)}
      />

      {/* Figma 12 / reference dialog_send_verification */}
      <ConfirmDialog
        visible={consent}
        image={images.sendVerification}
        title="Send verification code?"
        message={`By tapping "Agree", you agree that AppO may send a one-time ${
          mode === 'rebind' ? 'SMS' : backend.otpChannel('signup')
        } code to your phone number for verification purposes.`}
        onCancel={() => setConsent(false)}
        onConfirm={onAgree}
      />
      <ProcessingDialog visible={!!busy} message={busy || ''} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, paddingHorizontal: spacing.xl, paddingBottom: spacing.base },
  field: { flexDirection: 'row', alignItems: 'center', height: 56, borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, paddingHorizontal: spacing.m, marginTop: spacing.xxl, backgroundColor: colors.surface },
  ccBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: spacing.s },
  cc: { fontSize: 15, fontWeight: '600', color: colors.textInput },
  divider: { width: 1, height: 24, backgroundColor: colors.divider, marginRight: spacing.m },
  input: { flex: 1, fontSize: 16, color: colors.textInput, padding: 0, letterSpacing: 0.5 },
  error: { color: colors.error, fontSize: 12, marginTop: spacing.s },
});
