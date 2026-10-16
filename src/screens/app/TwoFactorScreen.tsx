// screens/app/TwoFactorScreen.tsx — portal "Two-Factor Authentication" (Settings): status →
// Enable (POST /2fa/enable → secret + otpauth URL as a QR) → scan in an authenticator app →
// confirm the 6-digit code (POST /2fa/verify, optionally trust this device) → backup codes.
// Disable: POST /2fa/disable { token }.

import React, { useEffect, useState } from 'react';
import { ScrollView, Share, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import QRCode from 'react-native-qrcode-svg';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, radii, spacing } from '../../theme';
import { portal } from '../../services/portalApi';
import { deviceId } from '../../services/portalAuth';
import { showAlert } from '../../components/AppModal';

type Stage = 'loading' | 'idle' | 'setup' | 'done' | 'enabled';

export default function TwoFactorScreen() {
  const navigation = useNavigation<any>();
  const [stage, setStage] = useState<Stage>('loading');
  const [secret, setSecret] = useState('');
  const [otpauth, setOtpauth] = useState('');
  const [code, setCode] = useState('');
  const [remember, setRemember] = useState(true);
  const [backup, setBackup] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [disableCode, setDisableCode] = useState('');

  useEffect(() => {
    portal.twoFactor
      .status()
      .then(r => setStage(r?.enabled ? 'enabled' : 'idle'))
      .catch(() => setStage('idle'));
  }, []);

  async function enable() {
    setBusy(true);
    setErr('');
    try {
      const r: any = await portal.twoFactor.enable();
      if (r?.error) throw new Error(r.error);
      setSecret(r.secret || '');
      setOtpauth(r.otpauth_url || r.qr_string || r.qr || r.secret || '');
      setStage('setup');
    } catch (e: any) {
      setErr(e?.message || 'Could not start 2FA setup');
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setBusy(true);
    setErr('');
    try {
      const r: any = await portal.twoFactor.verify(code.trim());
      if (!(r?.verified || r?.success)) throw new Error(r?.error || 'Invalid code');
      if (remember) {
        try {
          await portal.twoFactor.trustDevice(await deviceId());
        } catch {
          /* best effort */
        }
      }
      setBackup(r.backup_codes || []);
      setStage('done');
    } catch (e: any) {
      setErr(e?.message || 'Verification failed');
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setErr('');
    try {
      const r: any = await portal.twoFactor.disable(disableCode.trim());
      if (r?.error) throw new Error(r.error);
      showAlert('Two-Factor Authentication', '2FA has been disabled.', [{ text: 'OK', onPress: () => navigation.goBack() }]);
    } catch (e: any) {
      setErr(e?.message || 'Could not disable 2FA');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>Two-Factor Authentication</Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <View style={[styles.heroIcon, stage === 'enabled' && { backgroundColor: '#E7F7EF' }]}>
            <Icon name="shield" size={28} color={stage === 'enabled' ? colors.success : colors.primary} />
          </View>
          <Text style={styles.title}>{stage === 'enabled' ? '2FA is enabled' : 'Security Overview'}</Text>
          <Text style={styles.sub}>
            {stage === 'enabled'
              ? 'Your account is protected with an authenticator app.'
              : 'Use Google Authenticator, Microsoft Authenticator or Authy — no SMS, zero cost.'}
          </Text>
        </View>

        {stage === 'idle' ? (
          <PrimaryButton title="Enable 2FA" variant="signup" loading={busy} onPress={enable} />
        ) : null}

        {stage === 'setup' ? (
          <View style={styles.card}>
            <View style={styles.qrBox}>{otpauth ? <QRCode value={otpauth} size={168} /> : <Text style={styles.note}>No QR available</Text>}</View>
            {secret ? (
              <TouchableOpacity onPress={() => Share.share({ message: secret }).catch(() => {})}>
                <Text style={styles.secret}>{secret}</Text>
                <Text style={styles.note}>Tap to share the secret if you cannot scan.</Text>
              </TouchableOpacity>
            ) : null}
            <Text style={styles.step}>1. Scan the QR with your authenticator app.</Text>
            <Text style={styles.step}>2. Enter the 6-digit code to confirm.</Text>
            <Text style={styles.label}>Authenticator code</Text>
            <TextInput value={code} onChangeText={t => setCode(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} placeholder="000000" placeholderTextColor={colors.textHint} style={styles.input} />
            <View style={styles.switchRow}>
              <Text style={styles.switchText}>Remember this device</Text>
              <Switch value={remember} onValueChange={setRemember} trackColor={{ true: colors.primary, false: colors.borderAlt }} thumbColor={colors.surface} />
            </View>
            {err ? <Text style={styles.err}>{err}</Text> : null}
            <PrimaryButton title="Confirm & Enable" variant="signup" loading={busy} disabled={code.length < 6} onPress={confirm} style={{ marginTop: spacing.base }} />
            <TouchableOpacity onPress={() => setStage('idle')} style={{ alignSelf: 'center', marginTop: spacing.m }}>
              <Text style={styles.link}>Cancel</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {stage === 'done' ? (
          <View style={styles.card}>
            <Text style={styles.title}>2FA is now enabled</Text>
            {backup.length ? (
              <>
                <Text style={styles.sub}>Save these backup codes somewhere safe. Each one can be used once if you lose your authenticator.</Text>
                <View style={styles.codes}>
                  {backup.map(c => (
                    <Text key={c} style={styles.codeChip}>
                      {c}
                    </Text>
                  ))}
                </View>
                <TouchableOpacity onPress={() => Share.share({ message: backup.join('\n') }).catch(() => {})}>
                  <Text style={styles.link}>Share / save backup codes</Text>
                </TouchableOpacity>
              </>
            ) : null}
            <PrimaryButton title="Done" variant="signup" onPress={() => navigation.goBack()} style={{ marginTop: spacing.base }} />
          </View>
        ) : null}

        {stage === 'enabled' ? (
          <View style={styles.card}>
            <Text style={styles.label}>Disable 2FA — enter your authenticator code</Text>
            <TextInput value={disableCode} onChangeText={t => setDisableCode(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} placeholder="000000" placeholderTextColor={colors.textHint} style={styles.input} />
            {err ? <Text style={styles.err}>{err}</Text> : null}
            <PrimaryButton title="Disable 2FA" variant="ghost" loading={busy} disabled={disableCode.length < 6} onPress={disable} style={{ marginTop: spacing.base }} />
          </View>
        ) : null}
        {stage === 'idle' && err ? <Text style={styles.err}>{err}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 70, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 15, fontWeight: '700', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  hero: { alignItems: 'center', gap: spacing.s, marginBottom: spacing.xl },
  heroIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '700', color: colors.textPrimary, textAlign: 'center' },
  sub: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xs },
  card: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, gap: spacing.s },
  qrBox: { alignSelf: 'center', padding: spacing.m, backgroundColor: '#FFFFFF', borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderSubtle },
  secret: { fontSize: 13, fontWeight: '700', color: colors.textPrimary, textAlign: 'center', letterSpacing: 1 },
  note: { fontSize: 11, color: colors.textSecondary, textAlign: 'center' },
  step: { fontSize: 13, color: colors.textPrimary },
  label: { fontSize: 13, color: colors.textSecondary, fontWeight: '600', marginTop: spacing.s },
  input: { height: 50, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m, fontSize: 20, letterSpacing: 8, textAlign: 'center', color: colors.textInput, backgroundColor: colors.surface },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.s },
  switchText: { fontSize: 13, color: colors.textPrimary },
  err: { color: colors.error, fontSize: 12, marginTop: spacing.s, textAlign: 'center' },
  link: { color: colors.primary, fontWeight: '700', fontSize: 13, textAlign: 'center', marginTop: spacing.s },
  codes: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, justifyContent: 'center' },
  codeChip: { fontSize: 13, fontWeight: '700', color: colors.textPrimary, backgroundColor: colors.surfaceMuted, borderRadius: radii.sm, paddingHorizontal: 10, paddingVertical: 6, letterSpacing: 1 },
});
