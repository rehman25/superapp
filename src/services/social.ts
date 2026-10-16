// services/social.ts — AppO Social ("AppO UAT Combined Handoff" brief, 2026-09-19): the customer
// discovery feed, one merchant post, follow/save/report and the offer + Global QR checkout flow.
// Marketing stays the owner of offers/activation/redemption; Social only shows eligible offers and
// records activation intent. Global QR/VAS stays the owner of payment; Social only prepares a
// server-authoritative pending checkout context — it never claims a payment succeeded.
//
// Same baas.appopay.com session (cp_token) as every other screen in this app — no separate sign-in.

import { baas } from '../api/baas';

const API = '/api/v1/social';

export interface SocialCapabilities {
  stage?: string;
  actorRole?: string;
  checkoutEnabled?: boolean;
  offerActivationEnabled?: boolean;
  globalQrCheckoutEnabled?: boolean;
  paymentConfirmationEnabled?: boolean;
  globalQr?: string;
  mediaHosts?: string[];
  notice?: string;
}

export interface SocialMerchant {
  id: string;
  name: string;
  country?: string;
}

export interface SocialProduct {
  id?: string;
  name: string;
  description?: string;
  price?: string | number;
  currency?: string;
}

export interface SocialOffer {
  id: string;
  name?: string;
  type?: string;
  value?: string | number;
  country?: string;
  currency?: string;
}

export interface SocialPost {
  id: string;
  caption: string;
  mediaUrl: string;
  merchant: SocialMerchant;
  product: SocialProduct;
  offer?: SocialOffer | null;
  following?: boolean;
  saved?: boolean;
}

export interface SocialFeed {
  page: number;
  limit: number;
  hasMore: boolean;
  items: SocialPost[];
}

/** A row of GET /social/merchants — a merchant exists in the directory even with no posts. */
export interface SocialMerchantRow {
  id: string;
  name: string;
  country?: string;
  currency?: string;
  postCount?: number;
  following?: boolean;
}

export interface SocialMerchantList {
  page: number;
  limit: number;
  hasMore?: boolean;
  items: SocialMerchantRow[];
}

export type SocialMode = 'for-you' | 'following' | 'saved';

interface Envelope<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export const social = {
  capabilities: () => baas.get<Envelope<SocialCapabilities>>(`${API}/capabilities`).then(r => r.data ?? null),

  // Country filter, search and pagination, as the brief's discovery feed requires
  feed: (params: { country: string; mode?: SocialMode; search?: string; page?: number }) => {
    const q: Record<string, any> = { country: params.country };
    if (params.mode) q.mode = params.mode;
    if (params.search?.trim()) q.search = params.search.trim();
    if (params.page) q.page = params.page;
    return baas.get<Envelope<SocialFeed>>(`${API}/feed`, q).then(r => {
      if (!r.success || !r.data) throw new Error(r.error || 'Could not load the feed');
      return r.data;
    });
  },

  /** GET /social/merchants — the merchant directory, with a country filter and search. Separate
   *  from `feed`: a merchant is listed here even when it has published nothing yet (`postCount: 0`),
   *  which is the only way "Your Merchants" can show anything while the feed is empty. */
  merchants: (
    params: { country?: string; search?: string; page?: number; limit?: number; lat?: number; lng?: number; radius?: number } = {},
  ) => {
    const q: Record<string, any> = {};
    if (params.country) q.country = params.country;
    if (params.search?.trim()) q.search = params.search.trim();
    if (params.page) q.page = params.page;
    if (params.limit) q.limit = params.limit;
    // GEO filter (API doc §7): only sent together, radius in km (server default 10)
    if (params.lat != null && params.lng != null) {
      q.lat = params.lat;
      q.lng = params.lng;
      if (params.radius) q.radius = params.radius;
    }
    return baas.get<Envelope<SocialMerchantList>>(`${API}/merchants`, q).then(r => {
      if (!r.success || !r.data) throw new Error(r.error || 'Could not load merchants');
      return r.data;
    });
  },

  post: (id: string) =>
    baas.get<Envelope<SocialPost>>(`${API}/posts/${encodeURIComponent(id)}`).then(r => {
      if (!r.success || !r.data) throw new Error(r.error || 'Post not found');
      return r.data;
    }),

  /** GET /social/posts — the plain published-posts list (`?page=&limit=&merchantId=`). The API doc
   *  marks it public, but prod currently requires a token like every other social route. Filterable
   *  by merchant, so it backs "a merchant's own posts". Same page/limit/hasMore/items shape as
   *  `feed` (assumed until verified against a token). */
  posts: (params: { merchantId?: string; page?: number; limit?: number } = {}) => {
    const q: Record<string, any> = {};
    if (params.merchantId) q.merchantId = params.merchantId;
    if (params.page) q.page = params.page;
    if (params.limit) q.limit = params.limit;
    return baas.get<Envelope<SocialFeed>>(`${API}/posts`, q).then(r => {
      if (!r.success || !r.data) throw new Error(r.error || 'Could not load posts');
      return r.data;
    });
  },

  // PUT follows, DELETE unfollows
  setFollowing: (merchantId: string, follow: boolean) => {
    const path = `${API}/merchants/${encodeURIComponent(merchantId)}/follow`;
    return (follow ? baas.put<Envelope<null>>(path) : baas.delete<Envelope<null>>(path)).then(r => {
      if (!r.success) throw new Error(r.error || 'Could not update follow');
    });
  },

  setSaved: (postId: string, saved: boolean) => {
    const path = `${API}/posts/${encodeURIComponent(postId)}/save`;
    return (saved ? baas.put<Envelope<null>>(path) : baas.delete<Envelope<null>>(path)).then(r => {
      if (!r.success) throw new Error(r.error || 'Could not update saved posts');
    });
  },

  report: (postId: string, reason: string) =>
    baas.post<Envelope<null>>(`${API}/posts/${encodeURIComponent(postId)}/report`, { reason }).then(r => {
      if (!r.success) throw new Error(r.error || 'Could not send the report');
    }),

  // Records the customer's intent only; redemption happens only after an eligible successful payment.
  // 201 = first activation, 200 + replayed:true = the same activation already exists (both are success).
  activateOffer: (postId: string, offerId: string): Promise<SocialActivation> =>
    baas
      .post<any>(`${API}/posts/${encodeURIComponent(postId)}/offers/${encodeURIComponent(offerId)}/activate`, {})
      .then(r => {
        if (r && r.success === false) throw activationError(r);
        const d = r?.data ?? r ?? {};
        return { replayed: !!(d.replayed ?? r?.replayed), status: d.status ?? r?.status, redeemed: !!(d.redeemed ?? r?.redeemed) };
      })
      .catch(e => {
        if (e instanceof SocialError) throw e;
        throw activationError(e?.body ?? e, e?.message);
      }),

  /** GET /social/merchants/:id/storefront — the published Branding CMS storefront (public read-only).
   *  Not deployed on UAT yet → the caller hides the section on any failure. */
  storefront: (merchantId: string) =>
    baas.get<Envelope<SocialStorefront> | SocialStorefront>(`${API}/merchants/${encodeURIComponent(merchantId)}/storefront`).then(r => {
      const d: any = (r as any)?.data ?? r;
      return d && typeof d === 'object' ? (d as SocialStorefront) : null;
    }),
};

export interface SocialActivation {
  replayed: boolean;
  status?: string;
  /** Persisted server value — shown exactly as returned, never changed on the client. */
  redeemed: boolean;
}

export interface SocialStorefrontBanner {
  id?: string;
  title?: string;
  subtitle?: string;
  imageUrl?: string;
  image_url?: string;
  slot?: string;
  targetType?: string;
}

/** Field names are the ones the API actually returns (`branchName`, not `name`) — verified against
 *  UAT 2026-09-22. The shorter aliases are kept only because earlier code guessed at them. */
export interface SocialStorefrontBranch {
  id?: string;
  branchCode?: string;
  branchName?: string;
  address?: string;
  city?: string;
  country?: string;
  currency?: string;
  contactWhatsapp?: string;
  isDefault?: boolean;
  status?: string;
  /** tolerated aliases */
  code?: string;
  name?: string;
  contact?: string;
}

export interface SocialStorefrontProfile {
  merchantId?: string;
  merchantType?: string | null;
  storeTitle?: string;
  storeDescription?: string | null;
  logoUrl?: string | null;
  coverUrl?: string | null;
  accentColor?: string | null;
  contactWhatsapp?: string | null;
  openingHours?: Record<string, any> | string | null;
  defaultBranchId?: string | null;
  ecommerceEnabled?: boolean;
  appPaymentEnabled?: boolean;
  status?: string;
  /** tolerated aliases */
  title?: string;
  description?: string;
  whatsapp?: string;
}

export interface SocialStorefrontProduct {
  id?: string;
  name?: string;
  description?: string | null;
  price?: string | number;
  currency?: string;
  imageUrl?: string | null;
  image_url?: string | null;
}

export interface SocialStorefront {
  merchant?: { id?: string; business_name?: string; country?: string; currency?: string };
  profile?: SocialStorefrontProfile;
  banners?: SocialStorefrontBanner[];
  branches?: SocialStorefrontBranch[];
  products?: SocialStorefrontProduct[];
}

/* Readers, so every call site uses the real field and falls back to the alias. */
export const storeTitle = (p?: SocialStorefrontProfile) => p?.storeTitle || p?.title || '';
export const storeDescription = (p?: SocialStorefrontProfile) => p?.storeDescription || p?.description || '';
export const storeWhatsapp = (p?: SocialStorefrontProfile) => p?.contactWhatsapp || p?.whatsapp || '';
export const branchName = (b?: SocialStorefrontBranch) => b?.branchName || b?.name || '';
export const branchCode = (b?: SocialStorefrontBranch) => b?.branchCode || b?.code || '';

/** The brief's activation error codes → what the customer should see. */
const ACTIVATION_MESSAGES: Record<string, string> = {
  AUTH_REQUIRED: 'Please sign in again to activate offers.',
  CUSTOMER_ROLE_REQUIRED: 'Only customer accounts can activate offers.',
  OFFER_COUNTRY_MISMATCH: 'This offer is not available in your country.',
  OFFER_NOT_ELIGIBLE: 'This offer is no longer eligible — it may be paused, expired or unmapped.',
  ACTIVATION_UNAVAILABLE: 'Activation is temporarily unavailable. Please try again.',
  OFFERS_UNAVAILABLE: 'Offers are unavailable right now. Please try again later.',
};

export class SocialError extends Error {
  constructor(message: string, public code?: string) {
    super(message);
    this.name = 'SocialError';
  }
}

function activationError(body: any, fallback?: string): SocialError {
  const raw = body && typeof body === 'object' ? body.code || body.error || body.message : body;
  const code = typeof raw === 'string' && /^[A-Z_]+$/.test(raw) ? raw : undefined;
  return new SocialError(code ? ACTIVATION_MESSAGES[code] || code : String(raw || fallback || 'Could not activate this offer'), code);
}

export interface SocialCheckout {
  totalAmount?: string | number;
  currency?: string;
  qrString: string;
  expiresAt: string;
}

/** GET /social/checkouts/:id — status of a prepared checkout. Shape is not documented, so every
 *  field is optional; a `status` of anything but a confirmed paid state must still be shown as
 *  pending (paymentConfirmationEnabled is false). */
export interface SocialCheckoutStatus extends Partial<SocialCheckout> {
  id?: string;
  status?: string;
  postId?: string;
  quantity?: number;
  createdAt?: string;
}

export function checkoutStatus(checkoutId: string) {
  return baas
    .get<{ success?: boolean; data?: SocialCheckoutStatus; checkout?: SocialCheckoutStatus; error?: string }>(
      `${API}/checkouts/${encodeURIComponent(checkoutId)}`,
    )
    .then(r => {
      const c = r?.data ?? r?.checkout;
      if (!c) throw new Error(r?.error || 'Checkout not found');
      return c;
    });
}

/* POST /social/posts/:id/checkout — prepares a server-authoritative pending QR context.
   Needs its own request (not services/social's helpers) for the Idempotency-Key header, so a
   retried request after a network error never prepares two checkouts. Never label this a paid
   success — the doc calls for "prepared" or "payment_pending" only. */
export function prepareCheckout(postId: string, quantity: number, idempotencyKey: string) {
  return baas
    .post<{ success?: boolean; checkout?: SocialCheckout; error?: string }>(
      `${API}/posts/${encodeURIComponent(postId)}/checkout`,
      { quantity },
      { 'Idempotency-Key': idempotencyKey },
    )
    .then(r => {
      if (!r.success || !r.checkout) throw new Error(r.error || 'Could not prepare the QR');
      return r.checkout;
    });
}

// { type: 'cashback', value: 15 } -> "15% cashback"; a type with no percentage shows its name
export function offerSummary(o?: SocialOffer | null): string {
  const v = Number(o?.value || 0);
  switch (o?.type) {
    case 'cashback':
      return `${v}% cashback`;
    case 'discount':
      return `${v}% discount`;
    case 'coupon':
      return v > 0 ? `${v}% coupon` : o?.name || 'Coupon';
    case 'loyalty':
      return v > 0 ? `${v} loyalty points` : o?.name || 'Loyalty offer';
    default:
      return o?.name || 'Merchant offer';
  }
}

let newId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
try {
  // RN's Hermes engine has crypto.randomUUID from RN 0.75+; fall back above if not present
  if (typeof (globalThis as any).crypto?.randomUUID === 'function') {
    newId = () => (globalThis as any).crypto.randomUUID();
  }
} catch {
  /* keep the fallback */
}
export const newIdempotencyKey = () => newId();
