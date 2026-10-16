// api/baas.ts — AppO Pay BaaS client (Mobile API Documentation v1.1, 2026-09-08).
//
//   Base URL   UAT https://baas.appopay.com · PROD https://baas.appofinancial.com
//   Auth       JWT from POST /api/login → stored as "cp_token", sent as Authorization: Bearer
//   Success    { success: true, ... } or a bare list      Error { error: "message" } + HTTP 4xx/5xx
//
// Observed on UAT (2026-09-10) and handled here: some lists come wrapped
// ({ wallets: [...] }, { success, offers: [...] }), and appo-qr/generate answers { qrCode }
// rather than the documented { qr_string } — see pickList / pickFirst.

import axios, { AxiosError, AxiosRequestConfig } from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ENV } from '../config/env';
import { devLog } from '../utils/devLog';

const TOKEN_KEY = 'cp_token';
const REFRESH_KEY = 'cp_refresh_token';
let token: string | null = null;
let refreshToken: string | null = null;
const listeners = new Set<(t: string | null) => void>();

export const baasToken = {
  get: () => token,
  getRefresh: () => refreshToken,
  /** `refresh` is only written when provided, so a plain `set(token)` never wipes a good one. */
  async set(t: string | null, refresh?: string | null) {
    token = t;
    if (t) await AsyncStorage.setItem(TOKEN_KEY, t);
    else await AsyncStorage.removeItem(TOKEN_KEY);

    if (refresh !== undefined || t === null) {
      refreshToken = t === null ? null : (refresh ?? null);
      if (refreshToken) await AsyncStorage.setItem(REFRESH_KEY, refreshToken);
      else await AsyncStorage.removeItem(REFRESH_KEY);
    }
    listeners.forEach(l => l(t));
  },
  async restore() {
    const [t, r] = await Promise.all([AsyncStorage.getItem(TOKEN_KEY), AsyncStorage.getItem(REFRESH_KEY)]);
    token = t || null;
    refreshToken = r || null;
    return token;
  },
  onChange(l: (t: string | null) => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export class BaasError extends Error {
  constructor(message: string, public status?: number, public body?: any) {
    super(message);
    this.name = 'BaasError';
  }
}

const client = axios.create({
  baseURL: ENV.BAAS_BASE_URL,
  timeout: ENV.REQUEST_TIMEOUT_MS,
  // Sept-22 Mobile App handoff §5. `x-api-channel: mob` is NOT set globally — the handoff scopes it
  // to registration, and the signup calls add it themselves (the `MOB` const in portalApi.ts).
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'x-api-lang': ENV.APP_LANG_HEADER,
    'x-api-version': ENV.APP_API_VERSION_HEADER,
  },
});

client.interceptors.request.use(cfg => {
  // a call may pass its own Authorization (pre-2FA token) or an empty one (public 2FA routes)
  if (cfg.headers.Authorization === undefined && token) cfg.headers.Authorization = `Bearer ${token}`;
  if (cfg.headers.Authorization === '') delete cfg.headers.Authorization;
  if (__DEV__) (cfg as any).metadata = { start: Date.now() }; // drives the ms column
  return cfg;
});

// Dev-only API trace: every BaaS call prints method, path, status, duration and the payload in
// the React Native DevTools console. Stripped from release builds by the __DEV__ guard.
if (__DEV__) {
  const line = (cfg: AxiosRequestConfig) => `${(cfg.method || 'get').toUpperCase()} ${cfg.url}`;
  const took = (cfg: any) => Date.now() - (cfg?.metadata?.start ?? Date.now());
  /** what we actually put on the wire, with the secrets masked (the console is screenshot-shared) */
  const sentBody = (cfg: any) => {
    if (!cfg || cfg.data == null) return undefined;
    let b: any = cfg.data;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch { return b; } }
    if (b && typeof b === 'object') {
      const masked: Record<string, unknown> = { ...b };
      ['pin', 'new_pin', 'confirm_pin', 'password', 'otp', 'cvv', 'cvv2', 'card_num', 'card_number'].forEach(k => {
        if (masked[k] !== undefined) masked[k] = '***';
      });
      return masked;
    }
    return b;
  };
  client.interceptors.response.use(
    r => {
      console.log(`[API] ${line(r.config)} → ${r.status} ${took(r.config)}ms`, { sent: sentBody(r.config), got: r.data });
      // same entry for the on-device console (components/DebugConsole), since the test phone
      // cannot hold a Metro/DevTools connection
      devLog.api(line(r.config), r.status, took(r.config), r.data);
      return r;
    },
    (e: AxiosError<any>) => {
      const st = e.response?.status ?? 'network';
      const title = e.config ? line(e.config) : '?';
      console.log(`[API] ${title} → ${st} ${took(e.config)}ms`, { sent: sentBody(e.config), got: e.response?.data ?? e.message });
      devLog.api(title, st, took(e.config), e.response?.data ?? e.message);
      return Promise.reject(e);
    },
  );
}

/** Server errors come as a string, or — from the social module — as `{ code, message? }`
 *  (e.g. `{ code: 'CHECKOUT_NOT_FOUND' }`). `String()` on the object printed "[object Object]",
 *  so read the message, else turn the code into words. The raw body stays on `BaasError.body`. */
export function errText(x: any): string | null {
  if (!x) return null;
  if (typeof x === 'string') return x;
  if (typeof x === 'object') {
    if (typeof x.message === 'string' && x.message) return x.message;
    if (typeof x.code === 'string' && x.code) {
      const t = x.code.replace(/_/g, ' ').toLowerCase();
      return t.charAt(0).toUpperCase() + t.slice(1);
    }
  }
  return null;
}

function toError(e: unknown): BaasError {
  const err = e as AxiosError<any>;
  const status = err.response?.status;
  const body = err.response?.data;
  const message =
    (body && typeof body === 'object' && (errText(body.error) || errText(body.message))) ||
    (typeof body === 'string' && body.length < 200 && !body.startsWith('<') ? body : null) ||
    (status ? `Request failed (${status})` : noResponse(err));
  return new BaasError(String(message), status, body);
}

/** No HTTP response at all — say which of the two things happened instead of axios's bare
 *  "Network Error": the server took longer than REQUEST_TIMEOUT_MS, or the connection itself failed
 *  (no internet, DNS, TLS — e.g. an Android ≤ 13 phone that does not trust the server's root). */
function noResponse(err: AxiosError<any>): string {
  const host = (() => { try { return new URL(ENV.BAAS_BASE_URL).hostname; } catch { return 'the AppO server'; } })();
  if (err.code === 'ECONNABORTED' || /timeout/i.test(err.message || '')) {
    return `${host} took too long to respond (${Math.round(ENV.REQUEST_TIMEOUT_MS / 1000)} s). Please try again.`;
  }
  return `Could not connect to ${host}. Check your internet connection and try again.`;
}

/** POST /api/v1/auth/refresh { refresh_token } → { token, refresh_token, expires_in }.
 *  The access token lives 7 days and the refresh token 30, so this is the only thing standing
 *  between a returning customer and a forced re-login. One flight at a time: concurrent 401s all
 *  await the same promise instead of each burning the (rotated) refresh token. */
let refreshing: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (refreshing) return refreshing;
  const rt = refreshToken;
  if (!rt) return false;

  refreshing = (async () => {
    try {
      // a bare axios call: no interceptor, no Authorization, so it cannot recurse into run()
      const res = await axios.post(
        `${ENV.BAAS_BASE_URL}/api/v1/auth/refresh`,
        { refresh_token: rt },
        { timeout: ENV.REQUEST_TIMEOUT_MS, headers: { 'Content-Type': 'application/json' } },
      );
      const d: any = res.data;
      if (!d?.token) return false;
      await baasToken.set(d.token, d.refresh_token ?? rt);
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

const NO_REFRESH = /^\/api\/(v1\/)?(login|auth\/(login|refresh|register))/;

async function run<T>(cfg: AxiosRequestConfig, retried = false): Promise<T> {
  try {
    const res = await client.request<T>(cfg);
    const data: any = res.data;
    // a 200 that still carries { success: false, error } is an error
    if (data && typeof data === 'object' && data.success === false) {
      throw new BaasError(errText(data.error) || errText(data.message) || 'Request failed', res.status, data);
    }
    return data as T;
  } catch (e) {
    if (e instanceof BaasError) throw e;
    const err = toError(e);
    const usedStoredToken = !!token && (cfg.headers as any)?.Authorization === undefined;
    if (err.status === 401 && usedStoredToken && !NO_REFRESH.test(cfg.url || '')) {
      // try once to renew, then replay the original call; only give up the session if that fails
      if (!retried && (await refreshSession())) return run<T>(cfg, true);
      await baasToken.set(null);
    }
    throw err;
  }
}

type Headers = Record<string, string>;

export const baas = {
  get: <T = any>(url: string, params?: Record<string, any>, headers?: Headers) =>
    run<T>({ method: 'GET', url, params, headers }),
  post: <T = any>(url: string, data?: Record<string, any>, headers?: Headers) =>
    run<T>({ method: 'POST', url, data, headers }),
  put: <T = any>(url: string, data?: Record<string, any>, headers?: Headers) =>
    run<T>({ method: 'PUT', url, data, headers }),
  patch: <T = any>(url: string, data?: Record<string, any>, headers?: Headers) =>
    run<T>({ method: 'PATCH', url, data, headers }),
  delete: <T = any>(url: string, headers?: Headers) => run<T>({ method: 'DELETE', url, headers }),
};

/** Bare list, or the first array found under one of the given keys. */
export function pickList<T = any>(data: any, ...keys: string[]): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === 'object') {
    for (const k of keys) if (Array.isArray(data[k])) return data[k] as T[];
    for (const v of Object.values(data)) if (Array.isArray(v)) return v as T[];
  }
  return [];
}

/** First defined value among the given keys (documented name first, observed name second). */
export function pickFirst<T = any>(data: any, ...keys: string[]): T | undefined {
  if (!data || typeof data !== 'object') return undefined;
  for (const k of keys) if (data[k] !== undefined && data[k] !== null) return data[k] as T;
  return undefined;
}
