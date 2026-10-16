// screens/auth/OtpScreen.tsx — SIGNUP STEP 2 (Figma "13–16. Sign up – OTP"; reference
// 6 boxes, 5-minute resend timer, POST /signup/verify-otp → (signup) the details form.
// Which backend verifies the code is `services/authBackend.ts` / `ENV.USE_BAAS_AUTH`; this screen
// only names the flow ('signup' | 'reset' | 'rebind') and asks that layer.
//   false (today) — Samilgo production: mobile_app_send_otp / _verify_otp for all three flows, then
//                   mobile_app_change_device_id to finish a rebind (the client's Kotlin app's path).
//   true          — BaaS: /signup/{send,verify}-otp for signup and the v2.0 forgot-pin/ and rebind/
//                   pairs for the other two, then /signup/rebind/execute.
// `otpChannel(flow)` gives the wording: every code here is an **SMS** except BaaS signup, which
// WhatsApps it — so the copy is never a lie about where the customer should look.
// processing dialog → "Verification Successful" sheet → Mobile PIN.

import React, { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import OtpBoxes from '../../components/OtpBoxes';
import PrimaryButton from '../../components/PrimaryButton';
import SignupHeader, { TermsFooter } from '../../components/SignupHeader';
import { ProcessingDialog, ResultSheet } from '../../components/ResultDialog';
import { colors, spacing } from '../../theme';
import { ALLOW_PREVIEW, ENV } from '../../config/env';
import { useAppDispatch } from '../../store';
import { doSendOtp, doVerifyOtp, setPhoneVerified } from '../../store/signupSlice';
import * as backend from '../../services/authBackend';
import { portal } from '../../services/portalApi';
import { errText } from '../../api/baas';
import { getDeviceNo } from '../../utils/device';
import { markDeviceBound } from '../../services/portalAuth';
import type { AuthStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';

type Props = NativeStackScreenProps<AuthStackParamList, 'Otp'>;
const RESEND_SECONDS = 5 * 60; // reference CommonOtpFragment.startTimer

export default function OtpScreen({ navigation, route }: Props) {
  const { mobile, cc, flow } = route.params;
  const dispatch = useAppDispatch();
  const [otp, setOtp] = useState('');
  const [seconds, setSeconds] = useState(RESEND_SECONDS);
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<'success' | 'failed' | null>(null);
  const [failMsg, setFailMsg] = useState<string | null>(null);
  const [failTitle, setFailTitle] = useState('Verification Failed');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const said = (e: any): string | null => errText(e?.body?.error) || e?.message || null;
  // With BaaS authoritative (v7) the server verifies every code, so no preview/test-code shortcut may
  // stand in for it — it would 'verify' locally and then fail at the next call with a confusing error.
  const PREVIEW = ALLOW_PREVIEW && !backend.USE_BAAS_AUTH;
  // 'reset' and 'rebind' call the backend layer straight; 'signup' goes through signupSlice (which
  // uses the same layer) so the form state stays in one place. 'migrate' is BaaS-only and has its own
  // endpoint pair, so it does not go through the backend layer at all.
  const purpose: backend.OtpPurpose = flow === 'rebind' || flow === 'reset' ? flow : 'signup';
  const sms =
    flow === 'migrate'
      ? {
          sendOtp: (m: string, c: string) => portal.signup.migrate.sendOtp(m, c).then(() => undefined),
          verifyOtp: (m: string, c: string, code: string) =>
            portal.signup.migrate.verifyOtp(m, c, code).then(() => undefined),
        }
      : purpose === 'signup'
      ? null
      : {
          sendOtp: (m: string, c: string) => backend.sendOtp(m, c, purpose),
          verifyOtp: (m: string, c: string, code: string) => backend.verifyOtp(m, c, code, purpose),
        };
  // the migrate OTP is a Samilgo Twilio SMS, like reset/rebind
  const channel = flow === 'migrate' ? 'SMS' : backend.otpChannel(purpose);

  useEffect(() => {
    timer.current = setInterval(() => setSeconds(s => (s > 0 ? s - 1 : 0)), 1000);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, []);

  const mmss = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

  async function resend() {
    setOtp('');
    setSeconds(RESEND_SECONDS);
    if (sms) {
      try {
        await sms.sendOtp(mobile, cc);
      } catch (e: any) {
        showAlert(PREVIEW ? 'Preview mode' : 'OTP', said(e) || 'Could not resend the code.');
      }
      return;
    }
    const res = await dispatch(doSendOtp({ mobile, cc }));
    if (doSendOtp.rejected.match(res)) {
      showAlert(PREVIEW ? 'Preview mode' : 'OTP', (res.payload as string) || 'Could not resend the code.');
    }
  }

  async function proceed() {
    setProcessing(true);
    try {
      if (otp === ENV.OTP_TEST_BYPASS && PREVIEW && flow === 'signup') {
        // reset / rebind are verified by Samilgo — never bypassed, or the server rejects the next step
        // test OTP (dev / preview builds only — mirrors the reference debug build)
        await new Promise<void>(r => setTimeout(() => r(), 900));
      } else if (sms) {
        // the server is authoritative — 400 when the code is wrong or expired
        try {
          await sms.verifyOtp(mobile, cc, otp);
        } catch (e: any) {
          setFailMsg(said(e));
          setProcessing(false);
          setResult('failed');
          return;
        }
      } else {
        const res = await dispatch(doVerifyOtp({ mobile, cc, otp }));
        if (doVerifyOtp.rejected.match(res)) {
          setFailMsg((res.payload as string) || null);
          setProcessing(false);
          setResult('failed');
          return;
        }
      }
      dispatch(setPhoneVerified(true));

      // Final step: mobile_app_change_device_id on the switch, or /signup/rebind/execute on BaaS
      // — either way the binding moves to this phone and the old one loses access at once.
      if (flow === 'rebind') {
        try {
          await backend.rebindDevice(mobile, cc);
          // remember it, so the next login for this number on this phone is not sent back here
          await markDeviceBound(mobile, await getDeviceNo());
        } catch (e: any) {
          // server-authoritative: a rejected rebind is a failure — never a preview "success"
          setProcessing(false);
          setFailTitle('Rebind Failed');
          setFailMsg(said(e) || 'This device could not be linked to your wallet.');
          setResult('failed');
          return;
        }
      }

      setProcessing(false);
      setResult('success');
    } catch {
      setProcessing(false);
      setResult('failed');
    }
  }

  function onSuccessContinue() {
    setResult(null);
    if (flow === 'rebind') navigation.navigate('Login');
    else if (flow === 'reset') navigation.replace('CreatePin', { flow: 'reset', mobile, cc });
    // migrate: the code is verified, now the customer picks the **new** PIN that
    // /signup/migrate/execute will set (Moe's spec — it is not their old app PIN)
    else if (flow === 'migrate') navigation.replace('CreatePin', { flow: 'migrate', mobile, cc });
    // old app: OTP → Create PIN → KYC → details (backend.OLD_APP_SIGNUP)
    else if (backend.OLD_APP_SIGNUP) navigation.replace('CreatePin', { flow: 'signup' });
    else navigation.replace('SignupDetails');
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <SignupHeader
          onBack={() => navigation.goBack()}
          title="Verify Your Phone Number"
          subtitle={
            flow === 'rebind'
              ? `We've sent a 6-digit ${channel} code to your number. Enter it below to link this device to your wallet.`
              : flow === 'migrate'
              ? `We've sent a 6-digit ${channel} code to your number. Enter it below to move your AppoPay account to the Super App.`
              : flow === 'reset'
              ? `We've sent a 6-digit ${channel} code to your number. Enter it below to reset your Mobile PIN.`
              : `We've sent a 6-digit code by ${channel} to your mobile number. Enter it below to continue securely with AppO.`
          }
        />

        <View style={{ marginTop: spacing.huge }}>
          <OtpBoxes value={otp} onChange={v => setOtp(v.replace(/\D/g, '').slice(0, 6))} autoFocus />
        </View>

        {seconds > 0 ? <Text style={styles.timer}>{mmss} s</Text> : <View style={{ height: spacing.xl }} />}
        <View style={styles.resendRow}>
          <Text style={styles.resend}>No {channel} yet? </Text>
          <TouchableOpacity disabled={seconds > 0} onPress={resend}>
            <Text style={[styles.resendLink, seconds > 0 && { opacity: 0.5 }]}>Resend code</Text>
          </TouchableOpacity>
        </View>

        <View style={{ flex: 1 }} />
        <PrimaryButton title="Continue" variant="signup" disabled={otp.length !== 6} onPress={proceed} />
        <TermsFooter onPrivacy={() => Linking.openURL(ENV.PRIVACY_URL)} />
      </View>

      {/* Figma 14 */}
      <ProcessingDialog visible={processing} message={"We're processing your OTP. This will only take a moment."} />
      {/* Figma 15 */}
      <ResultSheet
        visible={result === 'success'}
        kind="success"
        title="Verification Successful"
        message={
          flow === 'rebind'
            ? 'This device is now linked to your AppO wallet. Please sign in to continue.'
            : flow === 'reset'
            ? 'Your number is verified. Now create your new Mobile PIN.'
            : "Now let's set up your profile and start using AppO."
        }
        primaryLabel="Continue"
        onPrimary={onSuccessContinue}
      />
      {/* Figma 16 */}
      <ResultSheet
        visible={result === 'failed'}
        kind="failed"
        title={failTitle}
        message={failMsg || 'The code you entered is incorrect or has expired. Please try again or request a new code.'}
        primaryLabel="Retry"
        onPrimary={() => { setResult(null); setOtp(''); setFailTitle('Verification Failed'); }}
        onRequestClose={() => setResult(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, paddingHorizontal: spacing.xl, paddingBottom: spacing.base },
  timer: { textAlign: 'center', fontSize: 15, color: colors.primaryStrong, marginTop: spacing.xl, fontWeight: '600' },
  resendRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: spacing.m },
  resend: { fontSize: 13, color: colors.textSecondaryOtp },
  resendLink: { fontSize: 13, color: colors.primaryStrong, fontWeight: '600' },
});
