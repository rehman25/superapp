// store/signupSlice.ts — registration state.
//
// **Signup runs on Samilgo (SEM) production** since 2026-09-28 (user: "login, signup, forget pin,
// rebind sirf semilgo production per hi chalega"), exactly like the client's own Kotlin app:
//
//   cust_validation → send_otp (SMS) → verify_otp → [details] → didit session → verification
//     → mobile_app_cust_register (carries didit_session_info + the MPIN) → switch sign-in
//
// Two consequences of that order, both different from the BaaS flow this replaces:
//
//   • **KYC runs BEFORE the register call**, because `didit_session_info` is part of the register
//     body. The auth stack is therefore SignupDetails → Kyc* → CreatePin, not the other way round.
//   • Nothing BaaS is called here (user 2026-09-29: "baas ka use hi nahi karo") — after a successful
//     register the PIN screen signs in on the switch, exactly like the Login screen does.
//
// The card is not chosen during signup: the register body takes the switch's first active card
// product (`mobile_app_card_product_type`), and `RequestCard` stays the screen for ordering one.
//
// **Which backend** is decided in one place — `services/authBackend.ts` / `ENV.USE_BAAS_AUTH`.
// With the flag on, the BaaS flow comes back instead: check-phone → send-otp (WhatsApp) →
// verify-otp → create-pin (registers AND opens the session) → kyc-session → kyc-status, i.e. the
// KYC steps move to *after* this screen. `backend.KYC_BEFORE_PIN` is what the screens navigate by.

import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import { portal, SignupSession } from '../services/portalApi';
import * as sem from '../services/authService';
import * as backend from '../services/authBackend';
import * as superapp from '../services/superapp';
import { baasToken } from '../api/baas';
import { getDeviceNo } from '../utils/device';
import { DEFAULT_COUNTRY } from '../data/countries';
import { parseDobToDDMMYYYY } from '../utils/format';
import { nationalNumber } from '../utils/validators';
import type { DiditVerification } from '../api/types';
import { cleanAddress } from '../services/profileSem';

export type DocType = 'Passport' | 'National Identity' | 'Driver License';

export interface SignupForm {
  // Phone
  countryCode: string; // ISO-2 → request `country`
  countryName: string;
  phoneCc: string; // "+507" → request `country_code`
  mobile: string;
  // KYC
  docType: DocType | '';
  identityType: string;
  // Details
  custName: string;
  email: string;
  nationalId: string;
  dob: string; // DDMMYYYY
  gender: string; // M | F | O
  maritalStatus: string; // M | S | D | W
  address: string;
  isPep: boolean;
  // Card Info (old app's signup step 2): the virtual card product + the name printed on it
  nameOnCard: string;
  bin: string;
  subproductId: string;
  productId: string;
  productName: string;
  // "Do you have appO Card?" — Yes registers with that card (mobile_app_new_cust_instcard_register)
  hasCard: boolean;
  cardNum: string;
  cardExpiry: string; // MMYY
  cardCvv: string;
  // PIN
  mpin: string;
}

interface SignupState {
  form: SignupForm;
  phoneVerified: boolean;
  /** create-pin succeeded — the customer exists and `baasToken` holds their session */
  registered: boolean;
  session: SignupSession | null;
  /** Didit session URL for the KYC WebView */
  kycUrl: string | null;
  /** the switch's Didit session — goes into mobile_app_cust_register as `didit_session_info` */
  kycSession: { session_id: string; session_number: number | string; workflow_id: string } | null;
  /** callback URL prefix from the Didit session (old app: resp_data.callback) */
  kycCallback: string | null;
  kycStatus: string;
  verification: DiditVerification | null;
  kycPreview: boolean;
  status: 'idle' | 'loading' | 'error';
  error: string | null;
}

const emptyForm: SignupForm = {
  countryCode: DEFAULT_COUNTRY.code,
  countryName: DEFAULT_COUNTRY.name,
  phoneCc: `+${DEFAULT_COUNTRY.dial}`,
  mobile: '',
  docType: '',
  identityType: '',
  custName: '',
  email: '',
  nationalId: '',
  dob: '',
  gender: '',
  maritalStatus: '',
  address: '',
  isPep: false,
  nameOnCard: '',
  bin: '',
  subproductId: '',
  productId: '',
  productName: '',
  hasCard: false,
  cardNum: '',
  cardExpiry: '',
  cardCvv: '',
  mpin: '',
};

const initialState: SignupState = {
  form: emptyForm,
  phoneVerified: false,
  registered: false,
  session: null,
  kycUrl: null,
  kycSession: null,
  kycCallback: null,
  kycStatus: '',
  verification: null,
  kycPreview: false,
  status: 'idle',
  error: null,
};

/** Step 1 — `mobile_app_cust_validation`: does the switch already know this number?
 *  `exists: true` means "go and log in". */
export const doCheckPhone = createAsyncThunk(
  'signup/checkPhone',
  async (args: { mobile: string; cc: string }, { rejectWithValue }) => {
    try {
      const exists = await backend.isRegistered(nationalNumber(args.mobile), args.cc, 'signup');
      return { exists, redirect: exists ? 'login' : 'signup', next_step: exists ? 'login' : 'send_otp' };
    } catch (e: any) {
      return rejectWithValue(e?.message || 'Could not check this number');
    }
  },
);

/** Step 2 — `mobile_app_send_otp`. The switch sends an **SMS**, not WhatsApp. */
export const doSendOtp = createAsyncThunk(
  'signup/sendOtp',
  async (args: { mobile: string; cc: string }, { rejectWithValue }) => {
    try {
      return await backend.sendOtp(nationalNumber(args.mobile), args.cc, 'signup');
    } catch (e: any) {
      return rejectWithValue(e?.message || 'Failed to send the code');
    }
  },
);

/** Step 3 — `mobile_app_verify_otp`. */
export const doVerifyOtp = createAsyncThunk(
  'signup/verifyOtp',
  async (args: { mobile: string; cc: string; otp: string }, { rejectWithValue }) => {
    try {
      return await backend.verifyOtp(nationalNumber(args.mobile), args.cc, args.otp, 'signup');
    } catch (e: any) {
      return rejectWithValue(e?.message || 'Incorrect or expired code');
    }
  },
);

/** Step 4 — Didit session on the switch (`mobile_app_get_didit_session`). Its ids are kept, because
 *  the register call below has to carry them as `didit_session_info`. */
export const doKycSession = createAsyncThunk('signup/kycSession', async (_: void, { rejectWithValue }) => {
  try {
    const s = await backend.kycSession();
    if (!s?.url) throw new Error('No verification session was returned.');
    return s;
  } catch (e: any) {
    return rejectWithValue(e?.message || 'Could not start the identity check');
  }
});

/** Step 5 — `mobile_app_get_didit_verification_status`, polled until Approved or Declined. */
export const doKycStatus = createAsyncThunk('signup/kycStatus', async (_: void, { getState, rejectWithValue }) => {
  const sid = (getState() as any).signup.kycSession?.session_id as string | undefined;
  if (!sid && !backend.USE_BAAS_SIGNUP) return rejectWithValue('No verification session to check.');
  try {
    // already normalised to verified | declined | pending by the backend layer
    return await backend.kycStatus(sid);
  } catch (e: any) {
    return rejectWithValue(e?.message || 'Could not read the verification status');
  }
});

/** Old app (CustomPinFragment.getSessionData): read the Didit result once — it prefills the details and
 *  its `workflow_id` / `session_number` go into the register call. Resolves the normalised status. */
export const doKycVerification = createAsyncThunk(
  'signup/kycVerification',
  async (_: void, { getState, rejectWithValue }) => {
    const sid = (getState() as any).signup.kycSession?.session_id as string | undefined;
    try {
      const v = await backend.kycVerification(sid);
      return { verification: v, status: backend.normaliseKyc(v?.status) };
    } catch (e: any) {
      return rejectWithValue(e?.message || 'Could not read the verification status');
    }
  },
);

/** Step 6 — `mobile_app_cust_register` on the switch (the whole form + the Didit session + the MPIN),
 *  The switch is authoritative: if it refuses, nothing is created and no session is opened. */
export const doCreatePin = createAsyncThunk(
  'signup/createPin',
  async (_: void, { getState, rejectWithValue }) => {
    const st = (getState() as any).signup;
    const f = st.form as SignupForm;
    const kyc = st.kycSession as { session_id: string; session_number: number | string; workflow_id: string } | null;
    const mobile = nationalNumber(f.mobile);
    try {
      // --- Super App path (ENV.AUTH_BACKEND = 'superapp') ------------------------------------
      // SEMAlgo's Technical Specification Document V1.0 (docs/19-samilgo-superapp-apis.md), the
      // family the backend team asked us to follow. `mobile_superapp_cust_register` carries
      // `name_on_card` and, unlike the switch's register, **no `didit_session_info`** — verified
      // live 2026-10-02 that it validates inst_id → cust_name → email and never asks for a KYC
      // session or a verified OTP. So no Didit ids are sent and KYC is not part of this flow.
      // The response brings `key_info` + `token_info`, which `superapp.register` absorbs; the PIN
      // screen then signs in with `mobile_superapp_cust_login`, exactly like the switch path.
      if (backend.USE_SUPERAPP_AUTH) {
        const profile = await superapp.register({
          custName: f.custName,
          phoneCc: f.phoneCc,
          originCountry: f.countryName || f.countryCode,
          isPep: f.isPep,
          identityType: f.identityType || f.docType || 'Identity Card',
          mobile,
          // the doc carries both; the switch's register has no `name_on_card` at all
          nameOnCard: f.custName,
          email: f.email,
          address: f.address,
          dob: f.dob,
          nationalId: f.nationalId,
          gender: f.gender,
          maritalStatus: f.maritalStatus,
          country: f.countryCode,
          mpin: f.mpin,
        });
        return { profile } as any;
      }

      // --- BaaS path (ENV.USE_BAAS_AUTH) -----------------------------------------------------
      // `create-pin` IS the registration on BaaS, and it returns the session; KYC then runs
      // against that token, so this screen is followed by KycDocType rather than preceded by it.
      if (backend.USE_BAAS_SIGNUP) {
        const s = await portal.signup.createPin({
          phone: mobile,
          country_code: f.phoneCc,
          pin: f.mpin,
          confirm_pin: f.mpin,
          full_name: f.custName.trim().replace(/\s+/g, ' '),
          email: f.email.trim(),
          dob: f.dob, // DDMMYYYY, same as the switch
          national_id: f.nationalId.replace(/[^a-zA-Z0-9]/g, ''),
          gender: (f.gender || 'O').charAt(0).toUpperCase(),
          marital_status: (f.maritalStatus || 'S').charAt(0).toUpperCase(),
          address: f.address.replace(/\s+/g, ' ').trim(),
          country: f.countryCode,
          // the v5.0 doc's create-pin body carries `name_on_card` alongside `full_name` (the virtual
          // card is prepared by this call). Unlike the switch's register, which has no such field.
          name_on_card: f.custName.trim().replace(/\s+/g, ' '),
          is_pep: f.isPep,
          identity_type: (f.identityType || f.docType || 'Identity Card').replace(/[^a-zA-Z0-9 ]/g, ''),
          device_no: await getDeviceNo(),
        });
        if (!s?.token) throw new Error(s?.error || 'Registration did not return a session.');
        // kyc-session / kyc-status need this token immediately
        await baasToken.set(s.token, s.refresh_token ?? null);
        return s as any;
      }

      // Old app, "Do you have appO Card? Yes" → register with that card instead (CustSignUp.makeNewRequest)
      if (backend.OLD_APP_SIGNUP && f.hasCard) {
        const profile = await sem.registerWithInstCard(
          {
            cust_name: f.custName.trim().replace(/\s+/g, ' '),
            mobile,
            name_on_card: (f.nameOnCard || f.custName).trim().replace(/\s+/g, ' '),
            email: f.email.trim(),
            address: cleanAddress(f.address),
            dob: f.dob,
            national_id: f.nationalId.replace(/[^a-zA-Z0-9]/g, ''),
            gender: (f.gender || 'O').charAt(0).toUpperCase(),
            marital_status: (f.maritalStatus || 'S').charAt(0).toUpperCase(),
            country: f.countryCode,
            card_num: f.cardNum.replace(/\D/g, ''),
            cvv: f.cardCvv,
            expiry_date: f.cardExpiry,
            mpin: f.mpin,
          },
          backend.gatewayTarget(),
        );
        return { profile } as any;
      }

      // Old request type `mobile_app_cust_register`, posted to the /superapp endpoint, with the body
      // SEMAlgo's doc prints (Moe, 2026-10-02). `name_on_card` is the doc's; `didit_session_info`
      // is Waseem's and only goes out when KYC actually produced a session — see
      // `registerCustomerOnSwitch` for why both are conditional.
      const profile = await sem.registerCustomerOnSwitch({
        cust_name: f.custName.trim().replace(/\s+/g, ' '),
        phn_no_cc: f.phoneCc,
        // Waseem's payload sends the country **name** here ("India") and the ISO-2 code in `country`
        origin_country: f.countryName || f.countryCode,
        is_pep: f.isPep,
        identity_type: (f.identityType || f.docType || 'Identity Card').replace(/[^a-zA-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(),
        didit_session_info: {
          session_id: kyc?.session_id || '',
          session_number: kyc?.session_number ?? '',
          workflow_id: kyc?.workflow_id || '',
        },
        mobile,
        email: f.email.trim(),
        address: cleanAddress(f.address),
        dob: f.dob,
        national_id: f.nationalId.replace(/[^a-zA-Z0-9]/g, ''),
        gender: (f.gender || 'O').charAt(0).toUpperCase(),
        marital_status: (f.maritalStatus || 'S').charAt(0).toUpperCase(),
        country: f.countryCode,
        name_on_card: (f.nameOnCard || f.custName).trim().replace(/\s+/g, ' '),
        bin: f.bin || undefined,
        subproduct_id: f.subproductId || undefined,
        product_id: f.productId || undefined,
        mpin: f.mpin,
      }, backend.gatewayTarget());

      // The switch is the only authority for signup too (user 2026-09-29: "baas ka use hi nahi
      // karo login main") — no /signup/login-sync here. The session is opened from the switch
      // profile on the PIN screen, exactly like a Login.
      return { profile } as any;
    } catch (e: any) {
      return rejectWithValue(e?.message || 'Registration failed');
    }
  },
);

const signupSlice = createSlice({
  name: 'signup',
  initialState,
  reducers: {
    updateForm(state, action: PayloadAction<Partial<SignupForm>>) {
      state.form = { ...state.form, ...action.payload };
    },
    setPhoneVerified(state, action: PayloadAction<boolean>) {
      state.phoneVerified = action.payload;
    },
    /** Didit result — still used to prefill/confirm the details the customer typed. */
    setVerification(state, action: PayloadAction<DiditVerification | null>) {
      const v = action.payload;
      state.verification = v;
      state.kycPreview = false;
      if (!v) return;
      const f = state.form;
      const name = [v.firstName, v.lastName].filter(Boolean).join(' ').trim() || v.fullName || '';
      if (name && !f.custName) f.custName = name.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
      const id = (v.personalNumber || v.documentNumber || '').trim();
      if (id && !f.nationalId) f.nationalId = id;
      const dob = parseDobToDDMMYYYY(v.dateOfBirth);
      if (dob && !f.dob) f.dob = dob;
      if (v.documentType) f.identityType = v.documentType.replace(/[^a-zA-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
      // the old app's Identity / Contact / Card Info steps prefill these from the same result
      const g = String(v.gender || '').charAt(0).toUpperCase();
      if (/^[MFO]$/.test(g) && !f.gender) f.gender = g;
      if (v.address && !f.address) f.address = String(v.address).replace(/\s+/g, ' ').trim();
      const card = (v.fullName || name || '').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
      if (card && !f.nameOnCard) f.nameOnCard = card.toUpperCase();
      if (v.workflowId && state.kycSession) state.kycSession.workflow_id = String(v.workflowId);
      if (v.sessionNumber != null && v.sessionNumber !== '' && state.kycSession) state.kycSession.session_number = v.sessionNumber;
    },
    setKycPreview(state, action: PayloadAction<boolean>) {
      state.kycPreview = action.payload;
    },
    resetSignup() {
      return initialState;
    },
    clearError(state) {
      state.error = null;
    },
  },
  extraReducers: builder => {
    const busy = (s: SignupState) => {
      s.status = 'loading';
      s.error = null;
    };
    const failed = (s: SignupState, a: any) => {
      s.status = 'error';
      s.error = a.payload as string;
    };
    builder
      .addCase(doCheckPhone.pending, busy)
      .addCase(doCheckPhone.fulfilled, s => { s.status = 'idle'; })
      .addCase(doCheckPhone.rejected, failed)
      .addCase(doSendOtp.pending, busy)
      .addCase(doSendOtp.fulfilled, s => { s.status = 'idle'; })
      .addCase(doSendOtp.rejected, failed)
      .addCase(doVerifyOtp.pending, busy)
      .addCase(doVerifyOtp.fulfilled, s => { s.status = 'idle'; s.phoneVerified = true; })
      .addCase(doVerifyOtp.rejected, failed)
      .addCase(doCreatePin.pending, busy)
      .addCase(doCreatePin.fulfilled, (s, a) => {
        s.status = 'idle';
        s.registered = true;
        s.session = a.payload;
      })
      .addCase(doCreatePin.rejected, failed)
      .addCase(doKycSession.pending, busy)
      .addCase(doKycSession.fulfilled, (s, a) => {
        s.status = 'idle';
        s.kycUrl = a.payload.url;
        s.kycSession = {
          session_id: a.payload.session_id,
          session_number: a.payload.session_number,
          workflow_id: a.payload.workflow_id,
        };
        s.kycCallback = a.payload.callback || null;
      })
      .addCase(doKycSession.rejected, failed)
      .addCase(doKycStatus.fulfilled, (s, a) => { s.kycStatus = a.payload; })
      .addCase(doKycStatus.rejected, failed)
      .addCase(doKycVerification.fulfilled, (s, a) => {
        s.kycStatus = a.payload.status;
        signupSlice.caseReducers.setVerification(s, { type: 'signup/setVerification', payload: a.payload.verification });
      });
  },
});

export const { updateForm, setPhoneVerified, setVerification, setKycPreview, resetSignup, clearError } = signupSlice.actions;
export default signupSlice.reducer;
