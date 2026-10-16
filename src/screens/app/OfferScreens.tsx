// screens/app/OfferScreens.tsx — Cashback, Discounts, Coupons, Offers and Loyalty as their own
// screens (opened from the Pay tab and Home). Each is the VAS screen locked to one section, so
// the data, activation, coupon check and loyalty redeem logic live in one place (RewardsScreen).
// (The old app's promotions-feed design was tried here on 2026-10-09 and removed at the user's request —
// the app keeps its own design; services/promotions.ts stays as the data client for that old feed.)

import React from 'react';
import RewardsScreen from './RewardsScreen';

export const CashbackScreen = () => <RewardsScreen only="cashback" />;
export const DiscountsScreen = () => <RewardsScreen only="discount" />;
export const CouponsScreen = () => <RewardsScreen only="coupon" />;
export const OffersScreen = () => <RewardsScreen only="offers" />;
export const LoyaltyScreen = () => <RewardsScreen only="loyalty" />;
