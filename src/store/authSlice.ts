// store/authSlice.ts — session state + the portal's sign-in flow (email + password, then
// the authenticator / backup-code step when 2FA is on for the account and this device is
// not trusted yet). `profile` is the legacy CustomerProfile some older screens still read;
// it is derived from the portal session and goes away as those screens are rebuilt.

import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import * as portalAuth from '../services/portalAuth';
import * as auth from '../services/authService';
import * as superapp from '../services/superapp';
import * as backend from '../services/authBackend';
import type { Pending2fa } from '../services/portalAuth';
import type { PortalUser } from '../services/portalApi';
import { clearSession, loadSession, setUser } from './sessionSlice';
import { setAuthToken } from '../api/httpClient';
import { keyStore } from '../security/keyStore';
import type { CustomerProfile } from '../api/types';

export type AuthStatus = 'idle' | 'loading' | 'error';

interface AuthState {
  isAuthenticated: boolean;
  token: string | null;
  user: PortalUser | null;
  profile: CustomerProfile | null; // legacy shape for not-yet-rebuilt screens
  pending2fa: Pending2fa | null;
  /** signed in through SEM, so BaaS-backed screens have no session */
  semOnly: boolean;
  /** last `mobile_app_cust_enq` failure, shown on Home instead of a silent zero balance */
  semEnqError: string | null;
  phoneCc: string; // sign-up flow
  phone: string;
  status: AuthStatus;
  error: string | null;
}

const initialState: AuthState = {
  isAuthenticated: false,
  semOnly: false,
  semEnqError: null,
  token: null,
  user: null,
  profile: null,
  pending2fa: null,
  phoneCc: '+507',
  phone: '',
  status: 'idle',
  error: null,
};

interface Finalized {
  token: string;
  user: PortalUser;
  profile: CustomerProfile | null;
}

/** Token accepted → load the portal data, then derive the legacy profile. */
async function finalize(dispatch: any, token: string, user: PortalUser): Promise<Finalized> {
  dispatch(setUser(user));
  await dispatch(loadSession({ user }));
  return { token, user, profile: null };
}

export const signIn = createAsyncThunk(
  'auth/signIn',
  async (args: { email?: string; phone?: string; password: string }, { dispatch, rejectWithValue }) => {
    try {
      const r = args.phone
        ? await portalAuth.signInWithPhone(args.phone, args.password)
        : await portalAuth.signIn(args.email || '', args.password);
      if (r.needs2fa) return { needs2fa: true as const, pending: r.pending };
      const f = await finalize(dispatch, r.token, r.user);
      return { needs2fa: false as const, ...f };
    } catch (e: any) {
      return rejectWithValue(e?.message || 'Login failed');
    }
  },
);

/**
 * Mobile + 6-digit PIN on **BaaS** (`/signup/login-sync`). Used only when `ENV.USE_BAAS_AUTH` is
 * true; the switch-only path is `signInWithMpin` below. The difference that matters to the rest of
 * the app: this one opens a real `cp_token` session, so every BaaS-backed screen works and
 * `semOnly` stays false.
 */
export const signInWithPin = createAsyncThunk(
  'auth/signInWithPin',
  async (args: { mobile: string; cc: string; pin: string }, { dispatch, rejectWithValue }) => {
    try {
      const r = await portalAuth.signInWithPin(args.mobile, args.cc, args.pin);
      if (r.needs2fa) return { needs2fa: true as const, pending: r.pending };
      const f = await finalize(dispatch, r.token, r.user);
      return { needs2fa: false as const, ...f };
    } catch (e: any) {
      return rejectWithValue(e?.message || 'Sign-in failed');
    }
  },
);

/**
 * Mobile + MPIN on the **Samilgo gateway**. Which request type depends on `ENV.AUTH_BACKEND`:
 *
 *   'superapp' → `mobile_superapp_cust_login` (SEMAlgo's Technical Specification Document V1.0,
 *                docs/19-samilgo-superapp-apis.md) — the family the backend team asked us to follow.
 *   'switch'   → `mobile_app_cust_login`, the older family.
 *
 * Both answer with a `CustomerProfile` and a **SEM token only**, so the reducer is shared and
 * `semOnly` is set either way. The BaaS path is the separate `signInWithPin` above.
 */
export const signInWithMpin = createAsyncThunk(
  'auth/signInWithMpin',
  async (args: { mobile: string; mpin: string; rebind?: boolean }, { rejectWithValue }) => {
    try {
      if (args.rebind) await auth.changeDevice(args.mobile, backend.gatewayTarget()).catch(() => {});
      const profile = backend.USE_SUPERAPP_AUTH
        ? await superapp.login(args.mobile, args.mpin)
        : await auth.switchLogin(args.mobile, args.mpin, backend.gatewayTarget());
      if (!profile) throw new Error('Sign-in did not return a profile.');
      // The old app's next call after a login: Home runs mobile_app_cust_enq {inst_id, mobile} with the
      // login's Bearer, for the cards and their wallet balances (HomeLandingActivity1.getCustRequest).
      // It never blocks the sign-in — a failed enquiry is reported on Home and retried by pull-to-refresh.
      try {
        const enq = backend.USE_SUPERAPP_AUTH
          ? await superapp.enquiry(args.mobile)
          : await auth.custEnq(args.mobile, backend.gatewayTarget());
        return { profile: superapp.stripCardSecrets({ ...profile, ...enq } as CustomerProfile), enqError: null };
      } catch (e: any) {
        return { profile: superapp.stripCardSecrets(profile), enqError: e?.message || 'Your cards could not be loaded.' };
      }
    } catch (e: any) {
      const msg = e?.message || 'Sign-in failed';
      return rejectWithValue(/bind/i.test(msg) ? `DEVICE_BINDING:${msg}` : msg);
    }
  },
);

export const verify2fa = createAsyncThunk(
  'auth/verify2fa',
  async (args: { code: string; backup?: boolean }, { getState, dispatch, rejectWithValue }) => {
    const p = (getState() as any).auth.pending2fa as Pending2fa | null;
    if (!p) return rejectWithValue('Session expired — please sign in again.');
    try {
      const r = args.backup ? await portalAuth.completeBackup(p, args.code) : await portalAuth.complete2fa(p, args.code);
      return await finalize(dispatch, r.token, r.user);
    } catch (e: any) {
      return rejectWithValue(e?.message || 'Invalid code');
    }
  },
);

/** App start: reuse the stored cp_token when /me still accepts it. */
export const restoreSession = createAsyncThunk('auth/restore', async (_: void, { dispatch }) => {
  const r = await portalAuth.restore();
  if (!r) return null;
  return finalize(dispatch, r.token, r.user);
});

export const logout = createAsyncThunk('auth/logout', async (_: void, { dispatch }) => {
  dispatch(clearSession());
  setAuthToken(null);
  keyStore.clear();
  superapp.forgetCardSecrets();
  await portalAuth.signOut().catch(() => {});
});

/**
 * Re-run mobile_app_cust_enq for a Samilgo (Mobile PIN) session — Home's pull-to-refresh, like the old
 * app's `updateBalance()` on resume. Uses the number the customer signed in with.
 */
export const loadSemProfile = createAsyncThunk('auth/loadSemProfile', async (_: void, { getState, rejectWithValue }) => {
  const st = (getState() as any).auth as AuthState;
  const mobile = (st.profile?.primary_mobile_num || st.phone || '').replace(/\D/g, '');
  if (!mobile) return rejectWithValue('No mobile number for this session.');
  try {
    return backend.USE_SUPERAPP_AUTH
      ? await superapp.enquiry(mobile)
      : await auth.custEnq(mobile, backend.gatewayTarget());
  } catch (e: any) {
    return rejectWithValue(e?.message || 'Your cards could not be loaded.');
  }
});

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setPhone(state, action: PayloadAction<{ cc?: string; phone?: string }>) {
      if (action.payload.cc !== undefined) state.phoneCc = action.payload.cc;
      if (action.payload.phone !== undefined) state.phone = action.payload.phone;
    },
    /** legacy: older screens refresh the CustomerProfile they render */
    setSession(state, action: PayloadAction<CustomerProfile>) {
      state.profile = action.payload;
      state.isAuthenticated = true;
      state.status = 'idle';
      state.error = null;
    },
    clearError(state) {
      state.error = null;
    },
    cancel2fa(state) {
      state.pending2fa = null;
      state.status = 'idle';
      state.error = null;
    },
  },
  extraReducers: b => {
    const pending = (s: AuthState) => {
      s.status = 'loading';
      s.error = null;
    };
    const rejected = (s: AuthState, a: any) => {
      s.status = 'error';
      s.error = (a.payload as string) || a.error?.message || 'Login failed';
    };
    const open = (s: AuthState, f: Finalized) => {
      s.status = 'idle';
      s.error = null;
      s.pending2fa = null;
      s.token = f.token;
      s.user = f.user;
      s.profile = f.profile;
      s.isAuthenticated = true;
    };
    b.addCase(signIn.pending, pending)
      .addCase(signIn.rejected, rejected)
      .addCase(signIn.fulfilled, (s, a) => {
        if (a.payload.needs2fa) {
          s.status = 'idle';
          s.pending2fa = a.payload.pending;
          return;
        }
        open(s, a.payload);
      })
      .addCase(verify2fa.pending, pending)
      .addCase(verify2fa.rejected, rejected)
      .addCase(verify2fa.fulfilled, (s, a) => open(s, a.payload))
      .addCase(restoreSession.fulfilled, (s, a) => {
        if (a.payload) open(s, a.payload);
      })
      // BaaS mobile + PIN: a full session, so `semOnly` is cleared rather than set
      .addCase(signInWithPin.pending, pending)
      .addCase(signInWithPin.rejected, rejected)
      .addCase(signInWithPin.fulfilled, (s, a) => {
        if (a.payload.needs2fa) {
          s.status = 'idle';
          s.pending2fa = a.payload.pending;
          return;
        }
        open(s, a.payload);
        s.semOnly = false;
      })
      .addCase(signInWithMpin.pending, s => { s.status = 'loading'; s.error = null; })
      .addCase(signInWithMpin.fulfilled, (s, a) => {
        s.status = 'idle';
        s.profile = a.payload.profile;
        s.semEnqError = a.payload.enqError;
        s.isAuthenticated = true;
        s.semOnly = true;
        s.error = null;
      })
      .addCase(signInWithMpin.rejected, (s, a) => { s.status = 'error'; s.error = a.payload as string; })
      .addCase(loadSemProfile.fulfilled, (s, a) => {
        // keep what only the login returns (token_info, key_info), take everything else fresh
        s.profile = superapp.stripCardSecrets({ ...(s.profile || {}), ...a.payload } as CustomerProfile);
        s.semEnqError = null;
      })
      .addCase(loadSemProfile.rejected, (s, a) => { s.semEnqError = (a.payload as string) || 'Your cards could not be loaded.'; })
      .addCase(logout.fulfilled, () => initialState)
      .addCase(logout.rejected, () => initialState);
  },
});

export const { setPhone, setSession, clearError, cancel2fa } = authSlice.actions;

export default authSlice.reducer;
