// services/marketplaceData.ts — one product loader shared by the Market tab, the Home
// "Featured in Marketplace" strip and the category screens.
//
// GET /marketplace/products is preferred (it carries images); while that service is down
// GET /marketing/marketplace (live) supplies AppO's own marketplace items. Products without an
// image fall back to the AppO / merchant banner artwork bundled with the app.

import { ImageSourcePropType } from 'react-native';
import { homeBanners, tabBanners } from '../assets/home';
import { portal } from './portalApi';

/** product artwork pool — real AppO / merchant banners bundled with the app */
export const ART: ImageSourcePropType[] = [...tabBanners, ...homeBanners];

export interface Product {
  key: string;
  name: string;
  price: string;
  was?: string;
  blurb?: string;
  category?: string;
  image?: string; // remote, when the API provides one
  art: ImageSourcePropType; // bundled fallback
}

export function priceLabel(v: unknown, currency?: string): string {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  if (isNaN(n)) return '';
  if (!currency || /USD/i.test(currency)) return `$ ${n.toFixed(2)}`;
  if (/PEN/i.test(currency)) return `S/ ${n.toFixed(2)}`;
  return `${currency} ${n.toFixed(2)}`;
}

export function toProduct(p: any, i: number): Product {
  return {
    key: String(p.id ?? i),
    name: p.name || 'Product',
    price: priceLabel(p.price, p.currency),
    was: p.compare_at_price ? priceLabel(p.compare_at_price, p.currency) : undefined,
    blurb: p.blurb || p.description || undefined,
    category: p.category || p.category_name || undefined,
    image: p.image_url || p.image || (Array.isArray(p.images) ? p.images[0] : undefined),
    art: ART[i % ART.length],
  };
}

let cache: Product[] | null = null;

export async function loadProducts(force = false): Promise<Product[]> {
  if (cache && !force) return cache;
  let list: any[] = await portal.marketplace.products().catch(() => []);
  if (list.length === 0) list = await portal.marketplace.items().catch(() => []);
  cache = list.map(toProduct);
  return cache;
}
