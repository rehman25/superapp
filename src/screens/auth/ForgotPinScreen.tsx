// screens/auth/ForgotPinScreen.tsx — Forgot Mobile PIN: validate the number, then have the code
// sent, then Otp (flow 'reset') and CreatePin (flow 'reset') finish the reset.
//
// Which backend does it is `services/authBackend.ts` / `ENV.USE_BAAS_AUTH`:
//   false (today) — Samilgo production: mobile_app_cust_validation → mobile_app_send_otp →
//                   mobile_app_verify_otp → mobile_app_forgot_mpin
//   true          — BaaS "Forgot PIN & Device Rebinding API v2.0" (Moe, 2026-09-25):
//                   /signup/forgot-pin/{validate,send-otp,verify-otp,reset}, which wraps Samilgo.
// Either way the code is an **SMS**, not WhatsApp, and the screen copy says so.

import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import CountryPicker, { Flag } from '../../components/CountryPicker';
import SignupHeader from '../../components/SignupHeader';
import { ProcessingDialog } from '../../components/ResultDialog';
import { colors, radii, spacing } from '../../theme';
import * as backend from '../../services/authBackend';
import { errText } from '../../api/baas';
import { Country, DEFAULT_COUNTRY } from '../../data/countries';
import { validateMobile } from '../../utils/validators';
import type { AuthStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPin'>;

export default function ForgotPinScreen({ navigation }: Props) {
  const [country, setCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [phone, setPhone] = useState('');
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const cc = `+${country.dial}`;

  const goToOtp = () => navigation.navigate('Otp', { flow: 'reset', mobile: phone, cc, countryCode: country.code });

  const said = (e: any) => errText(e?.body?.error) || e?.message || null;

  /** v2.0 steps 1–2: validate the customer, then Samilgo sends the SMS code */
  const onSend = async () => {
    setBusy(true);
    try {
      const known = await backend.isRegistered(phone, cc, 'reset');
      if (!known) throw Object.assign(new Error('No AppO wallet is registered on this number.'), { status: 404 });
    } catch (e: any) {
      setBusy(false);
      if (e?.status === 404) return showAlert('Reset Mobile PIN', 'No AppO wallet is registered on this number.');
      return showAlert('Reset Mobile PIN', said(e) || 'Could not reach the server. Please try again.');
    }
    try {
      await backend.sendOtp(phone, cc, 'reset');
    } catch (e: any) {
      setBusy(false);
      return showAlert('OTP', said(e) || 'Failed to send the code');
    }
    setBusy(false);
    goToOtp();
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <SignupHeader
          onBack={() => navigation.goBack()}
          title="Reset Your Mobile PIN"
          subtitle="Enter your registered phone number. We'll send an SMS code to reset your Mobile PIN."
        />
        <View style={styles.field}>
          <TouchableOpacity style={styles.ccBtn} onPress={() => setPicker(true)}>
            <Flag country={country} />
            <Text style={styles.cc}>{cc}</Text>
            <Icon name="chevronDown" size={14} color={colors.textIconGrey} />
          </TouchableOpacity>
          <View style={styles.divider} />
          <TextInput
            value={phone}
            onChangeText={t => setPhone(t.replace(/\D/g, '').slice(0, 15))}
            keyboardType="phone-pad"
            placeholder="2XX-XXX-XXXX"
            placeholderTextColor={colors.textHint}
            style={styles.input}
          />
        </View>
        <View style={{ flex: 1 }} />
        <PrimaryButton title="Send Code" variant="signup" disabled={!validateMobile(phone, cc).ok} loading={busy} onPress={onSend} />
      </View>
      <CountryPicker visible={picker} selected={country.code} onSelect={c => { setCountry(c); setPicker(false); }} onClose={() => setPicker(false)} />
      <ProcessingDialog visible={busy} message="Sending OTP, please wait..." />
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
});
