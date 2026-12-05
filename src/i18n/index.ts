// i18n/index.ts — English / Spanish, like the old app's language chip (LanguageSelectionActivity: Spanish +
// English; the others it listed were never translated). The English text itself is the key: `t('Welcome Back')`
// returns the Spanish line when Spanish is on and one exists, otherwise the English as written — so a string
// nobody translated yet still reads correctly instead of showing a key.
//
// Components call `const t = useT()` so they re-render when the language changes; `t` outside React (alerts
// fired from a thunk) reads the current language directly. The choice is kept on the phone (`appo_lang_v1`).

import { useCallback, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { es } from './es';

export type Lang = 'en' | 'es';

export const LANGUAGES: { code: Lang; label: string; short: string }[] = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'es', label: 'Español', short: 'ES' },
];

const KEY = 'appo_lang_v1';
let lang: Lang = 'en';
const listeners = new Set<() => void>();

export function getLang(): Lang {
  return lang;
}

export function setLang(next: Lang): void {
  if (next === lang) return;
  lang = next;
  AsyncStorage.setItem(KEY, next).catch(() => {});
  listeners.forEach(l => l());
}

/** App start: read the saved choice. Until it resolves the app is in English. */
export async function loadLang(): Promise<void> {
  try {
    const saved = await AsyncStorage.getItem(KEY);
    if (saved === 'es' || saved === 'en') setLang(saved);
  } catch {
    /* stays English */
  }
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** `{name}`-style placeholders: t('Hello, {name}', { name }) */
export function t(text: string, vars?: Record<string, string | number>): string {
  let out = lang === 'es' ? es[text] ?? text : text;
  if (vars) for (const k of Object.keys(vars)) out = out.split(`{${k}}`).join(String(vars[k]));
  return out;
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang);
}

/** `t` that re-renders its component when the language changes. */
export function useT(): typeof t {
  const current = useLang();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useCallback((text: string, vars?: Record<string, string | number>) => t(text, vars), [current]);
}

export function langLabel(code: Lang = lang): string {
  return LANGUAGES.find(l => l.code === code)?.label ?? 'English';
}
