// screens/auth/LoginScreen.tsx — Figma "Login - Light" layout (6. default / 7. error).
// The customer signs in with their **mobile number** + password; "Use email instead" switches
// the field to the e-mail the portal login also accepts. Then — only when 2FA is enabled for
// the account and this device is not trusted — the authenticator code (or a backup code) →
// POST /2fa/login-verify → trust-device.
//
// The number goes to POST /api/v1/auth/login { phone, password } as bare digits with the
// country code (+507 6351 6303 → "50763516303"); the e-mail path still uses POST /api/login.
//
// 2026-09-23: the SEM "Sign in with Mobile PIN" mode was taken off this screen again — the sign-in
// is BaaS only. `signInWithMpin` stays in authSlice, unused, in case the client asks for it back.
// Migration history, so nobody re-derives it: removed 2026-09-29 ("migration hatao"), restored
// 2026-09-30 ("migration bhi waisy chalao login per check karwao phir login karo"), and the **login
// trigger** taken off again 2026-10-01 ("migration wala flow hatao sign in sy filhal"). What is gone
// is only `startMigration()` and its call after a refused sign-in — the flow itself is intact and
// dormant: `portal.signup.migrate.*`, `Otp {flow:'migrate'}` and `CreatePin {flow:'migrate'}` all
// still work, so re-attaching it is a few lines, not a rebuild.
// 2026-10-04: mobile + PIN sign-in is the **old Kotlin app's** (LoginFragment1 → mobile_app_cust_login),
// as the user asked (`ENV.LOGIN_REBIND_BACKEND: 'old-app'`). The BaaS `login-sync` sign-in (Moe's v7) is
// still here behind `USE_BAAS_LOGIN`; setting that flag to 'baas' is the whole switch back.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Image,
  Keyboard,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { images } from '../../assets';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import CountryPicker, { Flag } from '../../components/CountryPicker';
import SignupHeader, { TermsFooter } from '../../components/SignupHeader';
import { ProcessingDialog } from '../../components/ResultDialog';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { cancel2fa, setPhone, signIn, signInWithMpin, signInWithPin, verify2fa } from '../../store/authSlice';
import { ENV } from '../../config/env';
import { USE_BAAS_LOGIN } from '../../services/authBackend';
import { COUNTRIES, Country, DEFAULT_COUNTRY } from '../../data/countries';
import { nationalNumber, validateMobile } from '../../utils/validators';
import type { AuthStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';
import * as bio from '../../services/biometric';
import { t as tr, useT } from '../../i18n';

/**
 * The last number that signed in, kept on the phone like the old app's Prefs MOBILE_NUMBER / COUNTRY_CODE.
 * Only the country code + number — never the MPIN. It survives app restarts and logout (the auth slice
 * resets on logout, so the Redux copy alone was lost every time).
 */
const LAST_LOGIN_KEY = 'appo_last_login_v1';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Figma 7: red field + "Invalid …" line under it. */
function FieldError({ text }: { text: string }) {
  return (
    <View style={styles.errRow}>
      <Icon name="alert" size={13} color={colors.error} strokeWidth={1.5} />
      <Text style={styles.errText}>{text}</Text>
    </View>
  );
}

export default function LoginScreen({ navigation }: Props) {
  const t = useT();
  const dispatch = useAppDispatch();
  const { status, error, pending2fa } = useAppSelector(s => s.auth);

  const [mode, setMode] = useState<'phone' | 'email'>('phone');
  // The old app's setSavedLoginData(): the last number used (country + digits) is prefilled
  const savedPhone = useAppSelector(s => s.auth.phone);
  const savedCc = useAppSelector(s => s.auth.phoneCc);
  const [country, setCountry] = useState<Country>(
    (savedCc && COUNTRIES.find(c => `+${c.dial}` === savedCc)) || DEFAULT_COUNTRY,
  );
  const [picker, setPicker] = useState(false);
  const [mobile, setMobile] = useState((savedPhone || '').replace(/\D/g, '').slice(0, 15));
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(LAST_LOGIN_KEY)
      .then(raw => {
        if (!live || !raw) return;
        const last = JSON.parse(raw) as { cc?: string; phone?: string };
        const c = last.cc && COUNTRIES.find(x => `+${x.dial}` === last.cc);
        // only fill an empty field — never overwrite what the customer already typed
        setMobile(m => m || String(last.phone || '').replace(/\D/g, '').slice(0, 15));
        if (c) setCountry(prev => (prev === DEFAULT_COUNTRY ? c : prev));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [focus, setFocus] = useState<'id' | 'pw' | 'code' | null>(null);
  const [touched, setTouched] = useState<{ id?: boolean; pw?: boolean }>({});
  const [code, setCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [migrating, setMigrating] = useState<string | null>(null);
  // fingerprint login (services/biometric.ts): the number it is on for, read once
  const [bioFor, setBioFor] = useState<bio.SavedLogin | null>(null);
  const autoPrompted = useRef(false);

  const cc = `+${country.dial}`;
  const phoneOk = validateMobile(mobile, cc).ok;
  const bioReady = mode === 'phone' && !!bioFor && bioFor.cc === cc && bioFor.phone === nationalNumber(mobile, cc);
  const emailOk = EMAIL_RE.test(email.trim());
  const idOk = mode === 'email' ? emailOk : phoneOk;
  const pwOk = mode === 'phone' ? /^\d{6}$/.test(password) : password.length >= 6;
  const canSubmit = useMemo(() => idOk && pwOk, [idOk, pwOk]);
  const idErr = touched.id && !idOk ? (mode === 'email' ? t('Invalid email address.') : t('Invalid mobile number.')) : null;
  const pwErr = touched.pw && !pwOk ? (mode === 'phone' ? t('Enter your 6-digit PIN.') : t('Invalid password.')) : null;
  const loading = status === 'loading';

  const borderFor = (ok: boolean, err: string | null, field: 'id' | 'pw' | 'code', value: string) =>
    err ? colors.error : focus === field || (ok && !!value) ? colors.primaryStrong : colors.border;

  async function onContinue() {
    setTouched({ id: true, pw: true });
    if (!canSubmit) return;
    Keyboard.dismiss();

    // Mobile + PIN goes where `ENV.LOGIN_REBIND_BACKEND` says (services/authBackend.ts, USE_BAAS_LOGIN):
    //   'baas'    → BaaS `/signup/login-sync` (Moe's v7) — the only path that yields a `cp_token`, so
    //               balance / cards / transfers / Social actually load.
    //   'old-app' → Samilgo `mobile_app_cust_login`, the old app's own call — the CURRENT setting. The
    //               switch checks the MPIN and the device binding.
    //           A SEM token only, so BaaS-backed screens render empty (`semOnly`), and a wrong device
    //           comes back as `DEVICE_BINDING:` for the rebind offer below.
    // The two were never meant to run one after the other: an earlier build chained login-sync behind
    // the switch sign-in for the `cp_token`, and its refusal swallowed a perfectly good sign-in right
    // after a rebind. Pick one, never both.
    if (mode === 'phone') {
      const phone = nationalNumber(mobile, cc);
      setMigrating(t('Signing in...'));

      // BaaS mobile + PIN (`/signup/login-sync`) only when LOGIN_REBIND_BACKEND is 'baas' — the design
      // Moe's v7 wants and the only path that yields a `cp_token`, so every BaaS-backed screen works.
      if (USE_BAAS_LOGIN) {
        const r = await dispatch(signInWithPin({ mobile: phone, cc, pin: password }));
        setMigrating(null);
        if (signInWithPin.rejected.match(r)) {
          // A refused sign-in just shows the server's error. The migration trigger that used to run
          // here was taken off at the user's request (2026-10-01: "migration wala flow hatao sign in
          // sy filhal") — the flow itself is intact and dormant, see the note at the top of the file.
          showAlert('Login Error', String(r.payload || 'Something went wrong'));
        }
        return;
      }

      await mpinSignIn(phone, password, false);
      return;
    }

    const res = await dispatch(signIn({ email: email.trim(), password }));
    if (signIn.rejected.match(res)) {
      showAlert(t('Login Error'), (res.payload as string) || t('Something went wrong'));
    }
  }

  /**
   * mobile_app_cust_login — with ENV.BAAS_BRIDGE the same mobile + PIN first go to BaaS login-sync (authSlice), whose
   * result never decides this sign-in. `viaBio`: the PIN came from the
   * fingerprint store, so a refused PIN switches fingerprint login off instead of leaving a dead button.
   */
  async function mpinSignIn(phone: string, mpin: string, viaBio: boolean) {
    setMigrating(t('Signing in...'));
    const res = await dispatch(signInWithMpin({ mobile: phone, mpin, cc }));
    setMigrating(null);
    // the old app saves MOBILE_NUMBER / COUNTRY_CODE on a successful login, to prefill next time
    if (signInWithMpin.fulfilled.match(res)) {
      dispatch(setPhone({ cc, phone }));
      AsyncStorage.setItem(LAST_LOGIN_KEY, JSON.stringify({ cc, phone })).catch(() => {});
      if (!viaBio) offerFingerprint(cc, phone, mpin);
      return;
    }
    if (!signInWithMpin.rejected.match(res)) return;
    const msg = String(res.payload || t('Something went wrong'));
    if (msg.startsWith('DEVICE_BINDING:')) {
      // the account is bound to another phone — the switch's own rebind is the way back in
      showAlert(
        t('This account is on another phone'),
        `${msg.replace('DEVICE_BINDING:', '')}\n\n${t('Rebind it to this phone with an SMS code?')}`,
        [
          { text: t('Not now'), style: 'cancel' },
          { text: t('Rebind'), onPress: () => navigation.navigate('PhoneEntry', { mode: 'rebind' }) },
        ],
      );
    } else if (viaBio && /pin|password|credential/i.test(msg) && !/network|connect|timeout/i.test(msg)) {
      // the saved PIN is no longer the customer's PIN (changed or reset elsewhere)
      await bio.disable();
      setBioFor(null);
      showAlert(t('Login Error'), `${msg}\n\n${t('Fingerprint login was turned off. Sign in with your PIN to turn it on again.')}`);
    } else {
      showAlert(t('Login Error'), msg);
    }
  }

  /** One scan → the saved PIN → the normal sign-in. */
  async function fingerprintSignIn() {
    if (!bioFor) return;
    Keyboard.dismiss();
    let pin: string;
    try {
      pin = await bio.unlockPin();
    } catch (e: any) {
      if (e?.code === 'INVALIDATED' || e?.code === 'NOT_ENROLLED') setBioFor(null);
      if (e?.code !== 'CANCELLED') showAlert(t('Fingerprint login'), e?.message || t('Fingerprint could not be read.'));
      return;
    }
    await mpinSignIn(bioFor.phone, pin, true);
  }

  // open the fingerprint prompt by itself once, when it is on for the number already in the field
  useEffect(() => {
    let live = true;
    bio.savedLogin().then(saved => {
      if (live) setBioFor(saved);
    });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!bioReady || autoPrompted.current || pending2fa) return;
    autoPrompted.current = true;
    const h = setTimeout(fingerprintSignIn, 400);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bioReady]);


  async function onVerify() {
    const clean = code.trim();
    if (!clean) return;
    Keyboard.dismiss();
    const res = await dispatch(verify2fa({ code: clean, backup }));
    if (verify2fa.rejected.match(res)) {
      showAlert('Two-Factor Authentication', (res.payload as string) || 'Invalid code');
      setCode('');
    }
  }

  /* ---- step 2: authenticator / backup code (portal "Two-Factor Authentication") ---- */
  if (pending2fa) {
    const codeOk = backup ? clean(code).length >= 8 : /^\d{6}$/.test(code);
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <SignupHeader
            onBack={() => {
              dispatch(cancel2fa());
              setCode('');
              setBackup(false);
            }}
          />
          <Image source={images.logo} style={styles.logo} resizeMode="contain" />
          <Text style={styles.title}>Two-Factor Authentication</Text>
          <Text style={styles.subtitle}>
            {backup
              ? 'Enter one of the backup codes you saved when you enabled two-factor authentication.'
              : `Enter the 6-digit code from your authenticator app for ${pending2fa.email}.`}
          </Text>
          <View style={[styles.field, { marginTop: spacing.xl, borderColor: borderFor(codeOk, null, 'code', code) }]}>
            <Icon name="shield" size={20} color={colors.textIconGrey} strokeWidth={1.6} />
            <TextInput
              value={code}
              onChangeText={t => setCode(backup ? t.replace(/\s/g, '').slice(0, 24) : t.replace(/\D/g, '').slice(0, 6))}
              onFocus={() => setFocus('code')}
              onBlur={() => setFocus(null)}
              keyboardType={backup ? 'default' : 'number-pad'}
              autoCapitalize="none"
              placeholder={backup ? 'Backup code' : 'Authenticator code'}
              placeholderTextColor={colors.textHint}
              style={[styles.input, styles.pwInput, { marginLeft: spacing.ms }]}
              autoFocus
            />
          </View>
          {error ? <FieldError text={error} /> : null}
          <PrimaryButton
            title="Verify"
            variant="signup"
            disabled={!codeOk}
            loading={loading}
            onPress={onVerify}
            style={{ marginTop: spacing.giant2 }}
          />
          <TouchableOpacity
            onPress={() => {
              setBackup(b => !b);
              setCode('');
            }}
            hitSlop={8}>
            <Text style={styles.rebind}>{backup ? 'Back to authenticator code' : 'Use a backup code instead'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  /* ---- step 1: e-mail + password (Figma 6/7) ---- */
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <SignupHeader onBack={() => navigation.goBack()} />

        <Image source={images.logo} style={styles.logo} resizeMode="contain" />

        <Text style={styles.title}>{t('Welcome Back')}</Text>
        <Text style={styles.subtitle}>
          {mode === 'phone'
            ? t('Good to see you again. Please sign in to continue by entering your mobile number & PIN')
            : t('Good to see you again. Please sign in to continue by entering your email & password')}
        </Text>

        {/* mobile number (default) or e-mail */}
        {mode !== 'email' ? (
          <View style={[styles.field, { marginTop: spacing.xl, borderColor: borderFor(phoneOk, idErr, 'id', mobile) }]}>
            <TouchableOpacity style={styles.ccBtn} onPress={() => setPicker(true)}>
              <Flag country={country} />
              <Text style={styles.cc}>{cc}</Text>
              <Icon name="chevronDown" size={14} color={colors.textIconGrey} />
            </TouchableOpacity>
            <View style={styles.divider} />
            <TextInput
              value={mobile}
              onChangeText={v => setMobile(v.replace(/\D/g, '').slice(0, 15))}
              onFocus={() => setFocus('id')}
              onBlur={() => {
                setFocus(null);
                setTouched(t => ({ ...t, id: true }));
              }}
              keyboardType="phone-pad"
              autoComplete="tel"
              placeholder={t('Mobile number')}
              placeholderTextColor={colors.textHint}
              style={styles.input}
              maxLength={15}
            />
          </View>
        ) : (
          <View style={[styles.field, { marginTop: spacing.xl, borderColor: borderFor(emailOk, idErr, 'id', email) }]}>
            <Icon name="user" size={20} color={colors.textIconGrey} strokeWidth={1.6} />
            <TextInput
              value={email}
              onChangeText={v => setEmail(v.replace(/\s/g, ''))}
              onFocus={() => setFocus('id')}
              onBlur={() => {
                setFocus(null);
                setTouched(t => ({ ...t, id: true }));
              }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              placeholder={t('Email address')}
              placeholderTextColor={colors.textHint}
              style={[styles.input, { marginLeft: spacing.ms }]}
            />
          </View>
        )}
        {idErr ? <FieldError text={idErr} /> : null}

        {/* password + finger-print box: fingerprint sign-in when it is on for this number, else it toggles the
            PIN's visibility (the Figma frame) */}
        <View style={styles.pwRow}>
          <View style={[styles.field, styles.pwField, { borderColor: borderFor(pwOk, pwErr, 'pw', password) }]}>
            <Icon name="lock" size={20} color={colors.textIconGrey} strokeWidth={1.6} />
            <TextInput
              value={password}
              onChangeText={setPassword}
              onFocus={() => setFocus('pw')}
              onBlur={() => {
                setFocus(null);
                setTouched(t => ({ ...t, pw: true }));
              }}
              secureTextEntry={!showPw}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete={mode === 'phone' ? 'off' : 'password'}
              keyboardType={mode === 'phone' ? 'number-pad' : 'default'}
              maxLength={mode === 'phone' ? 6 : undefined}
              placeholder={mode === 'phone' ? t('Enter your 6-digit PIN') : t('Enter your password')}
              placeholderTextColor={colors.textHint}
              style={[styles.input, styles.pwInput]}
              onSubmitEditing={onContinue}
            />
          </View>
          <TouchableOpacity
            style={[styles.pwAction, { borderColor: bioReady ? colors.primary : borderFor(pwOk, pwErr, 'pw', password) }, bioReady && styles.pwActionBio]}
            onPress={bioReady ? fingerprintSignIn : () => setShowPw(v => !v)}
            accessibilityRole="button"
            accessibilityLabel={bioReady ? t('Sign in with fingerprint') : showPw ? 'Hide PIN' : 'Show PIN'}>
            <Icon
              name="fingerprint"
              size={24}
              color={bioReady || showPw ? colors.primaryStrong : colors.textInput}
              strokeWidth={bioReady ? 1.9 : 1.5}
            />
          </TouchableOpacity>
        </View>
        {pwErr ? <FieldError text={pwErr} /> : null}
        {bioReady ? (
          <TouchableOpacity onPress={fingerprintSignIn} hitSlop={8} accessibilityRole="button">
            <Text style={styles.bioHint}>{t('Tap the fingerprint to sign in')}</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.metaRow}>
          <TouchableOpacity
            onPress={() =>
              mode === 'phone'
                ? // Forgot PIN & Device Rebinding API v2.0 (BaaS /signup/forgot-pin/*): number → Samilgo SMS OTP → new PIN
                  navigation.navigate('ForgotPin')
                : showAlert(t('Forgot Password?'), t('Password reset is handled by AppO support. Chat with us on WhatsApp or e-mail support@appopay.com.'))
            }
            hitSlop={8}>
            <Text style={styles.forgot}>{mode === 'phone' ? t('Forgot PIN?') : t('Forgot Password?')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              setMode(m => (m === 'phone' ? 'email' : 'phone'));
              setTouched({});
              setPassword('');
            }}
            hitSlop={8}>
            <Text style={styles.switchId}>{mode === 'email' ? t('Use mobile number') : ''}</Text>
          </TouchableOpacity>
        </View>
        <PrimaryButton
          title={t('Continue')}
          variant="signup"
          disabled={!canSubmit}
          loading={loading}
          onPress={onContinue}
          style={{ marginTop: spacing.giant2 }}
        />

        <TermsFooter onPrivacy={() => Linking.openURL(ENV.PRIVACY_URL)} />

        <TouchableOpacity onPress={() => navigation.navigate('PhoneEntry', { mode: 'signup' })} hitSlop={8}>
          <Text style={styles.rebind}>
            {t('New to AppO?')} <Text style={{ color: colors.primary }}>{t('Open an Account')}</Text>
          </Text>
        </TouchableOpacity>

        {/* Reference app's "Tap to Rebind Your Device": moved to a new phone → re-link over SEM
            (mobile_app_change_device_id) after an SMS OTP. The BaaS password sign-in above is
            unchanged; this only re-binds the SEM/switch device id. */}
        <TouchableOpacity onPress={() => navigation.navigate('PhoneEntry', { mode: 'rebind' })} hitSlop={8}>
          <Text style={styles.deviceLink}>{t('Using a new phone?')} <Text style={{ color: colors.primary }}>{t('Rebind this device')}</Text></Text>
        </TouchableOpacity>

        <ProcessingDialog visible={!!migrating} message={migrating || ''} />

        <CountryPicker
          visible={picker}
          selected={country.code}
          onSelect={c => {
            setCountry(c);
            setPicker(false);
          }}
          onClose={() => setPicker(false)}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * Right after a PIN sign-in: offer fingerprint login once per number (a "Not now" is remembered). The PIN stays
 * in this closure only until the scan encrypts it under the fingerprint-bound key.
 */
async function offerFingerprint(cc: string, phone: string, mpin: string) {
  const [st, saved, declined] = await Promise.all([bio.status(), bio.savedLogin(), bio.wasDeclined(phone)]);
  if (!st.fingerprint || declined || (saved && saved.cc === cc && saved.phone === phone)) return;
  showAlert(tr('Use fingerprint next time?'), tr('Sign in with your fingerprint instead of typing your PIN. You can turn this off in Profile.'), [
    { text: tr('Not now'), style: 'cancel', onPress: () => bio.markDeclined(phone) },
    {
      text: tr('Turn on'),
      onPress: () =>
        bio.enable(cc, phone, mpin).then(
          () => showAlert(tr('Fingerprint login is on'), tr('Next time, sign in with your fingerprint.')),
          (e: any) => {
            if (e?.code !== 'CANCELLED') showAlert(tr('Fingerprint login'), e?.message || tr('Fingerprint could not be set up.'));
          },
        ),
    },
  ]);
}

function clean(s: string) {
  return s.replace(/[\s-]/g, '');
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
  logo: { width: 118, height: 80, alignSelf: 'center', marginTop: spacing.m },
  title: { fontSize: 28, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.lg },
  subtitle: { fontSize: 14, lineHeight: 21, color: colors.textSecondary, marginTop: spacing.sm },

  field: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 60,
    borderWidth: 1,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.m,
    backgroundColor: colors.surface,
  },
  input: { flex: 1, fontSize: 14, color: colors.textInput, padding: 0 },

  pwRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.lg },
  pwField: { flex: 1, marginRight: spacing.ms, gap: spacing.ms },
  pwInput: { letterSpacing: 1 },
  pwAction: {
    width: 50,
    height: 60,
    borderWidth: 1,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  pwActionBio: { backgroundColor: colors.surfaceSelected },
  bioHint: { fontSize: 12.5, fontWeight: '700', color: colors.primary, marginTop: spacing.s, textAlign: 'right' },

  errRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: spacing.sm },
  errText: { color: colors.error, fontSize: 12 },

  ccBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: spacing.m },
  cc: { fontSize: 14, color: colors.textInput, fontWeight: '600' },
  divider: { width: 1, height: 26, backgroundColor: colors.borderAlt, marginRight: spacing.m },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.base },
  forgot: { fontSize: 12, color: colors.textSecondary, padding: 2 },
  switchId: { fontSize: 12, color: colors.primary, fontWeight: '700', padding: 2 },
  rebind: { textAlign: 'center', fontSize: 15, fontWeight: '700', color: colors.textSecondary, marginTop: spacing.lg },
  deviceLink: { textAlign: 'center', fontSize: 13, fontWeight: '600', color: colors.textSecondary, marginTop: spacing.giant2 },
});
