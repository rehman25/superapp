// config/env.ts — runtime configuration.
// Base URLs + envelope constants come from the reference Kotlin app
// (CustCheChen gradle.properties / RetrofitClient / Helper.getRequestHeader).

export const ENV = {
  // SEM API gateway (reference: APPOSEM_BASE_URL). Each request_type is POSTed to
  // `${API_BASE_URL}${request_type}`.
  // History: on 2026-09-23 this was emptied ("sirf url hatao uska") and the app ran BaaS-only; on
  // 2026-09-27 it came back as UAT for the rebind flow. Both of those notes are superseded below.
  // 2026-09-28 — **PRODUCTION Samilgo** (user: "semilgo ka production ka url
  // https://api.stuffrspay.com/apigateway/ yeh hai"). Confirmed live the same day: this host
  // returns the real AppO card products (bin 62296496 "UPI APPOPAY", the 622964****** cards
  // customers actually hold), while api.appopay.com is UAT (it also lists test VISA gift-card and
  // GMoney bins, and Moe says 63516303 is a UAT record). **Every SEM call now goes to production** —
  // rebind's OTP + change_device_id, Add Card linking, the step-up OTP. Do not run a SEM write
  // against it without the user's OK. UAT was 'https://api.appopay.com/'.
  API_BASE_URL: 'https://api.stuffrspay.com/apigateway/',

  // Samilgo **Super App** family only (`mobile_superapp_cust_{register,request_for_card,login,enq}`,
  // see docs/19-samilgo-superapp-apis.md). It gets its own host because, verified 2026-10-01, that
  // family is live on **UAT** but **not mounted on production** — every path shape on prod
  // (`/apigateway/<type>`, `/apigateway/superapp`, `/superapp`, `/apigateway/superapp/<type>`)
  // answers the bare `RCsystemerror`, exactly like a request_type that does not exist, while UAT does
  // a real lookup. Pointing `API_BASE_URL` at UAT instead would drag the **whole** SEM surface there
  // (HCE/UMPS, Add Card, step-up OTP, forgot PIN, rebind) and prod customers do not exist on UAT, so
  // this one family is routed separately instead.
  // **Set this to '' once SEMAlgo deploys the family to production** — empty means "use API_BASE_URL".
  // **The one endpoint every auth call POSTs to** — signin, signup, rebind, forgot PIN, OTP, and the
  // doc's own four `mobile_superapp_cust_*` types. SEMAlgo's doc prints exactly this URL and the
  // gateway dispatches on `request_key.request_type`, not the path.
  // NOTE this is **UAT**. Prod customers do not exist here, and the `mobile_superapp_cust_*` family
  // is not mounted on prod at all. Empty string → fall back to API_BASE_URL (prod).
  SUPERAPP_BASE_URL: 'https://api.appopay.com/superapp',

  // AppO Pay BaaS (Mobile API Documentation v1.1, 2026-09-08). JSON + JWT ("cp_token").
  // The app talks ONLY to BaaS; card/QR operations are proxied by BaaS to the Samilgo switch.
  // 2026-09-23: pointed at **production** to test the signup / sign-in flow on prod (Moe confirmed
  // baas.appofinancial.com is ready). Signup here is a REAL customer registration + real card + real
  // WhatsApp OTP. UAT was 'https://baas.appopay.com'.
  BAAS_BASE_URL: 'https://baas.appofinancial.com', // PROD
  BAAS_BASE_URL_UAT: 'https://baas.appopay.com',
  BAAS_BASE_URL_PROD: 'https://baas.appofinancial.com',
  // Hotel booking (Moon's "Travel Booking API — Frontend Handover", 2026-12-01) runs on the app's OWN login (user
  // 2026-12-02: "login ap ka apna rahyga"), so it goes to the same host as that login: '' = BAAS_BASE_URL. Today the
  // module is mounted on UAT only (prod: "Cannot GET /api/v1/travel/providers") → the hotel screens say "not available
  // yet" until Moon deploys it to prod. Pointing this at UAT would not help: a prod token is refused there (401).
  TRAVEL_BASE_URL: 'https://baas.appopay.com', // UAT — travel is mounted only there (user 2026-12-02: "https://baas.appopay.com/api/v1/travel is url per travel ki api kaam kar rahi hai")
  // true → login/register/accounts/money/QR/cards/marketing go to BaaS; the SEM gateway
  // (API_BASE_URL) stays only for what the document routes through the switch and does not
  // expose on BaaS (send/verify OTP, Didit eKYC session/status, forgot MPIN).
  USE_BAAS: true,

  // --- AUTH BACKEND SWITCH (signup · login · forgot PIN · rebind) ---------------------------
  // Moe's design: the app talks only to BaaS, and BaaS reads Samilgo in its backend. That is where
  // this app is meant to end up — it is not there yet because the server contradicts itself on
  // existing customers (`migrate/check` says "Account found" while `migrate/execute` answers 404
  // "Customer not found in Samilgo"; `login-sync` returns `samilgo_customer_id: null` for every
  // number; `forgot-pin/reset` and `rebind/execute` answer 500 "Samilgo … failed"). So the four
  // flows call the switch directly, which works — a workaround, not the design.
  //   false → Samilgo production, API_BASE_URL above
  //   true  → BaaS /api/v1/signup/*   ← **CURRENT** (user 2026-09-30: "semilgo ko wapsi baas per
  //           shift karo jaisy phely tha"), i.e. back to Moe's intended design
  // Both paths are in the tree; `services/authBackend.ts` is the only place that reads this, and it
  // also flips the signup screen order (BaaS: PIN then KYC; switch: KYC then PIN, because
  // mobile_app_cust_register carries the Didit session) and the OTP channel wording
  // (BaaS signup = WhatsApp, everything else = SMS).
  // Why true is the right place to be: only the BaaS path yields a `cp_token`, so balance, cards,
  // transfers, Social and marketing actually work instead of rendering empty (that is what
  // `authState.semOnly` reported in the switch-only mode).
  // Known server-side gaps in this mode, unchanged and not app bugs: `forgot-pin/reset` answers
  // 500 "Samilgo PIN reset failed" and `rebind/execute` 500 "Samilgo rebind failed" for a customer
  // BaaS has no Samilgo record for, and `login-sync` returns `samilgo_customer_id: null` for every
  // number. Signup (`create-pin`) and mobile+PIN login do work. Flip back to false to run the four
  // flows on the switch directly again.
  // NOTE for UnionPay HCE: the UMPS calls need the **SEM** Bearer that only a switch sign-in
  // installs, so tap-to-pay cannot provision while this is true (that work is on hold anyway).
  // Which backend signup + login run on. Three, not two, since 2026-10-02:
  //   'superapp' ← CURRENT (user: "backend team ny yeh doc bheja isko follow karna hai"). SEMAlgo's
  //                Technical Specification Document V1.0 — `mobile_superapp_cust_{register,login,
  //                request_for_card,enq}`, see docs/19-samilgo-superapp-apis.md. Reaches the gateway
  //                through SUPERAPP_BASE_URL, which is **UAT today** because that family is not
  //                mounted on prod yet (verified 2026-10-02: prod answers the same RCsystemerror as a
  //                fabricated request_type). Set SUPERAPP_BASE_URL:'' when SEMAlgo deploys it.
  //   'baas'     BaaS /api/v1/signup/* — what ran 2026-09-30 → 10-02. The only one that yields a
  //                `cp_token`, so BaaS-backed screens (balance, cards, transfers, Social) work.
  //   'switch'   Samilgo `mobile_app_cust_*` on API_BASE_URL (prod). The 2026-09-28 workaround.
  // 'superapp' and 'switch' both yield a **SEM token only** → `authState.semOnly`, so BaaS-backed
  // screens render empty. In 'superapp' mode the balance/cards surface is the doc's own `cust_enq`.
  // Moe, 2026-10-02: *"signin signup rebind forget k endpoint wohi purane hai, lakin url
  // https://api.appopay.com/superapp yeh use karo, aur request body aur response doc wali"*.
  // So: the **old `mobile_app_*` request types** ('switch'), posted to the **/superapp endpoint**
  // (SUPERAPP_BASE_URL below), with the bodies SEMAlgo's doc prints. The gateway dispatches on
  // `request_key.request_type`, not the path, which is why old types work at that URL — verified
  // 2026-10-02: `mobile_app_send_otp` there answers `Approved`.
  AUTH_BACKEND: 'baas' as 'baas' | 'switch' | 'superapp',

  // ── AUTH = MOE'S v7 DOC ("Super App — Signup and Migration API Instructions", 2026-10-02) ──────
  // Since 2026-10-04 the app talks **only to BaaS** (`BAAS_BASE_URL`, `/api/v1/signup/*`). BaaS calls
  // Samilgo internally — the app never sends a Samilgo payload (no request_key / request_type /
  // req_header_info) and never calls the gateway for signup, login, forgot PIN, rebind or KYC.
  //
  // **The app must NOT generate or verify an OTP itself** (v7 "Common Mistakes"). Signup / existing
  // customer OTPs are generated, sent over WhatsApp and verified by BaaS; forgot-PIN and rebind OTPs
  // are a Samilgo SMS that Samilgo sends and verifies. The three flags that used to live here
  // (`OTP_VIA_WHATSAPP`, `OTP_VERIFY_ON_SWITCH`, `OTP_SKIP_VERIFY_SIGNUP`) existed only to paper over
  // the app generating its own code, and are gone. Do not bring them back.
  //
  // **x-api-key — BLOCKER until Moe supplies it.** v7 says signup `send-otp` and `verify-otp` need an
  // `x-api-key` header "on UAT". Probed 2026-10-04: **prod enforces it too** — both answer
  // `401 {"error":"API key or Bearer token required"}` without it (every other signup endpoint,
  // including login-sync / create-pin / forgot-pin / rebind, answers normally without one). Leave
  // empty until a key arrives; when set it is sent on exactly those two calls.
  // NOTE for Moe: a key compiled into an APK is extractable, so it is a gate, not a secret.
  BAAS_API_KEY: '',

  // ── LOGIN + REBIND = THE OLD KOTLIN APP'S FLOW, AS-IS (user 2026-10-04) ─────────────────────────
  // *"old app ka source main se humain login and rebind ka flow uthana hai … aur is app main as it is
  // laga dena hai"*. This is the ONE place that departs from Moe's v7 doc, deliberately: v7 says login
  // is BaaS `login-sync` and rebind is BaaS `rebind/*` and "never call Samilgo directly", whereas the
  // old app (CustCheChen-master, `zaku/` UI — LoginFragment1 / CommonPhoneFragment / CommonOtpFragment)
  // calls the Samilgo gateway itself:
  //   login   mobile + 6-digit MPIN → mobile_app_cust_login {inst_id, device_no, mobile, mpin}
  //   rebind  number → consent → mobile_app_cust_validation → mobile_app_send_otp (SMS)
  //           → mobile_app_verify_otp → mobile_app_change_device_id {inst_id, device_no, mobile,
  //           app_type:"@CUSTOMER_APP"} → back to Login
  // Signup, KYC and forgot PIN stay on BaaS per v7. 'baas' puts login + rebind back on login-sync /
  // rebind/* (v7) — no other change needed. A Samilgo sign-in yields a SEM token only, so the
  // BaaS-backed screens stay empty (`authState.semOnly`) — the known cost of this flow.
  LOGIN_REBIND_BACKEND: 'old-app' as 'old-app' | 'baas',
  // BaaS + Samilgo side by side (user 2026-11-03: "baas aur semalgo dono ki login api sath send … do token … dono system
  // alag alag use"). With the Samilgo (Mobile PIN) login, the same mobile + PIN also go to BaaS `/signup/login-sync`
  // FIRST, then `mobile_app_cust_login` (Samilgo kills older tokens on every sign-in, so its token must be the newest).
  // A BaaS token, when it comes, is kept next to the Samilgo one: cards / payments stay on Samilgo, bank account /
  // Open Account / Social / loyalty use BaaS. A BaaS refusal never blocks the sign-in. Until Moe's
  // /auth/samilgo-exchange exists this only works for a customer who is on BaaS with the SAME PIN. false = Samilgo only.
  BAAS_BRIDGE: true,
  // Signup + KYC (2026-10-09, user: "signup aur kyc bhi old app jaisa karo") — 'old-app' runs the live
  // Kotlin app's signup straight on the Samilgo gateway (OLD_APP_BASE_URL): cust_validation → send_otp
  // (SMS) → verify_otp → PIN → Didit (mobile_app_get_didit_session / _verification_status) → details +
  // card product → mobile_app_cust_register → Login. 'baas' = Moe's v7 (/signup/*). Forgot PIN unchanged.
  SIGNUP_BACKEND: 'old-app' as 'old-app' | 'baas',
  // Where login + rebind (+ the rebind OTP send/verify) go: **production Samilgo**, the old app's own
  // `APPOSEM_BASE_URL` for a live build (gradle.properties keeps it commented out above the UAT one).
  // User 2026-10-04: *"asal main humain live login and rebind + send otp verify otp yeh flow chalane hain
  // semalgo per"* — and "live" is where the real customers are: checked read-only the same day with
  // `mobile_app_cust_validation`, the user's own +92 3002522885 and Moe's 63516303 exist on **prod and not
  // on UAT**, while the SEMAlgo doc's sample customer 7358325092 exists on UAT only. All five old-app
  // request types (cust_validation, send_otp, verify_otp, change_device_id, cust_login) are mounted on
  // prod. Calls go to `${base}${request_type}`, exactly the old app's URL shape. **These are real
  // customers: a rebind unbinds their old phone and send_otp texts their real number.**
  OLD_APP_BASE_URL: 'https://api.stuffrspay.com/apigateway/',
  // UAT's twin, kept for reference (the SEMAlgo doc's sample customer 7358325092 lives there only).
  OLD_APP_BASE_URL_UAT: 'https://api.appopay.com/',
  // The old app's payment push channel (`AdditionalProcessingSocket`): after the merchant scans the
  // customer-presented QR, the switch pushes `push_additional_processing_data` over this WebSocket
  // (Bearer = the Samilgo access token). The old source has the prod host commented out beside the UAT
  // one it was last built with; prod goes with `OLD_APP_BASE_URL` above — the customers are there.
  UPI_WS_URL: 'wss://upi.stuffrspay.com/ws',
  UPI_WS_URL_UAT: 'wss://upitest.appopay.com/ws',

  // Promotions service (reference: PROMOTION_BASE_URL) — home banners + offer tabs.
  // Plain REST: GET api/banners, api/cashback|discount|offers|coupons|loyalty.
  PROMOTION_BASE_URL: 'https://promotions.appopay.com/',

  // Didit KYC host (sessions are created by the gateway; the WebView loads resp_data.url).
  KYC_HOST: 'https://kyc.appopay.com',

  // H5 hosting for AppO Social + Marketplace (client decision 2026-09-27 — Moe: "marketplace and
  // social should be H5, web pages loaded from the server; the app only calls APIs for data").
  // WebAppScreen opens these pages with the session handed over (docs/17-webview-h5-bridge-for-moe.md).
  // The pages are Moe's to deploy; until they exist the screen shows an honest "not available" state.
  // Set USE_WEB_* to false to go back to the native screens (kept in code, unchanged).
  SOCIAL_WEB_URL: 'https://baas.appofinancial.com/social/',
  MARKETPLACE_WEB_URL: 'https://baas.appofinancial.com/marketplace/',
  // 'bundled' → the pages ship inside the APK (repo `web/` → android assets, file:///android_asset/web/…)
  // so the design works today; 'remote' → load SOCIAL_WEB_URL / MARKETPLACE_WEB_URL from BaaS once Moe
  // deploys the same `web/` folder there (`/social/`, `/marketplace/`, `/img/`).
  WEB_MODE: 'bundled' as 'bundled' | 'remote',
  USE_WEB_SOCIAL: true,
  // 2026-09-27 (user: "marketplace ka design app wala hi rakhna"): Marketplace stays native; only Social is H5.
  USE_WEB_MARKETPLACE: false,

  // Privacy policy link used by the "Terms and Privacy Policy" footers.
  PRIVACY_URL: 'https://appopay.com/#/privacypolicy',

  // Institution id — constant for this app.
  INST_ID: 'AP',

  // Fixed request-envelope identity (reference Helper.getRequestHeader).
  API_VERSION: '1.1',
  API_TITLE: 'sem_mapp',
  ECHO_MESSAGE: 'test_message',
  APP_CHANNEL: 'mob',
  APP_API_VERSION_HEADER: '1.0.0',
  APP_LANG_HEADER: 'en/US',

  // Network
  REQUEST_TIMEOUT_MS: 30000,

  // Dev conveniences (reference app ships a hardcoded OTP test-bypass).
  OTP_TEST_BYPASS: '123456',

  // PREVIEW MODE — every backend failure falls back to a clearly-labelled preview path
  // (test OTP, KYC skip, preview account) so the flow can be walked on a phone even if
  // the gateway rejects a call. Set to false for a production build.
  PREVIEW_MODE: false,
} as const;

/** true when bypass/fallback behaviour is allowed (dev builds, or preview builds). */
export const ALLOW_PREVIEW = __DEV__ || ENV.PREVIEW_MODE;

