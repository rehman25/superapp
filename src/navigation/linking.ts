// navigation/linking.ts — appopay:// deep links (Marketing spec: "Deep links: appopay://offer/…",
// used by push notifications and WhatsApp messages). A link is resolved to an app-stack state and
// pushed on top of Tabs so Back always lands on Home. Links that arrive before sign-in are held
// and opened once the customer is authenticated.

import { createNavigationContainerRef, getStateFromPath, PartialState } from '@react-navigation/native';
import type { AppStackParamList } from './types';

export const navigationRef = createNavigationContainerRef<AppStackParamList>();

export const SCHEME = 'appopay://';

const num = (v: string) => Number(v);

const config = {
  screens: {
    Tabs: { screens: { Home: 'home', Profile: 'profile', Pay: 'pay', VAS: 'vas', Lifestyle: 'lifestyle' } },
    Social: 'social/:tab?',
    Merchant: 'merchant/:id',
    Offers: 'offer/:id?',
    Cashback: 'cashback',
    Discounts: 'discounts',
    Coupons: 'coupons',
    Loyalty: 'loyalty',
    GiftCards: 'gift-cards',
    Referral: 'referral',
    CashbackHistory: 'cashback-history',
    Achievements: 'rewards',
    Leaderboard: 'leaderboard',
    Marketplace: 'marketplace',
    Store: { path: 'store/:merchantId', parse: { merchantId: num } },
    Product: { path: 'product/:merchantId/:productId', parse: { merchantId: num, productId: num } },
    TrackOrder: 'order/:orderId',
    ScanQr: 'scan',
    PayCode: 'my-qr',
    Transactions: 'transactions',
    Cards: 'cards',
    AddCard: 'add-card/:kind?',
    Travel: 'travel/:tab?',
    HotelBookings: 'hotel-bookings',
    RequestCard: 'request-card',
    Notifications: 'notifications',
    Invoices: 'invoices',
    SendMoney: 'send',
    Cash: 'cash',
    VisaDirect: 'visa-direct',
    TwoFactor: 'two-factor',
  },
} as const;

/** appopay://post/abc → merchant/abc (a Social post opens the Merchant screen). */
function toPath(url: string): string | null {
  if (!url.startsWith(SCHEME)) return null;
  let path = url.slice(SCHEME.length).replace(/^\/+/, '');
  path = path.replace(/^post\//, 'merchant/');
  return path;
}

export function stateForUrl(url: string): PartialState<any> | null {
  const path = toPath(url);
  if (path == null) return null;
  const state = getStateFromPath(path, config as any);
  if (!state || !state.routes.length) return null;
  const routes = state.routes[0].name === 'Tabs' ? state.routes : [{ name: 'Tabs' }, ...state.routes];
  return { ...state, routes, index: routes.length - 1 };
}

let pending: string | null = null;

/** Open the link now (signed in + navigator mounted) or keep it until that is true. */
export function openLink(url: string, canOpen: boolean): boolean {
  if (!canOpen || !navigationRef.isReady()) {
    pending = url;
    return false;
  }
  const state = stateForUrl(url);
  if (!state) return false;
  navigationRef.resetRoot(state as any);
  return true;
}

export function flushPendingLink(canOpen: boolean) {
  if (!pending) return;
  const url = pending;
  pending = null;
  openLink(url, canOpen);
}
