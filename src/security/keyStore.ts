// security/keyStore.ts — in-memory + persisted DMK/DEK cache.
// Keys arrive via cms_mapp_get_dmk / cms_mapp_get_dek, and are refreshed from the
// key_info block returned by register/login. Persisted so secured calls survive
// app restarts (until a refresh is required).

import AsyncStorage from '@react-native-async-storage/async-storage';
import { computeKcv, tripleDesDecryptHex } from './crypto';

const STORAGE_KEY = '@appo/keys';

interface KeyState {
  clearDmkHex?: string;
  clearDekHex?: string;
}

let state: KeyState = {};

/**
 * KCV check as SEMAlgo's TSD v1.10 describes it: 3DES-encrypt 16 zeros with the key, compare. The switch
 * sends `dmk_kcv` as the full 16-hex block ("6189D978B491C8E6") and `dek_kcv` as the first 6 hex
 * ("B92422"), so the comparison is on the common prefix rather than exact length.
 */
function kcvMatches(keyHex: string, expectedKcv: string): boolean {
  const got = computeKcv(keyHex).toUpperCase(); // first 6 hex of the block
  const want = String(expectedKcv || '').toUpperCase();
  return want.startsWith(got) || got.startsWith(want);
}

export const keyStore = {
  get dek(): string | undefined {
    return state.clearDekHex;
  },
  get dmk(): string | undefined {
    return state.clearDmkHex;
  },
  hasKeys(): boolean {
    return !!state.clearDmkHex && !!state.clearDekHex;
  },

  /** Set the clear DMK (from get_dmk / key_info). Optionally verify its KCV. */
  setDmk(clearDmkHex: string, expectedKcv?: string): void {
    if (expectedKcv && !kcvMatches(clearDmkHex, expectedKcv)) {
      throw new Error('DMK KCV mismatch');
    }
    state.clearDmkHex = clearDmkHex;
  },

  /** Ingest an encrypted DEK (from get_dek / key_info): decrypt with the clear DMK, verify KCV. */
  setEncryptedDek(encDekHex: string, expectedKcv?: string): void {
    if (!state.clearDmkHex) throw new Error('DMK not set');
    const clearDek = tripleDesDecryptHex(encDekHex, state.clearDmkHex);
    if (expectedKcv && !kcvMatches(clearDek, expectedKcv)) {
      throw new Error('DEK KCV mismatch');
    }
    state.clearDekHex = clearDek;
  },

  /** Directly set already-clear keys (e.g. from a trusted key_info). */
  setClearKeys(dmkHex?: string, dekHex?: string): void {
    if (dmkHex) state.clearDmkHex = dmkHex;
    if (dekHex) state.clearDekHex = dekHex;
  },

  async persist(): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  },
  async restore(): Promise<void> {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        state = JSON.parse(raw);
      } catch {
        state = {};
      }
    }
  },
  async clear(): Promise<void> {
    state = {};
    await AsyncStorage.removeItem(STORAGE_KEY);
  },
};
