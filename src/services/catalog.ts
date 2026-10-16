// services/catalog.ts — the platform's reference lists, read live from BaaS instead of being
// shipped in the bundle (2026-09-25, "static data → API" pass):
//   • operating countries   GET /api/v1/countries          (10 on prod: PA PE SV CR US MX CO BR AR NI)
//   • partner banks         GET /api/v1/institutions       (58 banks, `country` on each)
//   • supported currencies  GET /api/v1/marketplace/currencies (CNY EUR PAB PEN USD, `is_active`)
// All three are public (no Bearer). Each list is kept in memory and mirrored to AsyncStorage, so a
// screen renders at once from the last good copy and refreshes behind it; the bundled fallback is
// only used until the first successful fetch ever. Screens read them through the hooks below.
//
// The countries endpoint also returns a `flag` emoji, which is wrong for Panama (it sends the
// Palestine flag) — reported to the client; the flag is derived from the ISO code here instead and
// the API's value is ignored.
// This is NOT the phone-number country picker: that one (data/countries.ts, ~240 dial codes) stays
// bundled, because a customer can register from any country while the platform operates in ten.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import { baas } from '../api/baas';
import { marketplace } from './marketplace';
import type { Institution } from './portalApi';

export interface OperatingCountry {
  code: string; // ISO-2, upper case
  name: string;
  currency: string; // ISO-4217 of the country, e.g. 'USD'
  dial: string; // digits only, e.g. '507'
  flag: string; // regional-indicator emoji from the code
}

export interface Currency {
  code: string;
  name: string;
  symbol: string;
}

export type Bank = Institution;

/** "PA" → the Panama flag emoji (regional-indicator pair) */
export function flagOf(code: string): string {
  return /^[A-Za-z]{2}$/.test(code)
    ? String.fromCodePoint(...code.toUpperCase().split('').map(ch => 0x1f1e6 + ch.charCodeAt(0) - 65))
    : '';
}

/* ------------------------------------------------------------------ fallbacks (prod, 2026-09-25) */

const mk = (code: string, name: string, currency: string, dial: string): OperatingCountry => ({ code, name, currency, dial, flag: flagOf(code) });
const FALLBACK_COUNTRIES: OperatingCountry[] = [
  mk('PA', 'Panama', 'USD', '507'),
  mk('PE', 'Peru', 'PEN', '51'),
  mk('SV', 'El Salvador', 'USD', '503'),
  mk('CR', 'Costa Rica', 'CRC', '506'),
  mk('US', 'United States', 'USD', '1'),
  mk('MX', 'Mexico', 'MXN', '52'),
  mk('CO', 'Colombia', 'COP', '57'),
  mk('BR', 'Brazil', 'BRL', '55'),
  mk('AR', 'Argentina', 'ARS', '54'),
  mk('NI', 'Nicaragua', 'NIO', '505'),
];
/** what the screens used to hard-code, kept only for a phone that has never reached the API */
const FALLBACK_CURRENCIES: Currency[] = [
  { code: 'USD', name: 'US Dollar', symbol: '$' },
  { code: 'PEN', name: 'Peruvian Sol', symbol: 'S/' },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$' },
];
const FALLBACK_BANKS: Bank[] = [];

/* ------------------------------------------------------------------ cache */

interface Catalog<T> {
  get(): T;
  /** true once a real (network or stored) copy replaced the bundled fallback */
  isLive(): boolean;
  load(): Promise<T>;
  subscribe(fn: (v: T) => void): () => void;
}

function define<T>(key: string, fetcher: () => Promise<T>, fallback: T, valid: (v: unknown) => v is T): Catalog<T> {
  let value = fallback;
  let live = false;
  let hydrated: Promise<void> | null = null;
  let inflight: Promise<T> | null = null;
  const listeners = new Set<(v: T) => void>();
  const emit = () => listeners.forEach(l => l(value));

  const hydrate = () =>
    hydrated ||
    (hydrated = AsyncStorage.getItem(key)
      .then(stored => {
        if (!stored || live) return;
        const v = JSON.parse(stored);
        if (valid(v)) {
          value = v;
          live = true;
          emit();
        }
      })
      .catch(() => {}));

  const load = () =>
    inflight ||
    (inflight = (async () => {
      await hydrate();
      try {
        const v = await fetcher();
        if (valid(v)) {
          value = v;
          live = true;
          emit();
          AsyncStorage.setItem(key, JSON.stringify(v)).catch(() => {});
        }
      } catch {
        /* keep the last good copy */
      } finally {
        inflight = null;
      }
      return value;
    })());

  return {
    get: () => value,
    isLive: () => live,
    load,
    subscribe: fn => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}

const nonEmpty = <T>(v: unknown): v is T[] => Array.isArray(v) && v.length > 0;

export const catalog = {
  countries: define<OperatingCountry[]>(
    'appo_catalog_countries_v1',
    async () => {
      const d = await baas.get<any>('/api/v1/countries');
      const list: any[] = Array.isArray(d?.countries) ? d.countries : Array.isArray(d) ? d : [];
      return list
        .filter(c => c && c.code)
        .map(c =>
          mk(
            String(c.code).toUpperCase(),
            String(c.name || c.code),
            String(c.currency || ''),
            String(c.dial_code || c.dial || '').replace(/\D/g, ''),
          ),
        );
    },
    FALLBACK_COUNTRIES,
    nonEmpty,
  ),
  banks: define<Bank[]>(
    'appo_catalog_banks_v1',
    async () => {
      const d = await baas.get<any>('/api/v1/institutions');
      return ((d?.institutions ?? []) as Bank[]).filter(b => b && b.code && b.name);
    },
    FALLBACK_BANKS,
    nonEmpty,
  ),
  currencies: define<Currency[]>(
    'appo_catalog_currencies_v1',
    async () => {
      const list = await marketplace.currencies();
      const out = list
        .filter(c => c && c.code && c.is_active !== false)
        .map(c => ({ code: String(c.code).toUpperCase(), name: String(c.name || c.code), symbol: String(c.symbol || '') }));
      // USD leads (it is the default everywhere), the rest keep the platform's order
      return [...out.filter(c => c.code === 'USD'), ...out.filter(c => c.code !== 'USD')];
    },
    FALLBACK_CURRENCIES,
    nonEmpty,
  ),
};

/** Warm all three caches (app start) so the synchronous readers below have live data. */
export function prefetchCatalog() {
  catalog.countries.load().catch(() => {});
  catalog.banks.load().catch(() => {});
  catalog.currencies.load().catch(() => {});
}

/* ------------------------------------------------------------------ sync readers (cache only) */

export const operatingCountries = () => catalog.countries.get();
export const operatingCountry = (code?: string | null) =>
  code ? catalog.countries.get().find(c => c.code === code.toUpperCase()) : undefined;

/** '+507 6351 6303' → 'PA', by the longest matching dial code of an operating country. */
export function operatingCountryFromPhone(phone?: string | null): string | undefined {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return undefined;
  const hit = catalog.countries
    .get()
    .filter(c => c.dial && digits.startsWith(c.dial))
    .sort((a, b) => b.dial.length - a.dial.length)[0];
  return hit?.code;
}

/* ------------------------------------------------------------------ hooks */

function useCatalog<T>(c: Catalog<T>) {
  const [value, setValue] = useState<T>(c.get());
  const [loading, setLoading] = useState(!c.isLive());
  useEffect(() => {
    let alive = true;
    const off = c.subscribe(v => {
      if (alive) setValue(v);
    });
    c.load().finally(() => {
      if (alive) setLoading(false);
    });
    return () => {
      alive = false;
      off();
    };
  }, [c]);
  return { value, loading, live: c.isLive() };
}

export const useCountries = () => useCatalog(catalog.countries);

/** the partner banks, optionally only those of one country (ISO-2) */
export function useBanks(country?: string) {
  const r = useCatalog(catalog.banks);
  const value = useMemo(
    () => (country ? r.value.filter(b => (b.country || '').toUpperCase() === country.toUpperCase()) : r.value),
    [r.value, country],
  );
  return { ...r, value };
}

export function useCurrencies() {
  const r = useCatalog(catalog.currencies);
  const codes = useMemo(() => r.value.map(c => c.code), [r.value]);
  return { ...r, codes };
}
