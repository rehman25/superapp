// utils/devLog.ts — the app's own on-device console.
//
// The SM-A042F cannot hold a Metro connection (see CLAUDE.md "Metro is unusable…"), so React Native
// DevTools and `adb logcat` on a PC are not always available to the person testing the build. This
// keeps the last `MAX` API calls and errors in memory so `DebugConsoleScreen` can show them on the
// phone itself — no cable, no dev server.
//
// Debug builds only: `record()` is called from `api/baas.ts` behind `__DEV__`, and the floating
// button that opens the screen is mounted behind the same flag, so a release build carries nothing.

export type DevEntryKind = 'api' | 'error' | 'log';

export interface DevEntry {
  id: number;
  at: number;
  kind: DevEntryKind;
  /** "POST /api/v1/signup/login-sync" */
  title: string;
  /** HTTP status, "network", or undefined for a plain log */
  status?: number | string;
  ms?: number;
  /** response / error body, already stringified and truncated */
  body?: string;
  ok: boolean;
}

const MAX = 300;
const BODY_CHARS = 4000;

let seq = 0;
let entries: DevEntry[] = [];
const listeners = new Set<(list: DevEntry[]) => void>();

function emit() {
  const snapshot = entries;
  listeners.forEach(l => l(snapshot));
}

/** Tokens must never be readable from a screenshot of the console. */
const SECRET = /("?(?:token|refresh_token|access_token|authorization|pin|new_pin|confirm_pin|password|otp|cvv|cvv2|card_number|pan)"?\s*[:=]\s*)("[^"]*"|'[^']*'|[^,\s}]+)/gi;

export function stringify(v: unknown): string {
  let s: string;
  if (v == null) s = '';
  else if (typeof v === 'string') s = v;
  else {
    try {
      s = JSON.stringify(v, null, 1);
    } catch {
      s = String(v);
    }
  }
  s = s.replace(SECRET, '$1"<hidden>"');
  return s.length > BODY_CHARS ? `${s.slice(0, BODY_CHARS)}\n… (${s.length - BODY_CHARS} more chars)` : s;
}

export function record(e: Omit<DevEntry, 'id' | 'at'>) {
  const entry: DevEntry = { ...e, id: ++seq, at: Date.now() };
  entries = [entry, ...entries].slice(0, MAX);
  emit();
}

export const devLog = {
  api(title: string, status: number | string, ms: number, body: unknown) {
    const ok = typeof status === 'number' && status >= 200 && status < 400;
    record({ kind: 'api', title, status, ms, body: stringify(body), ok });
  },
  error(title: string, body?: unknown) {
    record({ kind: 'error', title, body: body === undefined ? undefined : stringify(body), ok: false });
  },
  note(title: string, body?: unknown) {
    record({ kind: 'log', title, body: body === undefined ? undefined : stringify(body), ok: true });
  },
  all: () => entries,
  clear() {
    entries = [];
    emit();
  },
  subscribe(l: (list: DevEntry[]) => void) {
    listeners.add(l);
    l(entries);
    return () => {
      listeners.delete(l);
    };
  },
};

/** Mirrors console.error / console.warn into the list, so a JS error is visible on the phone too. */
export function captureConsole() {
  const err = console.error;
  const warn = console.warn;
  console.error = (...args: any[]) => {
    try {
      devLog.error(String(args[0] ?? 'Error'), args.length > 1 ? args.slice(1) : undefined);
    } catch {}
    err(...args);
  };
  console.warn = (...args: any[]) => {
    try {
      const first = String(args[0] ?? '');
      // RN's own noisy deprecation warnings are not worth a row
      if (!/deprecated|Require cycle/i.test(first)) devLog.note(first, args.length > 1 ? args.slice(1) : undefined);
    } catch {}
    warn(...args);
  };
}

/** One line per entry — what the Share button sends. */
export function asText(list: DevEntry[]): string {
  const t = (ms: number) => new Date(ms).toISOString().slice(11, 19);
  return list
    .slice()
    .reverse()
    .map(e => {
      const head = `${t(e.at)}  ${e.kind === 'api' ? `${e.title} → ${e.status} ${e.ms}ms` : e.title}`;
      return e.body ? `${head}\n${e.body}` : head;
    })
    .join('\n\n');
}
