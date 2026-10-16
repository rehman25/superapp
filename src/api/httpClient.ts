// api/httpClient.ts — axios wrapper: builds the envelope, POSTs to
// `${API_BASE_URL}${request_type}` (reference Retrofit @POST(request_type)), unwraps resp_info.
// HTTP error bodies still carry resp_info (the gateway answers 500 + resp_info for business
// rejections), so those are surfaced as ApiError with both httpStatus and respInfo.

import axios, { AxiosError, AxiosInstance } from 'axios';
import { devLog } from '../utils/devLog';
import { ENV } from '../config/env';
import { RequestType } from './endpoints';
import { buildRequest } from './envelope';
import { ApiResponse, RespInfo, errorMessage, isSuccess } from './types';

let authToken: string | null = null;
let refreshToken: string | null = null;
export function setAuthToken(token: string | null, refresh?: string | null) {
  authToken = token;
  if (refresh !== undefined) refreshToken = refresh;
  if (!token) refreshToken = null;
  scheduleKeepAlive();
}

/* ------------------------------------------------------------------ Samilgo token keep-alive */
// Proved on prod 2026-10-15 (scratchpad/renew_probe.py, the user's own login): `mobile_app_renew_token` works
// with a still-valid token (and chains), every renew and every new login kills the previous token, and an
// EXPIRED token (15 min) can NOT be renewed — "Token Validation failed!. Invalid access token." So waiting for
// the next API call to renew (the old behaviour) lets the token die whenever no call happens in its last minute,
// and then nothing but a new sign-in helps. The token is therefore renewed on a timer, 2 min before its `exp`,
// and again when the app comes back to the foreground. When renewing is impossible the session is over:
// `onSessionExpired` (RootNavigator) signs the customer out with a clear message.
let keepAliveTimer: ReturnType<typeof setTimeout> | null = null;
let keepAliveTarget: CallOptions | undefined;
let sessionExpiredHandler: ((reason: string) => void) | null = null;

/** Where `mobile_app_renew_token` goes — the login's own host (set by `authService.switchLogin`). */
export function setKeepAliveTarget(opts?: CallOptions) {
  keepAliveTarget = opts;
}

/** Called once when the Samilgo session cannot be renewed any more (expired, or signed in elsewhere). */
export function onSessionExpired(fn: ((reason: string) => void) | null) {
  sessionExpiredHandler = fn;
}

function sessionOver(reason: string) {
  if (keepAliveTimer) clearTimeout(keepAliveTimer);
  keepAliveTimer = null;
  sessionExpiredHandler?.(reason);
}

function scheduleKeepAlive() {
  if (keepAliveTimer) clearTimeout(keepAliveTimer);
  keepAliveTimer = null;
  const exp = authToken ? jwtExp(authToken) : null;
  if (!exp) return;
  const wait = Math.max(5_000, exp * 1000 - Date.now() - 120_000);
  keepAliveTimer = setTimeout(() => {
    keepAliveTimer = null;
    keepSessionAlive();
  }, wait);
}

/** Renew now if the token is near its end; end the session if it already died. Safe to call any time
 *  (RootNavigator calls it when the app returns to the foreground — JS timers do not run in the background). */
export async function keepSessionAlive(): Promise<void> {
  if (!authToken) return;
  const exp = jwtExp(authToken);
  if (!exp) return;
  const left = exp * 1000 - Date.now();
  if (left <= 0) return sessionOver('Your session has expired. Please sign in again.');
  if (left > 130_000) return scheduleKeepAlive();
  const ok = await renewSamilgoToken(keepAliveTarget);
  if (!ok) sessionOver('Your session has ended. You may have signed in on another device. Please sign in again.');
}
export function getAuthToken() {
  return authToken;
}

const client: AxiosInstance = axios.create({
  baseURL: ENV.API_BASE_URL,
  timeout: ENV.REQUEST_TIMEOUT_MS,
  headers: {
    'Content-Type': 'application/json',
    'x-api-lang': ENV.APP_LANG_HEADER,
    'x-api-channel': ENV.APP_CHANNEL,
    'x-api-version': ENV.APP_API_VERSION_HEADER,
  },
});

// Reference: Authorization is NOT sent for login/register.
const NO_AUTH_TYPES: string[] = [
  RequestType.CUST_LOGIN,
  RequestType.CUST_REGISTER,
  // Super App family: only `cust_enq` is documented as needing the Bearer; register and login are
  // what produce it (docs/19-samilgo-superapp-apis.md).
  RequestType.SUPERAPP_LOGIN,
  RequestType.SUPERAPP_REGISTER,
  // the old app's renew carries the expiring token in request_data, never as a Bearer
  RequestType.RENEW_TOKEN,
];

export class ApiError extends Error {
  constructor(
    public respInfo?: RespInfo,
    message?: string,
    public httpStatus?: number,
  ) {
    super(message || errorMessage(respInfo));
    this.name = 'ApiError';
  }
}

export interface RawResult<T = any> {
  status: number;
  respInfo?: RespInfo<T>;
  data: any;
}

/** Per-call overrides. `baseURL` routes one request family to a different host — see
 *  `ENV.SUPERAPP_BASE_URL`, which exists because the Super App types are deployed only on UAT. */
export interface CallOptions {
  baseURL?: string;
  /**
   * Absolute URL **prefix** to post to instead of `baseURL`. The request type is appended to it, so
   * `https://api.appopay.com/superapp` + `mobile_app_send_otp` →
   * `https://api.appopay.com/superapp/mobile_app_send_otp`.
   *
   * **Why the type is in the path as well as the body.** The gateway dispatches purely on
   * `request_key.request_type` — proved live 2026-10-02 by sending the same body to `/superapp`,
   * `/superapp/<type>` and `<host>/<type>`: identical answers every time, including an identical
   * **success** (`mobile_app_card_product_type` → `rc 0 Approved` on all three). So the path is free
   * to carry anything. It carries the type because the old Kotlin app does the same
   * (`@POST("mobile_app_send_otp")` on a `https://api.appopay.com/` base) and because SEMAlgo's
   * access logs then name the call — otherwise every request we make reads `POST /superapp` and they
   * have to open the payload to tell our calls apart.
   *
   * Verified on both envelope families before switching (`mobile_app_*` and `mobile_superapp_cust_*`).
   */
  endpoint?: string;
  /** Post to this path on the host instead of the request type (old app: `@POST("transaction_report")`
   *  carries `request_type: mobile_app_cust_txn_report`). */
  path?: string;
}

/* ------------------------------------------------------------------ Samilgo token renew */
// The Samilgo access token lives 15 minutes (`access_token_exp "15" MINS`). The old app renews it with
// `mobile_app_renew_token` (LukRequestWorker.refreshToken): header-less plain body, `request_data:
// {auth_token: <current access token>}`, no Bearer, posted to the same gateway → `resp_data.access_token` +
// `refresh_token`. Here it runs (a) shortly before the JWT's `exp`, and (b) once after a call is refused for
// the token, then that call is replayed. One renew at a time (concurrent callers share it).

/** seconds-since-epoch `exp` of a JWT, or null when it is not one */
function jwtExp(token: string): number | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const json = JSON.parse((globalThis as any).atob(b64));
    return typeof json?.exp === 'number' ? json.exp : null;
  } catch {
    return null;
  }
}

/** Did the gateway refuse this call because of the token? (401, ETC.112 "AuthToken is NULL", "Invalid Token",
 *  "Decode token failed", "token expired") */
function isTokenRefusal(e: unknown): boolean {
  if (!(e instanceof ApiError)) return false;
  if (e.httpStatus === 401) return true;
  const ri: any = e.respInfo || {};
  if (String(ri.reject_code || '') === 'ETC.112') return true;
  const text = `${ri.resp_desc || ''} ${ri.app_err_desc || ''} ${ri.reject_short_desc || ''} ${ri.reject_long_desc || ''} ${e.message || ''}`;
  return /token/i.test(text) && /(invalid|expired|decode|null|not found|malformed)/i.test(text);
}

let renewing: Promise<boolean> | null = null;

/** `mobile_app_renew_token` — true when a new access token was installed. */
export function renewSamilgoToken(opts?: CallOptions): Promise<boolean> {
  if (!authToken) return Promise.resolve(false);
  if (!renewing) {
    const old = authToken;
    renewing = sendOnce<Record<string, unknown>, any>(RequestType.RENEW_TOKEN, { auth_token: old }, opts)
      .then(r => {
        const rd: any = r.respInfo?.resp_data ?? r.data?.resp_info?.resp_data;
        const next = rd?.access_token;
        if (!next) return false;
        if (authToken === old) setAuthToken(String(next), rd?.refresh_token ? String(rd.refresh_token) : refreshToken);
        return true;
      })
      .catch(() => false)
      .finally(() => {
        renewing = null;
      });
  }
  return renewing;
}

/** Build + send, renewing the Samilgo token first when it is about to expire and once more when the
 *  gateway refuses the call for its token. Resolves for any HTTP 2xx; throws ApiError otherwise. */
export async function callApiRaw<TReq extends Record<string, unknown>, TRes = any>(
  requestType: string,
  requestData: TReq,
  opts?: CallOptions,
): Promise<RawResult<TRes>> {
  const usesToken = !!authToken && !NO_AUTH_TYPES.includes(requestType);
  if (usesToken) {
    const exp = jwtExp(authToken as string);
    if (exp && exp * 1000 - Date.now() < 60_000) await renewSamilgoToken(opts);
  }
  try {
    return await sendOnce<TReq, TRes>(requestType, requestData, opts);
  } catch (e) {
    if (usesToken && isTokenRefusal(e)) {
      if (await renewSamilgoToken(opts)) return sendOnce<TReq, TRes>(requestType, requestData, opts);
      // the token is dead and cannot be renewed (expired, or another sign-in replaced it) — end the session
      sessionOver('Your session has ended. You may have signed in on another device. Please sign in again.');
    }
    throw e;
  }
}

/** One POST, no renew logic. */
async function sendOnce<TReq extends Record<string, unknown>, TRes = any>(
  requestType: string,
  requestData: TReq,
  opts?: CallOptions,
): Promise<RawResult<TRes>> {
  const body = await buildRequest(requestType, requestData);
  const headers =
    authToken && !NO_AUTH_TYPES.includes(requestType)
      ? { Authorization: `Bearer ${authToken}` }
      : undefined;
  // an empty override means "use the default host", so flipping ENV.SUPERAPP_BASE_URL to '' is enough
  const baseURL = opts?.baseURL || undefined;
  // `endpoint` is a prefix, not a whole URL: the request type is appended, so the path names the call
  // the way the reference app's does. Trailing slashes are tolerated so the setting can be written
  // either way.
  const target = opts?.endpoint
    ? `${opts.endpoint.replace(/\/+$/, '')}/${opts?.path || requestType}`
    : opts?.path || requestType;
  const t0 = Date.now();
  try {
    const res = await client.post<ApiResponse<TRes>>(target, body, { headers, baseURL });
    logSem(requestType, requestData, res.status, res.data, Date.now() - t0, opts?.endpoint ? target : baseURL);
    return { status: res.status, respInfo: res.data?.resp_info, data: res.data };
  } catch (e) {
    const err = e as AxiosError<any>;
    logSem(requestType, requestData, err.response?.status ?? 0, err.response?.data ?? err.message, Date.now() - t0, opts?.endpoint ? target : baseURL);
    if (err.response) {
      const respInfo: RespInfo | undefined = err.response.data?.resp_info;
      throw new ApiError(
        respInfo,
        respInfo ? undefined : bareRefusal(err.response.data, err.response.status),
        err.response.status,
      );
    }
    throw new ApiError(undefined, err.message || 'Network error. Please check your connection.');
  }
}

/**
 * Words for a refusal that carries no `resp_info`. The UMPS engine answers some failures with bare
 * `{"responseCode","responseMsg"}` objects — on prod 2026-10-10 `umps_cpqrc_generation` returned two of them
 * back to back (`…"Empty Response"}{…"Internal Panic Recovered"}`), which is not even valid JSON, so axios
 * hands over a string. Read the last responseMsg out of whatever came back instead of "code: 500".
 */
function bareRefusal(data: unknown, status: number): string {
  const text = typeof data === 'string' ? data : data ? JSON.stringify(data) : '';
  const msgs = [...text.matchAll(/"responseMsg"\s*:\s*"([^"]*)"/g)].map(m => m[1]).filter(Boolean);
  const codes = [...text.matchAll(/"responseCode"\s*:\s*"([^"]*)"/g)].map(m => m[1]);
  if (msgs.length) return `${msgs[msgs.length - 1]} (${codes[codes.length - 1] || status})`;
  const obj: any = typeof data === 'object' ? data : null;
  const words = obj?.message || obj?.error || obj?.app_err_desc;
  return words ? String(words) : `Request failed with code: ${status}`;
}

/** SEM calls do not go through the BaaS axios interceptor, so without this they were invisible in
 *  logcat and in the on-device console — which is why a wrong field could not be seen. Debug builds
 *  only, and the same masking as `api/baas.ts`: PINs, OTPs and card numbers never reach the log. */
function logSem(type: string, data: Record<string, unknown>, status: number, res: any, ms: number, host?: string) {
  if (!__DEV__) return;
  const SECRET = /pin|mpin|otp|password|cvv|card_num|card_number|token/i;
  const sent: Record<string, unknown> = {};
  Object.keys(data || {}).forEach(k => {
    sent[k] = SECRET.test(k) ? '<hidden>' : (data as any)[k];
  });
  const ri = res?.resp_info;
  // The switch answers with secrets inside resp_data: every card's cvv1/cvv2/icvv, the HCE card tokens,
  // the session tokens and the dmk/dek keys (seen on prod, mobile_app_cust_login / _cust_enq 2026-10-05).
  // Scrub them recursively so neither logcat nor the shareable on-device console ever holds them.
  // Masked numbers (mask_card_num) stay — they are what the screens show anyway.
  const SCRUB = /^(cvv\d?|icvv|.*token.*|dek|dmk|.*_kcv|mpin|pin|otp|password|d_card_num|card_number|hash_card_num)$/i;
  const scrub = (v: any): any =>
    Array.isArray(v)
      ? v.map(scrub)
      : v && typeof v === 'object'
      ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SCRUB.test(k) ? '<hidden>' : scrub(x)]))
      : v;
  const got = ri
    ? { resp_code: ri.resp_code, resp_desc: ri.resp_desc, app_err_desc: ri.app_err_desc, resp_data: scrub(ri.resp_data) }
    : scrub(res);
  // name the host when the call was routed off the default, so a UAT-only family is obvious in the log
  const where = host ? ` @${host.replace(/^https?:\/\//, '').replace(/\/$/, '')}` : '';
  const line = `[API] SEM ${type}${where} → ${status || 'network'} ${ms}ms`;
  console.log(line, { sent, got });
  devLog.api(`SEM ${type}`, status || 'network', ms, { sent, got });
}

/** Build + send; returns resp_data on business success, throws ApiError otherwise. */
export async function callApi<TReq extends Record<string, unknown>, TRes = any>(
  requestType: string,
  requestData: TReq,
  opts?: CallOptions,
): Promise<TRes> {
  const r = await callApiRaw<TReq, TRes>(requestType, requestData, opts);
  if (!r.respInfo) return r.data as TRes; // 2xx without an envelope
  if (!isSuccess(r.respInfo)) throw new ApiError(r.respInfo, undefined, r.status);
  return r.respInfo.resp_data as TRes;
}

export { isSuccess, errorMessage };
