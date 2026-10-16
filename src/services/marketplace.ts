// services/marketplace.ts — the customer side of the AppO Marketplace service
// (`/api/v1/marketplace`, the same backend the merchant portal in D:/appopay-marketplace uses).
//
//   GET  /categories                         categories (top level + sub-categories via parent_id)
//   GET  /products?merchant_id&category_id&search   the catalogue (store = merchant_id)
//   GET  /products/:id                       one product
//   GET  /delivery/services                  delivery partners + fees
//   POST /orders                             place an order  { merchant_id, customer_name, items, … }
//   GET  /orders/:id                         the order (status + payment for tracking)
//   POST /orders/:id/payment-link            hosted payment link for the order
//
// Stores: the service has no store/merchant endpoint, so stores are the merchants found in the
// catalogue. A store's name, cover and delivery facts come from STORE_PROFILES when AppO has one
// for that merchant, otherwise from its products. Product photos: the catalogue carries
// `image_url`s when the merchant uploaded them; otherwise a photo that matches the product's
// sub-category / category is used.

import type { ImageSourcePropType } from 'react-native';
import { baas } from '../api/baas';

const API = '/api/v1/marketplace';

/** ITBMS (Panama sales tax) the service adds to every order */
export const TAX_RATE = 0.07;

/* ------------------------------------------------------------------ types */

export interface MpCategory {
  id: number;
  name: string;
  description?: string | null;
  icon?: string | null;
  parent_id?: number | null;
  is_active?: boolean;
}

export interface MpProduct {
  id: number;
  merchant_id: number;
  category_id?: number | null;
  name: string;
  description?: string | null;
  price: string;
  currency?: string;
  sku?: string | null;
  stock_quantity?: number;
  unit?: string | null;
  image_url?: string | null;
  image_url_2?: string | null;
  image_url_3?: string | null;
  is_active?: boolean;
  is_featured?: boolean;
  tags?: string[] | null;
  sub_category?: string | null;
  category_name?: string | null;
  category_icon?: string | null;
  vendor_name?: string | null;
}

export interface MpOrderItem {
  product_id: number;
  description: string;
  quantity: number;
  unit_price: number;
}

export interface MpOrder {
  id: number;
  order_number: string;
  merchant_id: number;
  customer_name: string;
  customer_phone?: string | null;
  customer_address?: string | null;
  items: MpOrderItem[];
  subtotal: string;
  itbms: string;
  delivery_fee: string;
  total: string;
  payment_method?: string | null;
  payment_status: string; // pending | paid | failed | refunded
  payment_link_url?: string | null;
  order_status: string; // new | confirmed | preparing | ready | out_for_delivery | delivered | cancelled
  delivery_method?: string | null;
  delivery_driver_name?: string | null;
  delivery_driver_phone?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface DeliveryService {
  id: number;
  name: string;
  base_fee: string;
  per_km_fee?: string;
  coverage_areas?: string[];
  is_active?: boolean;
}

export interface Store {
  id: number;
  name: string;
  blurb: string;
  cover: ImageSourcePropType;
  thumb: ImageSourcePropType;
  /** The marketplace API returns no rating, delivery time or distance. They stay undefined and
   *  the UI simply leaves the line out — never an invented 4.5 ★ / 30 min / 1.0 km (removed
   *  2026-09-28, "jo dummy hai ya static hai remove kardo"). */
  rating?: number;
  eta?: string;
  distance?: string;
  /** main category (e.g. "Food & Restaurants") */
  category: string;
  /** top-level category ids it sells in (for the category filter) */
  categoryIds: number[];
  productCount: number;
  featured: MpProduct[];
}

/* ------------------------------------------------------------------ API */

const ok = <T>(d: any, key: string): T => (d && d[key] !== undefined ? d[key] : d);

export const marketplace = {
  categories: () => baas.get<any>(`${API}/categories`).then(d => (ok<MpCategory[]>(d, 'categories') || []).filter(c => c.is_active !== false)),
  /** GET /marketplace/products — the doc's GEO filter (`lat`, `lng`, `radius` km) and paging are
   *  passed through as-is; `category` is the doc's name for a category filter. */
  products: (
    params: {
      merchant_id?: number;
      merchantId?: number | string;
      category_id?: number;
      category?: string;
      search?: string;
      lat?: number;
      lng?: number;
      radius?: number;
      page?: number;
      limit?: number;
    } = {},
  ) => {
    const q: Record<string, any> = {};
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q[k] = v;
    if (q.lat == null || q.lng == null) {
      delete q.lat;
      delete q.lng;
      delete q.radius;
    }
    return baas.get<any>(`${API}/products`, q).then(d => (ok<MpProduct[]>(d, 'products') || []).filter(p => p.is_active !== false));
  },
  productsForBranch: (branchId: number | string) =>
    baas.get<any>(`${API}/products/branch/${encodeURIComponent(String(branchId))}`).then(d => ok<MpProduct[]>(d, 'products') || []),
  categoriesTree: () => baas.get<any>(`${API}/categories/tree`).then(d => ok<any[]>(d, 'categories') || ok<any[]>(d, 'tree') || []),
  product: (id: number) => baas.get<any>(`${API}/products/${id}`).then(d => ok<MpProduct>(d, 'product')),
  deliveryServices: () =>
    baas.get<any>(`${API}/delivery/services`).then(d => (ok<DeliveryService[]>(d, 'services') || []).filter(s => s.is_active !== false)),
  createOrder: (body: {
    merchant_id: number;
    customer_name: string;
    customer_phone?: string;
    customer_email?: string;
    customer_address?: string;
    items: MpOrderItem[];
    delivery_service?: number;
    delivery_method?: 'delivery' | 'pickup';
    payment_method: string;
    notes?: string;
  }) => baas.post<any>(`${API}/orders`, body).then(d => ok<MpOrder>(d, 'order')),
  order: (id: number | string) => baas.get<any>(`${API}/orders/${id}`).then(d => ok<MpOrder>(d, 'order')),
  paymentLink: (id: number | string) =>
    baas.post<{ payment_link_id?: string; payment_link_url?: string; total?: string }>(`${API}/orders/${id}/payment-link`, {}),

  /* ---- customer reads added from the Complete API doc v3.0 (§2). Response shapes are not
          documented, so each reader unwraps the obvious key and falls back to the raw body. ---- */

  /** GET /marketplace/orders — the customer's orders (`?status=&page=&limit=`). */
  orders: (params: { merchantId?: number | string; status?: string; page?: number; limit?: number } = {}) =>
    baas.get<any>(`${API}/orders`, params).then(d => ok<MpOrder[]>(d, 'orders') || []),
  /** GET /marketplace/payment/:linkId — payment-link status (poll after paymentLink). */
  paymentStatus: (linkId: string) => baas.get<any>(`${API}/payment/${encodeURIComponent(linkId)}`),
  /** GET /marketplace/vendors/:merchantId → `{ vendors: [{ vendor_name, vendor_code, contact_name,
   *  phone, commission_rate, is_active, … }] }` (verified on prod — a list, not one object). */
  vendors: (merchantId: number | string) =>
    baas.get<any>(`${API}/vendors/${encodeURIComponent(String(merchantId))}`).then(d => ok<any[]>(d, 'vendors') || []),
  /** GET /marketplace/discounts/:merchantId — active discounts (day-of-week aware). */
  discounts: (merchantId: number | string) =>
    baas.get<any>(`${API}/discounts/${encodeURIComponent(String(merchantId))}`).then(d => ok<any[]>(d, 'discounts') || []),
  /** GET /marketplace/coupons/:merchantId — a merchant's coupons. */
  coupons: (merchantId: number | string) =>
    baas.get<any>(`${API}/coupons/${encodeURIComponent(String(merchantId))}`).then(d => ok<any[]>(d, 'coupons') || []),
  /** POST /marketplace/coupons/validate { code, cartTotal } — read-only check, no redemption. */
  validateCoupon: (code: string, cartTotal: number) => baas.post<any>(`${API}/coupons/validate`, { code, cartTotal }),
  /** GET /marketplace/cashback/:phone → `{ wallet: { customer_phone, balance, total_earned,
   *  total_used } }` (verified on prod; `phone` is digits with the country code). */
  cashback: (phone: string) =>
    baas
      .get<any>(`${API}/cashback/${encodeURIComponent(phone.replace(/\D/g, ''))}`)
      .then(d => ok<{ customer_phone?: string; balance?: number; total_earned?: number; total_used?: number }>(d, 'wallet')),
  /** GET /marketplace/currencies — supported currencies. */
  currencies: () => baas.get<any>(`${API}/currencies`).then(d => ok<any[]>(d, 'currencies') || []),
};

/* ------------------------------------------------------------------ helpers */

export const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return isNaN(n) ? 0 : n;
};

export function price(v: unknown, currency = 'USD'): string {
  const n = num(v);
  const sym = /PEN/i.test(currency) ? 'S/ ' : /USD|PAB/i.test(currency) ? '$' : `${currency} `;
  return `${sym}${n % 1 === 0 ? n.toFixed(0) : n.toFixed(2)}`;
}

export const money2 = (v: unknown) => `$${num(v).toFixed(2)}`;

const IMG = {
  burger: require('../assets/images/market/burger.jpg'),
  coffee: require('../assets/images/market/coffee.jpg'),
  combo: require('../assets/images/market/combo.jpg'),
  dessert: require('../assets/images/market/dessert.jpg'),
  drinks: require('../assets/images/market/drinks.jpg'),
  electronics: require('../assets/images/market/electronics.jpg'),
  fashion: require('../assets/images/market/fashion.jpg'),
  fries: require('../assets/images/market/fries.jpg'),
  giftcard: require('../assets/images/market/giftcard.jpg'),
  grill: require('../assets/images/market/grill.jpg'),
  grocery: require('../assets/images/market/grocery.jpg'),
  health: require('../assets/images/market/health.jpg'),
  home: require('../assets/images/market/home.jpg'),
  pizza: require('../assets/images/market/pizza.jpg'),
  salad: require('../assets/images/market/salad.jpg'),
  sandwich: require('../assets/images/market/sandwich.jpg'),
  seafood: require('../assets/images/market/seafood.jpg'),
  services: require('../assets/images/market/services.jpg'),
  shawarma: require('../assets/images/market/shawarma.jpg'),
  spread: require('../assets/images/market/spread.jpg'),
};

/** keyword → photo, checked against the product name, sub-category, category and tags */
const PHOTO_RULES: [RegExp, ImageSourcePropType][] = [
  [/pizza|lamachun/i, IMG.pizza],
  [/shawarma|doner|wrap/i, IMG.shawarma],
  [/burger/i, IMG.burger],
  [/sandwich/i, IMG.sandwich],
  [/vegan|vegetarian|salad|tabule|mezze|falafel|hummus|baba|kibbe|berenjena|platos/i, IMG.salad],
  [/fries|side|pita|rice|pilaf/i, IMG.fries],
  [/kebab|grill|kofte|adana|chicken half|skewer/i, IMG.grill],
  [/combo|meal|feast|bowl/i, IMG.combo],
  [/camarones|shrimp|seafood|fish/i, IMG.seafood],
  [/coffee|tea/i, IMG.coffee],
  [/drink|juice|lemonade|soda|beverage/i, IMG.drinks],
  [/dessert|baklava|kunefe|delight|sweet|cake|ice cream/i, IMG.dessert],
  [/gift card/i, IMG.giftcard],
  [/electronic|reader|display|nfc|phone/i, IMG.electronics],
  [/pos terminal|home|garden|furniture/i, IMG.home],
  [/fashion|shirt|cap|apparel/i, IMG.fashion],
  [/grocery|supermarket|produce|bundle/i, IMG.grocery],
  [/health|beauty|wellness|pharmacy/i, IMG.health],
  [/service|onboarding|package|qr code/i, IMG.services],
  [/food|restaurant|arabic|italian/i, IMG.spread],
];

/** the product's photo: its own upload, else a photo that matches what it is */
export function productImage(p: Pick<MpProduct, 'image_url' | 'name' | 'sub_category' | 'category_name' | 'tags'>): ImageSourcePropType {
  if (p.image_url) return { uri: p.image_url };
  const text = [p.name, p.sub_category, p.category_name, ...(p.tags || [])].filter(Boolean).join(' ');
  for (const [re, img] of PHOTO_RULES) if (re.test(text)) return img;
  return IMG.spread;
}

/** what AppO knows about a merchant's storefront (the service has no store endpoint yet) */
const STORE_PROFILES: Record<number, Partial<Store>> = {
  1: {
    name: 'Marhaba',
    blurb:
      'Marhaba serves fresh, flavorful Middle Eastern food made with quality ingredients. Enjoy shawarma, grills, burgers, sides, sweets and refreshing drinks.',
    cover: require('../assets/images/market/store_marhaba.jpg'),
    thumb: IMG.shawarma,
  },
};

/** a merchant's storefront name (profile, else "Store n") */
export function storeName(merchantId: number): string {
  return STORE_PROFILES[merchantId]?.name || `Store ${merchantId}`;
}

/** a merchant's cover / thumbnail when AppO has a profile for it */
export function storeThumb(merchantId: number): ImageSourcePropType {
  return STORE_PROFILES[merchantId]?.thumb || IMG.spread;
}

/** the root (top-level) category a category belongs to */
export function rootCategory(id: number | null | undefined, cats: MpCategory[]): MpCategory | undefined {
  let c = cats.find(x => x.id === id);
  let guard = 0;
  while (c && c.parent_id != null && guard++ < 5) c = cats.find(x => x.id === c!.parent_id) ?? c;
  return c;
}

/** the stores in a catalogue — one per merchant, busiest first */
export function storesFrom(products: MpProduct[], cats: MpCategory[]): Store[] {
  const byMerchant = new Map<number, MpProduct[]>();
  products.forEach(p => {
    const list = byMerchant.get(p.merchant_id) || [];
    list.push(p);
    byMerchant.set(p.merchant_id, list);
  });
  return [...byMerchant.entries()]
    .map(([id, list]) => {
      const profile = STORE_PROFILES[id] || {};
      const roots = new Map<number, { cat: MpCategory; n: number }>();
      list.forEach(p => {
        const r = rootCategory(p.category_id, cats);
        if (!r) return;
        const e = roots.get(r.id) || { cat: r, n: 0 };
        e.n += 1;
        roots.set(r.id, e);
      });
      const main = [...roots.values()].sort((a, b) => b.n - a.n)[0]?.cat;
      const first = list.find(p => p.is_featured) || list[0];
      return {
        id,
        name: profile.name || list.find(p => p.vendor_name)?.vendor_name || `Store ${id}`,
        blurb: profile.blurb || `${list.length} products${main ? ` in ${main.name}` : ''}.`,
        cover: profile.cover || productImage(first),
        thumb: profile.thumb || productImage(first),
        rating: profile.rating,
        eta: profile.eta,
        distance: profile.distance,
        category: main?.name || 'Store',
        categoryIds: [...roots.keys()],
        productCount: list.length,
        featured: list.filter(p => p.is_featured).slice(0, 6),
      } as Store;
    })
    .sort((a, b) => b.productCount - a.productCount);
}

/** the store page's chips: its sub-categories in catalogue order, "All" first */
export function sectionsOf(products: MpProduct[]): string[] {
  const seen: string[] = [];
  products.forEach(p => {
    const s = p.sub_category || p.category_name || 'Other';
    if (!seen.includes(s)) seen.push(s);
  });
  return seen;
}

/** order status → the tracking steps of the design */
export const TRACK_STEPS = [
  { key: 'received', label: 'Your order has been received', statuses: ['new', 'confirmed'] },
  { key: 'preparing', label: 'The store is preparing your order', statuses: ['preparing', 'ready'] },
  { key: 'picked', label: 'Your order has been picked up for delivery', statuses: ['out_for_delivery'] },
  { key: 'arriving', label: 'Order delivered', statuses: ['delivered'] },
];

export function trackIndex(status: string): number {
  const i = TRACK_STEPS.findIndex(s => s.statuses.includes(status));
  return i < 0 ? 0 : i;
}
