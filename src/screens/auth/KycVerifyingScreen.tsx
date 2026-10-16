// screens/auth/KycVerifyingScreen.tsx — Figma frames 25–27 ("Verifying Your ID…" + result)
// and 32–34 ("Verifying Your Face…" + result). Reads mobile_app_get_didit_verification_status
// (reference CustomPinFragment.getSessionData) once, then walks the two Figma result steps:
// id_verification.status → face_match / liveness status → details form.

import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ResultSheet } from '../../components/ResultDialog';
import { colors, spacing } from '../../theme';
import { ALLOW_PREVIEW } from '../../config/env';
import { useAppDispatch, useAppSelector } from '../../store';
import { trackXp } from '../../services/xpTracker';
import { doKycStatus, doKycVerification, resetSignup, setKycPreview } from '../../store/signupSlice';
import { restoreSession } from '../../store/authSlice';
import { KYC_BEFORE_PIN, OLD_APP_SIGNUP, USE_BAAS_AUTH } from '../../services/authBackend';
import type { DiditVerification } from '../../api/types';
import type { AuthStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';
import BackButton from '../../components/BackButton';

type Props = NativeStackScreenProps<AuthStackParamList, 'KycVerifying'>;
type Phase = 'id' | 'idResult' | 'face' | 'faceResult';

const MIN_SPINNER_MS = 1600;
const declined = (s?: string) => /declin|reject|fail|abandon/i.test(s || '');
const sleep = (ms: number) => new Promise<void>(r => setTimeout(() => r(), ms));

export default function KycVerifyingScreen({ navigation, route }: Props) {
  const { preview, callbackStatus } = route.params;
  const dispatch = useAppDispatch();
  // create-pin's session user — read through a ref so the one-shot polling effect is not re-run
  const isAuthenticated = useAppSelector(s => s.auth.isAuthenticated);
  const signupUid = useAppSelector(s => s.signup.session?.user_id);
  const uidRef = useRef(signupUid);
  uidRef.current = signupUid;
  const [phase, setPhase] = useState<Phase>('id');
  const [idOk, setIdOk] = useState<boolean | null>(null);
  const [faceOk, setFaceOk] = useState<boolean | null>(null);
  const [failReason, setFailReason] = useState<string | null>(null);
  const [waited, setWaited] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const t0 = Date.now();
      let ok = { id: true, face: true };

      if (preview) {
        dispatch(setKycPreview(true));
      } else {
        // GET /signup/kyc-status — the handoff says to poll until verified or declined. Didit's
        // liveness + face match can take well over a minute, so give it up to ~2 minutes (2 s at
        // first, easing to 5 s) rather than the few seconds a tight loop would allow.
        let status = '';
        let lastErr: any = null;
        // Old app (CustomPinFragment.getSessionData): one read of mobile_app_get_didit_verification_status,
        // which also prefills the details — a few retries here only cover Didit still finishing.
        const deadline = Date.now() + (OLD_APP_SIGNUP ? 30000 : 120000);
        let gotResult = false;
        for (let attempt = 0; Date.now() < deadline && status !== 'verified' && status !== 'declined'; attempt++) {
          try {
            status = OLD_APP_SIGNUP
              ? (await dispatch(doKycVerification()).unwrap()).status
              : await dispatch(doKycStatus()).unwrap();
            gotResult = true;
            lastErr = null;
          } catch (e) {
            lastErr = e;
          }
          if (status === 'verified' || status === 'declined') break;
          setWaited(Math.round((Date.now() - t0) / 1000));
          await sleep(attempt < 5 ? 2000 : 5000);
        }
        if (status === 'verified') {
          ok = { id: true, face: true };
          trackXp(uidRef.current, 'kyc', undefined, 'kyc'); // KYC completion XP, once
        } else if (status === 'declined' || declined(callbackStatus)) {
          ok = { id: false, face: false };
          setFailReason('The identity check was declined.');
        } else if (OLD_APP_SIGNUP && gotResult) {
          // the old app goes on to the details whatever Didit still says ("In Review" included) —
          // the switch decides at mobile_app_cust_register
          ok = { id: true, face: true };
        } else if (ALLOW_PREVIEW && !USE_BAAS_AUTH) {
          // (never on BaaS: kyc-status is authoritative there, and 'pending' must not pass as verified)
          dispatch(setKycPreview(true));
          showAlert('Preview mode', `The verification status is still ${status || 'unknown'} (${lastErr?.message || 'no result yet'}). Continuing so the rest of the flow can be reviewed.`);
        } else {
          ok = { id: false, face: false };
          setFailReason(lastErr?.message || 'The verification status could not be read.');
        }
      }

      await sleep(Math.max(0, MIN_SPINNER_MS - (Date.now() - t0)));
      setIdOk(ok.id);
      setFaceOk(ok.face);
      setPhase('idResult');
    })();
  }, [dispatch, preview, callbackStatus]);

  async function onIdContinue() {
    setPhase('face');
    await sleep(MIN_SPINNER_MS);
    setPhase('faceResult');
  }

  /** Where the flow goes next depends on the auth backend (services/authBackend.ts):
   *  on the switch the registration is still ahead of us — mobile_app_cust_register carries this
   *  Didit session — so the PIN screen comes next; on BaaS `create-pin` already registered the
   *  customer and stored the token, so the flow ends here and restoreSession opens the session. */
  async function finish() {
    // old app: PIN → KYC → Basic / Card / Identity / Contact info → register
    if (OLD_APP_SIGNUP) {
      navigation.replace('SignupDetails');
      return;
    }
    if (KYC_BEFORE_PIN && !isAuthenticated) {
      navigation.replace('CreatePin', { flow: 'signup' });
      return;
    }
    await dispatch(restoreSession());
    dispatch(resetSignup());
  }

  const verifyingId = phase === 'id' || phase === 'idResult';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <BackButton onPress={() => navigation.goBack()} />
      </View>
      <View style={styles.body}>
        <Text style={styles.title}>{verifyingId ? 'Verifying Your ID...' : 'Verifying Your Face...'}</Text>
        <Text style={styles.subtitle}>
          {verifyingId
            ? "This may take a few seconds. We're securely checking your document to keep your account safe."
            : "Hold tight we're matching your face with your ID to confirm your identity."}
        </Text>
        <View style={{ height: spacing.giant2 }} />
        <ActivityIndicator size="large" color={colors.primaryStrong} />
        {waited >= 10 ? (
          <Text style={styles.waited}>Still checking — this can take up to a couple of minutes.</Text>
        ) : null}
      </View>

      {/* Figma 26 / 27 */}
      <ResultSheet
        visible={phase === 'idResult' && idOk === true}
        kind="success"
        title="Verification Successful"
        message="Your identity has been verified."
        primaryLabel="Continue"
        onPrimary={onIdContinue}
      />
      <ResultSheet
        visible={phase === 'idResult' && idOk === false}
        kind="failed"
        title="We Couldn't Verify Your ID"
        message={failReason || "Your ID couldn't be verified. Make sure it's clear, valid, and not expired."}
        primaryLabel="Retry ID scan"
        onPrimary={() => navigation.replace('KycReady', { step: 'id' })}
      />

      {/* Figma 33 / 34 */}
      <ResultSheet
        visible={phase === 'faceResult' && faceOk === true}
        kind="success"
        title="Verification Successful"
        message="Your identity has been verified. Your data is safe with us."
        primaryLabel="Continue"
        onPrimary={finish}
      />
      <ResultSheet
        visible={phase === 'faceResult' && faceOk === false}
        kind="failed"
        title="Face Scan Unsuccessful"
        message="We couldn't match your face with the ID. Make sure your face is centered and clearly visible."
        primaryLabel="Retry face scan"
        onPrimary={() => navigation.replace('KycReady', { step: 'face' })}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  topBar: { paddingHorizontal: spacing.base, paddingTop: spacing.s },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.huge },
  title: { fontSize: 18, fontWeight: '700', color: colors.textPrimary, textAlign: 'center' },
  subtitle: { fontSize: 13, color: colors.textSecondaryOtp, textAlign: 'center', lineHeight: 19, marginTop: spacing.s },
  waited: { fontSize: 12.5, color: colors.textSecondaryOtp, textAlign: 'center', marginTop: spacing.xl },
});
