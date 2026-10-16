// assets/vas.ts — the client's AppO value-added-service artwork (Coupon, Offer, WhatsApp Offer,
// Discount, Loyalty, Cash Back): the VAS tab's boxes and the banner on each service's own screen.

import type { ImageSourcePropType } from 'react-native';

export type VasKey = 'coupon' | 'offers' | 'whatsapp' | 'discount' | 'loyalty' | 'cashback';

export const vasArt: Record<VasKey, ImageSourcePropType> = {
  coupon: require('./images/vas/coupon.jpg'),
  offers: require('./images/vas/offers.jpg'),
  whatsapp: require('./images/vas/whatsapp.jpg'),
  discount: require('./images/vas/discount.jpg'),
  loyalty: require('./images/vas/loyalty.jpg'),
  cashback: require('./images/vas/cashback.jpg'),
};

/** width / height of each artwork (the WhatsApp card is taller than the logo banners) */
export const vasRatio: Record<VasKey, number> = {
  coupon: 1000 / 367,
  offers: 1000 / 367,
  whatsapp: 1000 / 469,
  discount: 1000 / 367,
  loyalty: 1000 / 367,
  cashback: 1000 / 367,
};
