// services/promotions.ts — the live old app's loyalty programme (2026-10-09, user: "old app ka loyality
// program … coupans, offer, cashback, discount yeh old app wala chaiye flow").
//
// What the old app (HomeLandingActivity1 → PromotionViewModel → PromotionRepository → PromotionAPIInterface)
// actually has is a READ-ONLY feed — no points balance, no redeem / claim / apply, nothing in the payment
// flows. Five public GETs on its own promotions service (no Bearer, no x-api-* headers):
//
//   GET {PROMOTION_BASE_URL}api/{cashback|discount|offers|coupons|loyalty}?radius=10&page=1&limit=20
//   GET {PROMOTION_BASE_URL}api/banners?page=1&limit=20
//
// → { offers: [{ id, title, description, type, value, valueType, status, image, minSpend, terms,
//      merchant{id, name, logoUrl, category}, distance, location{lat, lng, name} }], pagination }
// → { banners: [{ id, imageUrl, title, sortOrder, merchant{…} }], pagination }
//
// The old app caches each tab for the life of the screen and never re-fetches it; this keeps the same
// in-memory cache but lets a pull-to-refresh clear it.
//
// ⚠️ 2026-10-09: `promotions.appopay.com` does not resolve (not even on 8.8.8.8), so every call fails until
// Moe points it somewhere — the screens say so instead of showing an empty list as if there were no offers.

import axios from 'axios';
import { ENV } from '../config/env';

export type PromoTab = 'CASHBACK' | 'DISCOUNT' | 'OFFERS' | 'COUPONS' | 'LOYALTY';

/** The old app's tab order and labels (PromotionTab enum, built in code). */
export const PROMO_TABS: { tab: PromoTab; title: string; path: string }[] = [
  { tab: 'CASHBACK', title: 'Cashback', path: 'cashback' },
  { tab: 'DISCOUNT', title: 'Discount', path: 'discount' },
  { tab: 'OFFERS', title: 'Offers', path: 'offers' },
  { tab: 'COUPONS', title: 'Coupons', path: 'coupons' },
  { tab: 'LOYALTY', title: 'Loyalty', path: 'loyalty' },
];

export interface PromoOffer {
  id?: string;
  title?: string;
  description?: string;
  type?: string;
  value?: string;
  valueType?: string;
  status?: string;
  image?: string;
  minSpend?: string;
  terms?: string;
  merchant?: { id?: string; name?: string; logoUrl?: string; category?: string };
  distance?: number;
  location?: { lat?: number; lng?: number; name?: string };
}

export interface PromoBanner {
  id?: string;
  imageUrl?: string;
  title?: string;
  sortOrder?: number;
}

const http = axios.create({
  timeout: 30000,
  headers: { 'Content-Type': 'application/json', accept: '*/*' },
});

const base = () => String(ENV.PROMOTION_BASE_URL || '').replace(/\/+$/, '') + '/';

function words(e: any): string {
  if (e?.response) return 'Something went wrong';
  const host = base().replace(/^https?:\/\//, '').replace(/\/$/, '');
  return `Offers could not be loaded — ${host} is not reachable right now.`;
}

const cache = new Map<PromoTab, PromoOffer[]>();
let bannerCache: PromoBanner[] | null = null;

/** One tab's offers (old: radius 10, page 1, limit 20, no location sent). */
export async function offers(tab: PromoTab, fresh = false): Promise<PromoOffer[]> {
  if (!fresh && cache.has(tab)) return cache.get(tab)!;
  const path = PROMO_TABS.find(t => t.tab === tab)!.path;
  try {
    const r = await http.get(`${base()}api/${path}`, { params: { radius: 10, page: 1, limit: 20 } });
    const list: PromoOffer[] = Array.isArray(r.data?.offers) ? r.data.offers : [];
    cache.set(tab, list);
    return list;
  } catch (e) {
    throw new Error(words(e));
  }
}

/** The per-tab banners (old: `apiBanners[tabIndex].imageUrl`, a local banner when missing). */
export async function banners(fresh = false): Promise<PromoBanner[]> {
  if (!fresh && bannerCache) return bannerCache;
  try {
    const r = await http.get(`${base()}api/banners`, { params: { page: 1, limit: 20 } });
    const list: PromoBanner[] = Array.isArray(r.data?.banners) ? r.data.banners : [];
    bannerCache = list;
    return list;
  } catch (e) {
    throw new Error(words(e));
  }
}

export function clearPromotions() {
  cache.clear();
  bannerCache = null;
}
