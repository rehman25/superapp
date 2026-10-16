// data/discover.ts — AppO Social as the client's new design defines it: a merchant-discovery
// experience ("Connect · Discover · Save · Pay"), not a social feed. Country selector, category
// tiles, promotion cards and merchant cards with their offer badges.
//
// There is no discovery service on the platform yet, so the merchant list ships as preview content
// and the live marketplace stores are merged on top of it (see `liveMerchants`). Photos come from
// the artwork the app already bundles.

import type { ImageSourcePropType } from 'react-native';
import type { IconName } from '../components/Icon';
import { exploreWorld } from '../assets/home';
import { serviceArt } from '../assets/services';
import { price, Store } from '../services/marketplace';
import { operatingCountry, operatingCountryFromPhone } from '../services/catalog';

/* ------------------------------------------------------------------ countries */

export interface Country {
  code: string;
  name: string;
  flag: string;
}

/** bundled fallback only — the live list is GET /countries through services/catalog.ts, which
 *  `countryByCode` / `countryFromPhone` consult first */
export const COUNTRIES: Country[] = [
  { code: 'CR', name: 'Costa Rica', flag: '🇨🇷' },
  { code: 'PA', name: 'Panama', flag: '🇵🇦' },
  { code: 'PE', name: 'Peru', flag: '🇵🇪' },
];

export const countryByCode = (code: string): Country => {
  const live = operatingCountry(code);
  if (live) return { code: live.code, name: live.name, flag: live.flag };
  return COUNTRIES.find(c => c.code === code) || COUNTRIES.find(c => c.code === 'PA') || COUNTRIES[0];
};

/** Dial code → the discovery country, so Social opens on the customer's own country instead of a
 *  hardcoded default. Longest dial code first, since '51' is a prefix of nothing here but '506' and
 *  '507' must not be matched by a shorter entry. */
const DIALS: [dial: string, code: string][] = [
  ['506', 'CR'],
  ['507', 'PA'],
  ['51', 'PE'],
];

export function countryFromPhone(phone?: string | null): string | undefined {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return undefined;
  return operatingCountryFromPhone(digits) || DIALS.find(([dial]) => digits.startsWith(dial))?.[1];
}

/* ------------------------------------------------------------------ categories */

export type CategoryKey = 'food' | 'shopping' | 'supermarkets' | 'travel' | 'health' | 'services' | 'entertainment' | 'more';

export interface Category {
  key: CategoryKey;
  label: string;
  icon: IconName;
  bg: string;
  fg: string;
}

/** the eight tiles of "Explore by Category" */
export const CATEGORIES: Category[] = [
  { key: 'food', label: 'Food & Beverage', icon: 'foodFill', bg: '#FFF1E3', fg: '#FF7A00' },
  { key: 'shopping', label: 'Shopping', icon: 'bagFill', bg: '#FFE6F3', fg: '#FF3B8D' },
  { key: 'supermarkets', label: 'Supermarkets', icon: 'cartFill', bg: '#E4EEFF', fg: '#2E7CF6' },
  { key: 'travel', label: 'Travel', icon: 'planeFill', bg: '#E4F8EC', fg: '#1FAE55' },
  { key: 'health', label: 'Health & Wellness', icon: 'heartFill', bg: '#FFE7E6', fg: '#F03B2E' },
  { key: 'services', label: 'Services', icon: 'sliders', bg: '#EFE9FF', fg: '#7B4DFF' },
  { key: 'entertainment', label: 'Entertainment', icon: 'ticketFill', bg: '#FFF4DB', fg: '#F5A300' },
  { key: 'more', label: 'More', icon: 'dotsFill', bg: '#EFF1F6', fg: '#6B7280' },
];

/* ------------------------------------------------------------------ promotions */

export interface Promo {
  key: string;
  title: string;
  sub: string;
  cta: string;
  from: string;
  to: string;
  fg: string;
  art: ImageSourcePropType;
  go: 'offers' | 'cashback' | 'travel';
}

export const PROMOS: Promo[] = [
  { key: 'offers', title: 'Special Offers', sub: 'Near You\nFrom your favorite merchants', cta: 'View Offers', from: '#FDE2FA', to: '#FDE2FA', fg: '#C2185B', art: require('../assets/images/promo/offers.png'), go: 'offers' },
  { key: 'travel', title: 'Travel More for Less', sub: 'Flights, hotels,\nexperiences', from: '#DAFEF4', to: '#DAFEF4', fg: '#128C4A', cta: 'Explore Travel', art: require('../assets/images/promo/travel.png'), go: 'travel' },
  { key: 'cashback', title: 'Cashback & Rewards', sub: 'Shop. Pay. Earn.\nRepeat.', from: '#CFF2FD', to: '#CFF2FD', fg: '#1B5CE6', cta: 'Start Earning', art: require('../assets/images/promo/cashback.png'), go: 'cashback' },
];

/* ------------------------------------------------------------------ merchants */

export type BadgeTone = 'green' | 'orange' | 'blue' | 'purple';

export interface Merchant {
  id: string;
  name: string;
  /** what it is: "Café", "Restaurant", "Supermarket"… */
  kind: string;
  category: CategoryKey;
  city: string;
  country: string;
  photo: ImageSourcePropType;
  /** the corner ribbon on the photo, e.g. "20% OFF" */
  ribbon?: string;
  /** the pill under the name, e.g. "10% Cashback" */
  badge?: string;
  badgeTone?: BadgeTone;
  verified?: boolean;
  rating?: number;
  distance?: string;
  about?: string;
  /** what the customer can claim here */
  offers?: { title: string; detail: string; tone?: BadgeTone }[];
  /** set when the merchant comes from the live marketplace catalogue */
  merchantId?: number;
}

const A = {
  coffee: require('../assets/images/market/coffee.jpg'),
  burger: require('../assets/images/market/burger.jpg'),
  sushi: serviceArt.foodSushi,
  pizza: require('../assets/images/market/pizza.jpg'),
  seafood: require('../assets/images/market/seafood.jpg'),
  dessert: require('../assets/images/market/dessert.jpg'),
  fashion: require('../assets/images/market/fashion.jpg'),
  electronics: require('../assets/images/market/electronics.jpg'),
  giftcard: require('../assets/images/market/giftcard.jpg'),
  health: require('../assets/images/market/health.jpg'),
  market: serviceArt.groceryMarket,
  cart: serviceArt.groceryCart,
  pharmacy: serviceArt.pharmacyAisle,
  hotelBeach: exploreWorld,
  hotelRoom: serviceArt.hotelRoom,
  cinema: serviceArt.cinemaHall,
  fuel: serviceArt.fuelStation,
  spa: serviceArt.insHealth,
};

/** the live marketplace stores, mapped onto the Merchant shape this UI renders */
export function liveMerchants(stores: Store[], country: string): Merchant[] {
  return stores.map(s => {
    const top = s.featured[0];
    return {
      id: `store-${s.id}`,
      merchantId: s.id,
      name: s.name,
      kind: s.category,
      category: 'food',
      city: 'Panama City',
      country,
      photo: s.thumb,
      badge: 'Order now',
      badgeTone: 'blue' as BadgeTone,
      verified: true,
      rating: s.rating,
      distance: s.distance,
      about: s.blurb,
      offers: top ? [{ title: top.name, detail: price(top.price, top.currency) }] : undefined,
    };
  });
}

export const BADGE_TONES: Record<BadgeTone, { bg: string; fg: string }> = {
  green: { bg: '#E3F7EC', fg: '#128C4A' },
  orange: { bg: '#FFF0DC', fg: '#D97706' },
  blue: { bg: '#E3EDFF', fg: '#1B5CE6' },
  purple: { bg: '#EFE6FF', fg: '#6D28D9' },
};

/** the four highlights inside the hero banner */
export const HERO_POINTS: { key: string; label: string; icon: IconName }[] = [
  { key: 'offers', label: 'Exclusive Offers', icon: 'tagFill' },
  { key: 'cashback', label: 'Cashback & Rewards', icon: 'giftFill' },
  { key: 'local', label: 'Local Merchants', icon: 'storeFront' },
  { key: 'pay', label: 'Pay with AppO', icon: 'cardFill' },
];

export type DiscoverTab = 'foryou' | 'following' | 'saved' | 'nearby';

export const DISCOVER_TABS: { key: DiscoverTab; label: string }[] = [
  { key: 'foryou', label: 'For You' },
  { key: 'following', label: 'Following' },
  { key: 'saved', label: 'Saved' },
  { key: 'nearby', label: 'Nearby' },
];
