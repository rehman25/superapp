// services/biometric.ts — fingerprint login and "verify it's you" (native `AppoDevice`, Android only).
//
// Fingerprint login: a Samilgo sign-in always needs the Mobile PIN (`mobile_app_cust_login`), and its token lives
// 15 minutes and dies on every renew / new sign-in, so a token cannot be kept to sign in again. Instead, after a
// PIN sign-in the customer may turn fingerprint login on: the PIN is encrypted under a Keystore key only their
// fingerprint unlocks. Next time one scan gives the PIN back and the normal sign-in runs, exactly as if typed.
// Only the number it belongs to is kept in plain storage (`appo_bio_login_meta_v1`) — never the PIN.
//
// Turned off (and the encrypted PIN deleted) when: a new fingerprint is added to the phone (Android invalidates
// the key), the PIN is reset (Forgot PIN), the saved PIN is refused at sign-in, or the customer switches it off.

import { NativeModules, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { t } from '../i18n';

interface NativeDevice {
  biometricStatus(): Promise<{ fingerprint: boolean; deviceLock: boolean; enrolled: boolean; reason: string | null }>;
  enroll(secret: string, title: string, subtitle: string, cancel: string): Promise<boolean>;
  unlock(title: string, subtitle: string, cancel: string): Promise<string>;
  clear(): Promise<boolean>;
  verifyUser(title: string, subtitle: string): Promise<boolean>;
}

const Native = (Platform.OS === 'android' ? NativeModules.AppoDevice : undefined) as NativeDevice | undefined;

const META_KEY = 'appo_bio_login_meta_v1';
const DECLINED_KEY = 'appo_bio_declined_v1';

export interface BioStatus {
  /** a strong fingerprint is set up and usable */
  fingerprint: boolean;
  /** the phone has a fingerprint or a screen-lock PIN / pattern (for "verify it's you") */
  deviceLock: boolean;
  reason: string | null;
}

export interface SavedLogin {
  cc: string;
  phone: string;
}

/** CANCELLED = the customer closed the prompt — say nothing; anything else is worth showing. */
export class BioError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

const wrap = (e: any) => new BioError(String(e?.code || 'FAILED'), String(e?.message || t('Fingerprint could not be read.')));

export async function status(): Promise<BioStatus> {
  if (!Native) return { fingerprint: false, deviceLock: false, reason: t('Fingerprint is not available on this phone.') };
  try {
    const s = await Native.biometricStatus();
    return { fingerprint: s.fingerprint, deviceLock: s.deviceLock, reason: s.reason };
  } catch {
    return { fingerprint: false, deviceLock: false, reason: t('Fingerprint is not available on this phone.') };
  }
}

/** The number fingerprint login is on for, or null. */
export async function savedLogin(): Promise<SavedLogin | null> {
  if (!Native) return null;
  try {
    const [raw, s] = await Promise.all([AsyncStorage.getItem(META_KEY), Native.biometricStatus()]);
    if (!raw || !s.enrolled) return null;
    const m = JSON.parse(raw) as SavedLogin;
    return m.phone ? m : null;
  } catch {
    return null;
  }
}

/** After a PIN sign-in: one scan, then the PIN is kept encrypted for this number. */
export async function enable(cc: string, phone: string, mpin: string): Promise<void> {
  if (!Native) throw new BioError('FAILED', t('Fingerprint is not available on this phone.'));
  try {
    await Native.enroll(mpin, t('Turn on fingerprint login'), t('Scan your fingerprint to confirm'), t('Cancel'));
  } catch (e) {
    throw wrap(e);
  }
  await AsyncStorage.setItem(META_KEY, JSON.stringify({ cc, phone }));
  await AsyncStorage.removeItem(DECLINED_KEY).catch(() => {});
}

/** One scan → the Mobile PIN to sign in with. INVALIDATED clears everything (new fingerprint on the phone). */
export async function unlockPin(): Promise<string> {
  if (!Native) throw new BioError('FAILED', t('Fingerprint is not available on this phone.'));
  try {
    return await Native.unlock(t('Sign in to AppO'), t('Use your fingerprint'), t('Use PIN'));
  } catch (e: any) {
    if (e?.code === 'INVALIDATED' || e?.code === 'NOT_ENROLLED') await disable();
    throw wrap(e);
  }
}

export async function disable(): Promise<void> {
  await AsyncStorage.removeItem(META_KEY).catch(() => {});
  try {
    await Native?.clear();
  } catch {
    /* nothing saved */
  }
}

/** The customer said "Not now" for this number — do not ask after every sign-in. */
export async function markDeclined(phone: string): Promise<void> {
  await AsyncStorage.setItem(DECLINED_KEY, phone).catch(() => {});
}

export async function wasDeclined(phone: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(DECLINED_KEY)) === phone;
  } catch {
    return false;
  }
}

/** Profile → turn it on: ask again at the next PIN sign-in. */
export async function askAgain(): Promise<void> {
  await AsyncStorage.removeItem(DECLINED_KEY).catch(() => {});
}

/** Fingerprint, or the phone's own screen-lock PIN / pattern — the NFC tab's "verify it's you". */
export async function verifyUser(title: string, subtitle: string): Promise<void> {
  if (!Native) throw new BioError('FAILED', t('Verification is not available on this phone.'));
  try {
    await Native.verifyUser(title, subtitle);
  } catch (e) {
    throw wrap(e);
  }
}
