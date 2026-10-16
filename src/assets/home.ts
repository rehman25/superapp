// assets/home.ts — home-screen artwork copied from the reference app's drawables so the
// Figma "35. Home" frames render with the same images.
//   banner1–4 + banner_appopay → the "Offers Near You" carousel (reference `banners`)
//   banner5–8                   → the per-tab promotion banner (reference setBannerByPosition)
//   ic_*                        → the Cashback/Discount/Offers/Coupons/Loyalty tab icons

export const homeBanners = [
  require('./images/home/banner1.webp'),
  require('./images/home/banner2.webp'),
  require('./images/home/banner3.webp'),
  require('./images/home/banner4.webp'),
  require('./images/home/banner_appopay.webp'),
];

export const tabBanners = [
  require('./images/home/banner5.webp'),
  require('./images/home/banner6.webp'),
  require('./images/home/banner7.webp'),
  require('./images/home/banner8.webp'),
  require('./images/home/banner5.webp'),
];

export const tabIcons = {
  CASHBACK: require('./images/home/ic_cashback.png'),
  DISCOUNT: require('./images/home/ic_discount.png'),
  OFFERS: require('./images/home/ic_offer.png'),
  COUPONS: require('./images/home/ic_coupon.png'),
  LOYALTY: require('./images/home/ic_loyalty.png'),
};

export const brandLogos = {
  union: require('./images/home/bottom_logo_union.png'),
  visa: require('./images/home/visa.png'),
  visaWhite: require('./images/home/visa_white.png'), // dark card art
  unionClean: require('./images/home/unionpay_clean.png'),
  appo: require('./images/appo_ai_pay.png'),
};

/** the reference Home's artwork — "Explore the World" banner + Featured in Marketplace */
export const exploreWorld = require('./images/home/banner_explore.jpg');
export const promoArt = {
  food: require('./images/home/promo_food.jpg'),
  ride: require('./images/home/promo_ride.jpg'),
  qr: require('./images/home/promo_qr.jpg'),
  shop: require('./images/home/promo_shop.jpg'),
};
export const featuredArt = {
  earbuds: require('./images/home/product_earbuds.jpg'),
  shoes: require('./images/home/product_shoes.jpg'),
  watch: require('./images/home/product_watch.jpg'),
  bag: require('./images/home/product_bag.jpg'),
};

export const offerPlaceholder = require('./images/home/ic_offer.png');
export const frameBalance = require('./images/home/frame_balance.png');
