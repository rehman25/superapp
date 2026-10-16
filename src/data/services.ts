// data/services.ts — the Home services grid and the header of the Marketplace category page.
//
// It holds **no listings**: the app shows only what the server returns. Every restaurant/hotel/
// taxi entry that used to ship here was invented demo content, and was removed on 2026-09-28 at
// the user's request ("jo dummy hai ya static hai remove kardo"). MarketCategoryScreen now renders
// the live catalogue (GET /marketplace/products + /categories) and an honest empty state.

import type { IconName } from '../components/Icon';

export interface Service {
  key: string;
  label: string;
  icon: IconName;
  bg: string;
  fg: string;
  /** category page copy */
  title: string;
  subtitle: string;
  /** opens an app screen / tab instead of the category page */
  route?: 'market' | 'lifestyle';
}

export const SERVICES: Service[] = [
  { key: 'pharmacy', label: 'Pharmacy', icon: 'pharmacyFill', bg: '#DDF6F4', fg: '#0EA5A0',
    title: 'Pharmacy', subtitle: 'Medicines and health essentials, delivered' },
  { key: 'travel', label: 'Travel', icon: 'plane', bg: '#E8F0FF', fg: '#0062FF',
    title: 'Travel', subtitle: 'Flights, hotels, tours & more' },
  { key: 'food', label: 'Food Delivery', icon: 'food', bg: '#FFF3E0', fg: '#F26A1B',
    title: 'Food Delivery', subtitle: 'Restaurants near you, delivered fast' },
  { key: 'taxi', label: 'Taxi & Ride', icon: 'taxi', bg: '#E8F0FF', fg: '#0062FF',
    title: 'Taxi & Ride', subtitle: 'Book a ride and pay with your wallet' },
  { key: 'topup', label: 'Top Up', icon: 'device', bg: '#FFE9EC', fg: '#E11D48',
    title: 'Top Up', subtitle: 'Mobile recharge & data bundles' },
  { key: 'groceries', label: 'Groceries', icon: 'basket', bg: '#E6F8EE', fg: '#16A34A',
    title: 'Groceries', subtitle: 'Supermarkets delivered to your door' },
  { key: 'fuel', label: 'Fuel', icon: 'fuelFill', bg: '#EEE6FF', fg: '#7B4DFF',
    title: 'Fuel', subtitle: 'Pay at the pump with AppO' },
  { key: 'events', label: 'Movies & Events', icon: 'ticket', bg: '#FFE9F0', fg: '#E4306B',
    title: 'Movies & Events', subtitle: 'Cinema tickets, concerts and shows' },
  { key: 'insurance', label: 'Insurance', icon: 'shield', bg: '#E8F0FF', fg: '#0062FF',
    title: 'Insurance', subtitle: 'Protect what matters, pay monthly' },
  { key: 'loans', label: 'Loans', icon: 'coins', bg: '#E6F8EE', fg: '#16A34A',
    title: 'Loans', subtitle: 'Fast credit into your AppO account' },
];

export const serviceByKey = (key: string): Service | undefined => SERVICES.find(s => s.key === key);
