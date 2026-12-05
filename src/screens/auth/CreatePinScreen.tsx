// screens/auth/CreatePinScreen.tsx — SIGNUP STEP 3 (reference CustomPinFragment): create +
// confirm a 6-digit Mobile PIN (eye toggles), then start identity verification.
// Also used by Forgot PIN (flow 'reset').
//
// For signup this screen's place in the stack depends on the auth backend
// (`services/authBackend.ts` / `ENV.USE_BAAS_AUTH`): on the switch it is the LAST step, because
// mobile_app_cust_register carries the Didit session, so KYC has already run. On BaaS it is the
// register call itself (`create-pin`) and KYC follows it — hence the two branches below.

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Icon from '../../components/Icon';
import OtpBoxes from '../../components/OtpBoxes';
import PrimaryButton from '../../components/PrimaryButton';
import SignupHeader from '../../components/SignupHeader';
import { ProcessingDialog } from '../../components/ResultDialog';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { doCreatePin, resetSignup, updateForm } from '../../store/signupSlice';
import { setPhone, signInWithMpin, signInWithPin } from '../../store/authSlice';
import * as backend from '../../services/authBackend';
import { portal } from '../../services/portalApi';
import { getDeviceNo } from '../../utils/device';
import { markDeviceBound } from '../../services/portalAuth';
import { errText } from '../../api/baas';
import { nationalNumber, validateMpin } from '../../utils/validators';
import type { AuthStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';

type Props = NativeStackScreenProps<AuthStackParamList, 'CreatePin'>;

export default function CreatePinScreen({ navigation, route }: Props) {
  const dispatch = useAppDispatch();
  const signupPhone = useAppSelector(st => st.signup.form.mobile);
  const signupCc = useAppSelector(st => st.signup.form.phoneCc);
  const flow = route.params.flow;
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const canSubmit = pin.length === 6 && confirm.length === 6;



  async function onSubmit() {
    if (pin.length < 6) return setError('Create your login pin');
    if (confirm.length < 6) return setError('Confirm your login pin');
    if (pin !== confirm) return setError('Pin mismatch');
    if (/^(0+|1+)$/.test(pin)) {
      return setError('The mobile PIN must not consist entirely of zeros or ones to ensure secure access.');
    }
    const v = validateMpin(pin);
    if (!v.ok) return setError(v.error!);
    setError(null);

    if (flow === 'signup' && backend.OLD_APP_SIGNUP) {
      // Old app (CreatePinFragment): the PIN is only kept here; the camera + Didit come next, and the
      // register call (which carries this PIN) is sent from the details screen at the end.
      dispatch(updateForm({ mpin: pin }));
      navigation.navigate('KycReady', { step: 'face' });
      return;
    }

    if (flow === 'signup') {
      // Last step of the switch signup: mobile_app_cust_register with the whole form, the Didit
      // session verified on the previous screens and this MPIN, then a switch sign-in, so
      // the session that opens has both tokens. Nothing follows this screen.
      dispatch(updateForm({ mpin: pin }));
      setBusy(true);
      const res = await dispatch(doCreatePin());
      setBusy(false);
      if (doCreatePin.rejected.match(res)) {
        const msg = (res.payload as string) || 'Registration failed';
        if (/already exists/i.test(msg)) {
          showAlert('Account Already Exists', 'This number already has an AppO wallet. Please sign in.', [
            { text: 'Sign in', onPress: () => navigation.navigate('Login') },
          ]);
          return;
        }
        return setError(msg);
      }
      // BaaS: `create-pin` registered the customer AND opened the session, so the identity check is
      // the next screen; `KycVerifying.finish()` sees a live session and ends the flow itself.
      if (backend.USE_BAAS_AUTH) {
        navigation.replace('KycDocType');
        return;
      }

      // Switch: registered — now sign in on the switch with the PIN just chosen, exactly as
      // the Login screen does. No BaaS call anywhere in this flow.
      const opened = await dispatch(signInWithMpin({ mobile: nationalNumber(signupPhone, signupCc), mpin: pin, cc: signupCc }));
      dispatch(resetSignup());
      if (signInWithMpin.rejected.match(opened)) {
        showAlert('Account created', 'Your AppO account is ready. Please sign in with your mobile number and PIN.', [
          { text: 'Sign in', onPress: () => navigation.navigate('Login') },
        ]);
      }
      return;
    }

    if (flow === 'migrate') {
      // Migration, last step (Moe's table, step 4). The PIN typed here is the customer's **new** one —
      // `execute` validates them in Samilgo, rebinds the device (their old phone stops working at this
      // moment) and creates the BaaS user, returning a session. Then we sign in with that same PIN.
      const { mobile: mNum, cc: mCc } = route.params as { mobile: string; cc: string };
      setBusy(true);
      try {
        const r = await portal.signup.migrate.execute({
          phone: nationalNumber(mNum, mCc),
          country_code: mCc,
          pin,
          device_no: await getDeviceNo(),
        });
        await markDeviceBound(nationalNumber(mNum, mCc));
        setBusy(false);
        const moved = r?.synced
          ? `Your account is on the Super App. Synced: ${r.synced.accounts ?? 0} account(s), ${r.synced.cards ?? 0} card(s).`
          : r?.message || 'Your account has been moved to the Super App.';
        showAlert('Account Moved', moved, [
          {
            text: 'Continue',
            onPress: async () => {
              const opened = await dispatch(signInWithPin({ mobile: nationalNumber(mNum, mCc), cc: mCc, pin }));
              if (signInWithPin.rejected.match(opened)) {
                showAlert('Sign in', String(opened.payload || 'Please sign in with your new PIN.'), [
                  { text: 'OK', onPress: () => navigation.navigate('Login') },
                ]);
              }
            },
          },
        ]);
      } catch (e: any) {
        setBusy(false);
        // server-authoritative: a refused migration is shown as-is, never a fake success
        setError(errText(e?.body?.error) || e?.message || 'Migration could not be completed.');
      }
      return;
    }

    // Forgot PIN, last step: mobile_app_forgot_mpin on the switch, or /signup/forgot-pin/reset
    // { phone, country_code, new_pin, confirm_pin, device_no } on BaaS (which calls the same Samilgo
    // API and updates its own DB, so the new PIN works for login-sync too). Either way the SMS code
    // was verified on the previous screen — both backends require that first.
    const { mobile, cc } = route.params as { mobile: string; cc: string };
    setBusy(true);
    try {
      const status = await backend.resetPin(mobile, cc, pin);
      setBusy(false);
      dispatch(setPhone({ phone: mobile }));
      showAlert('Mobile PIN', status || 'PIN reset successfully', [{ text: 'OK', onPress: () => navigation.navigate('Login') }]);
    } catch (e: any) {
      setBusy(false);
      // server-authoritative: a rejected reset is shown as the error it is (no preview path)
      setError(errText(e?.body?.error) || e?.message || 'Something went wrong');
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <SignupHeader
          onBack={() => navigation.goBack()}
          title={flow === 'signup' ? 'Create Your Mobile PIN' : 'Create a New Mobile PIN'}
          subtitle={
            flow === 'migrate'
              ? 'Choose a new 6-digit Mobile PIN for the Super App. Your old app will stop working once your account moves.'
              : flow === 'reset'
              ? 'Please create a new 6-digit Mobile PIN. This PIN will be used to securely access your account.'
              : 'Please create a 6-digit Mobile PIN. This PIN will be used to securely access your account.'
          }
        />

        <View style={styles.labelRow}>
          <Text style={styles.label}>Create Mobile Pin</Text>
          <TouchableOpacity onPress={() => setShowPin(v => !v)} hitSlop={8}>
            <Icon name={showPin ? 'eye' : 'eyeOff'} size={20} color={colors.textIconGrey} />
          </TouchableOpacity>
        </View>
        <OtpBoxes value={pin} onChange={v => setPin(v.replace(/\D/g, '').slice(0, 6))} secure={!showPin} autoFocus />

        <View style={[styles.labelRow, { marginTop: spacing.xxl }]}>
          <Text style={styles.label}>Confirm Mobile Pin</Text>
          <TouchableOpacity onPress={() => setShowConfirm(v => !v)} hitSlop={8}>
            <Icon name={showConfirm ? 'eye' : 'eyeOff'} size={20} color={colors.textIconGrey} />
          </TouchableOpacity>
        </View>
        <OtpBoxes value={confirm} onChange={v => setConfirm(v.replace(/\D/g, '').slice(0, 6))} secure={!showConfirm} />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.note}>
          <Icon name="shield" size={16} color={colors.primaryStrong} />
          <Text style={styles.noteText}>
            Do not share your PIN with anyone and keep it in a safe place.
          </Text>
        </View>

        <View style={{ flex: 1 }} />
        <PrimaryButton title="Next" variant="signup" disabled={!canSubmit} loading={busy} onPress={onSubmit} />
      </View>
      <ProcessingDialog
        visible={busy}
        message={
          flow === 'reset'
            ? 'Processing forgot PIN request...'
            : flow === 'migrate'
            ? 'Moving your account...'
            : 'Creating your account...'
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, paddingHorizontal: spacing.xl, paddingBottom: spacing.base },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.huge, marginBottom: spacing.m },
  label: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  error: { color: colors.error, fontSize: 12, marginTop: spacing.m },
  note: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: spacing.xxl, padding: spacing.m, borderRadius: radii.md, backgroundColor: colors.primaryTint },
  noteText: { flex: 1, fontSize: 12, color: colors.textInput, lineHeight: 17 },
});
