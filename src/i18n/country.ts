// i18n/country.ts — the country shown on Home's top-right chip (Moe 2026-10-25: "what happened to the GPS for the
// country in the top right corner"). The old app never had a real GPS lookup (its `gps` field is the hardcoded
// "+37.12/-121.23"), so this reads where the phone is without a location permission: the mobile network the phone
// is on right now (TelephonyManager.networkCountryIso — roaming shows the visited country), else the SIM's
// country, else the signed-in number's dial code. A country the customer picks by hand wins and is kept on the
// phone (`appo_country_v1`); "Use my location" drops it again.

import { NativeModules } from 'react-native';
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { COUNTRIES, Country, DEFAULT_COUNTRY } from '../data/countries';

const KEY = 'appo_country_v1';
const Native = NativeModules.AppoDevice as { networkCountry(): Promise<string> } | undefined;

let current: Country = DEFAULT_COUNTRY;
let manual = false;
const listeners = new Set<() => void>();

const byIso = (iso?: string | null) => (iso ? COUNTRIES.find(c => c.code === iso.toUpperCase()) : undefined);
/** longest dial code first, so +1 does not swallow +1-868 */
const byDial = (cc?: string | null) => {
  const d = String(cc || '').replace(/\D/g, '');
  if (!d) return undefined;
  return [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length).find(c => d === c.dial);
};

function emit(next: Country) {
  if (next.code === current.code) return;
  current = next;
  listeners.forEach(l => l());
}

export function getCountry(): Country {
  return current;
}

export function isManualCountry(): boolean {
  return manual;
}

/** The customer picked a country on the chip. */
export function pickCountry(c: Country): void {
  manual = true;
  AsyncStorage.setItem(KEY, c.code).catch(() => {});
  emit(c);
}

/** Network → SIM → the signed-in number's dial code. Never asks for a permission. */
export async function detectCountry(phoneCc?: string | null): Promise<Country> {
  let iso = '';
  try {
    iso = (await Native?.networkCountry()) || '';
  } catch {
    /* no telephony (tablet / emulator without SIM) */
  }
  return byIso(iso) || byDial(phoneCc) || DEFAULT_COUNTRY;
}

/** "Use my location" — forget the hand-picked country and detect again. */
export async function resetToDetectedCountry(phoneCc?: string | null): Promise<Country> {
  manual = false;
  AsyncStorage.removeItem(KEY).catch(() => {});
  const c = await detectCountry(phoneCc);
  emit(c);
  return c;
}

/** App start / after sign-in: the saved pick, else detection. */
export async function loadCountry(phoneCc?: string | null): Promise<void> {
  try {
    const saved = byIso(await AsyncStorage.getItem(KEY));
    if (saved) {
      manual = true;
      emit(saved);
      return;
    }
  } catch {
    /* fall through to detection */
  }
  emit(await detectCountry(phoneCc));
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useCountry(): Country {
  return useSyncExternalStore(subscribe, getCountry, getCountry);
}
