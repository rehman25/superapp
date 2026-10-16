// data/currencyFlags.ts — currency code → country flag (the reference app's flag pack in
// src/assets/flags). Accounts, cards and balances carry an ISO-4217 code (PEN, USD, PAB…);
// this maps it to the issuing country's flag so a list of accounts is readable at a glance.

import { currencyFlagAssets } from '../assets/currencyFlags';

/** currency → flag key in assets/flags.ts, plus the name shown next to it */
const CURRENCIES: Record<string, { flag: string; country: string }> = {
  PEN: { flag: 'peru', country: 'Peru' },
  PAB: { flag: 'panama', country: 'Panama' },
  USD: { flag: 'united_states_of_america', country: 'United States' },
  GBP: { flag: 'united_kingdom', country: 'United Kingdom' },
  CHF: { flag: 'switzerland', country: 'Switzerland' },
  CNY: { flag: 'china', country: 'China' },
  JPY: { flag: 'japan', country: 'Japan' },
  KRW: { flag: 'south_korea', country: 'South Korea' },
  INR: { flag: 'india', country: 'India' },
  PKR: { flag: 'pakistan', country: 'Pakistan' },
  BDT: { flag: 'bangladesh', country: 'Bangladesh' },
  LKR: { flag: 'sri_lanka', country: 'Sri Lanka' },
  NPR: { flag: 'nepal', country: 'Nepal' },
  AED: { flag: 'uae', country: 'United Arab Emirates' },
  SAR: { flag: 'saudi_arabia', country: 'Saudi Arabia' },
  TRY: { flag: 'turkey', country: 'Türkiye' },
  RUB: { flag: 'russian_federation', country: 'Russia' },
  UAH: { flag: 'ukraine', country: 'Ukraine' },
  PLN: { flag: 'poland', country: 'Poland' },
  SEK: { flag: 'sweden', country: 'Sweden' },
  NOK: { flag: 'norway', country: 'Norway' },
  DKK: { flag: 'denmark', country: 'Denmark' },
  CAD: { flag: 'canada', country: 'Canada' },
  AUD: { flag: 'australia', country: 'Australia' },
  NZD: { flag: 'new_zealand', country: 'New Zealand' },
  BRL: { flag: 'brazil', country: 'Brazil' },
  ARS: { flag: 'argentina', country: 'Argentina' },
  CLP: { flag: 'chile', country: 'Chile' },
  COP: { flag: 'colombia', country: 'Colombia' },
  MXN: { flag: 'mexico', country: 'Mexico' },
  BOB: { flag: 'bolivia', country: 'Bolivia' },
  PYG: { flag: 'paraguay', country: 'Paraguay' },
  UYU: { flag: 'uruguay', country: 'Uruguay' },
  VES: { flag: 'venezuela', country: 'Venezuela' },
  CRC: { flag: 'costa_rica', country: 'Costa Rica' },
  GTQ: { flag: 'guatemala', country: 'Guatemala' },
  HNL: { flag: 'honduras', country: 'Honduras' },
  NIO: { flag: 'nicaragua', country: 'Nicaragua' },
  DOP: { flag: 'dominican_republic', country: 'Dominican Republic' },
  JMD: { flag: 'jamaica', country: 'Jamaica' },
  TTD: { flag: 'trinidad_and_tobago', country: 'Trinidad and Tobago' },
  CUP: { flag: 'cuba', country: 'Cuba' },
  HTG: { flag: 'haiti', country: 'Haiti' },
  NGN: { flag: 'nigeria', country: 'Nigeria' },
  ZAR: { flag: 'south_africa', country: 'South Africa' },
  KES: { flag: 'kenya', country: 'Kenya' },
  EGP: { flag: 'egypt', country: 'Egypt' },
  PHP: { flag: 'philippines', country: 'Philippines' },
  IDR: { flag: 'indonesia', country: 'Indonesia' },
  MYR: { flag: 'malaysia', country: 'Malaysia' },
  SGD: { flag: 'singapore', country: 'Singapore' },
  THB: { flag: 'thailand', country: 'Thailand' },
  VND: { flag: 'vietnam', country: 'Vietnam' },
  // the euro has no single flag in the pack — show France (the pack has no EU flag)
  EUR: { flag: 'france', country: 'Euro area' },
};

/** Flag image for a currency code, or undefined when the pack has none. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function currencyFlag(currency?: string | null): any | undefined {
  return currencyFlagAssets[(currency || '').trim().toUpperCase()];
}

/** Country name behind a currency code ("PEN" → "Peru"), for sub-labels. */
export function currencyCountry(currency?: string | null): string {
  return CURRENCIES[(currency || '').trim().toUpperCase()]?.country || '';
}
