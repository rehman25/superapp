// screens/auth/KycReadyScreen.tsx — Figma "21. Get Ready to Scan Your ID" and
// "28. Get Ready to Scan Your Face". The face step then starts the Didit session
// (camera permission → GET /signup/kyc-session → Didit WebView).

import React, { useState } from 'react';
import { PermissionsAndroid, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Icon, { IconName } from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import SignupHeader from '../../components/SignupHeader';
import { ProcessingDialog } from '../../components/ResultDialog';
import { colors, spacing } from '../../theme';
import { ALLOW_PREVIEW } from '../../config/env';
import { USE_BAAS_AUTH } from '../../services/authBackend';
import { useAppDispatch } from '../../store';
import { doKycSession } from '../../store/signupSlice';
import type { AuthStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';

type Props = NativeStackScreenProps<AuthStackParamList, 'KycReady'>;

interface Tip { icon: IconName; title: string; text: string }

const ID_TIPS: Tip[] = [
  { icon: 'sun', title: 'Good Lighting', text: 'Use natural light or a well-lit room. Avoid backlighting or harsh shadows.' },
  { icon: 'surface', title: 'Place on Flat Surface', text: 'For best results, avoid holding your ID. Use a steady surface instead.' },
  { icon: 'eye', title: "Make Sure It's Clear", text: 'Avoid blur. Ensure all text and photo on the ID are clearly visible.' },
];
const FACE_TIPS: Tip[] = [
  { icon: 'sun', title: 'Good Lighting', text: 'Use natural light or a well-lit room. Avoid backlighting or harsh shadows.' },
  { icon: 'glasses', title: 'Remove Accessories', text: 'Take off hats, sunglasses, or masks that cover your face.' },
  { icon: 'face', title: 'Show Your Full Face', text: 'Make sure your entire face is visible — no side angles or partial views.' },
];

async function ensureCamera(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA, {
    title: 'Camera permission',
    message: 'AppO needs the camera to scan your ID and your face for identity verification.',
    buttonPositive: 'Allow',
    buttonNegative: 'Cancel',
  });
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

export default function KycReadyScreen({ navigation, route }: Props) {
  const { step } = route.params;
  const dispatch = useAppDispatch();
  const [busy, setBusy] = useState(false);
  const tips = step === 'id' ? ID_TIPS : FACE_TIPS;

  async function onContinue() {
    if (step === 'id') {
      navigation.push('KycReady', { step: 'face' });
      return;
    }
    const ok = await ensureCamera();
    if (!ok) {
      showAlert('Camera permission is required', 'Please allow camera access to verify your identity.');
      return;
    }
    setBusy(true);
    try {
      const session = await dispatch(doKycSession()).unwrap();
      setBusy(false);
      navigation.navigate('KycWebView', { url: session.url });
    } catch (e: any) {
      setBusy(false);
      // BaaS owns the KYC session (v7 kyc-session) — a preview 'skip' would hide a real failure
      if (!ALLOW_PREVIEW || USE_BAAS_AUTH) {
        showAlert('Identity verification', e?.message || 'Could not start identity verification.');
        return;
      }
      showAlert(
        'Preview mode',
        `The identity verification session could not be created (${e?.message || 'server error'}). Continuing without KYC so the rest of the flow can be reviewed.`,
        [{ text: 'OK', onPress: () => navigation.navigate('KycVerifying', { preview: true }) }],
      );
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <SignupHeader
          onBack={() => navigation.goBack()}
          title={step === 'id' ? 'Get Ready to Scan Your ID' : 'Get Ready to Scan Your Face'}
          subtitle={
            step === 'id'
              ? 'To make sure your ID is captured clearly and verified successfully, please follow these guidelines:'
              : 'To verify your identity safely and smoothly, please follow these tips before scanning your face:'
          }
        />

        <View style={{ marginTop: spacing.xxl, gap: spacing.xl }}>
          {tips.map(t => (
            <View key={t.title} style={styles.tip}>
              <View style={styles.tipIcon}>
                <Icon name={t.icon} size={20} color={colors.textInput} strokeWidth={1.6} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.tipTitle}>{t.title}</Text>
                <Text style={styles.tipText}>{t.text}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={{ flex: 1 }} />
        <PrimaryButton title="Continue" variant="signup" loading={busy} onPress={onContinue} />
      </View>
      <ProcessingDialog visible={busy} message="Please wait..." />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, paddingHorizontal: spacing.xl, paddingBottom: spacing.base },
  tip: { flexDirection: 'row', gap: spacing.m, alignItems: 'flex-start' },
  tipIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  tipTitle: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  tipText: { fontSize: 12, color: colors.textSecondaryOtp, lineHeight: 17, marginTop: 2 },
});
