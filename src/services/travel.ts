// services/travel.ts — hotel booking, Moon's "Travel Booking API — Frontend Handover" (2026-12-01).
//
//   Base   ${TRAVEL_BASE_URL}/api/v1/travel        provider id 2 (the hotel provider, never changes)
//   Auth   the app's own BaaS Bearer (every route but GET /providers) — no separate travel sign-in (user 2026-12-02:
//          "login ap ka apna rahyga"). The module is on UAT only today, so until Moon deploys it to prod the screens say
//          so ("not available yet" for the prod 404, "not connected" for a 401).
//   Flow   countries → cities → hotel-codes → search → PREBOOK → book → booking-detail / cancel
//
// Verified on UAT 2026-12-02 with the doc's test account (reads only — search / prebook / booking-detail, no booking):
// - Every answer is HTTP 200 `{ success, Status: { Code, Description }, … }` even for a bad request — the real result is
//   `Status.Code`: 200 ok · 201 no rooms for these criteria · 400 fix the request · 500 supplier message. `req()` turns
//   anything but 200 into a TravelError with the Description.
// - search answers `HotelResult[] { HotelCode, Currency, Rooms[] }` with NO hotel name — names / stars / address come from
//   hotel-codes, photos from hotel-details (which takes up to 20 comma-separated codes per call, ~3 s).
// - search takes 100 hotel codes in ~6 s; Panama City has 345 hotels, so a city search is split into chunks of 100.
// - `bookings-by-date` lists the WHOLE agency's bookings (every customer), so "My bookings" is NOT built on it: the app
//   keeps the confirmation numbers it booked itself on this phone and reads each through booking-detail.
//
// The rules from the doc, enforced here: prebook always before book; book's totalFare = prebook's TotalFare exactly;
// clientReferenceId is single-use (a new APPO-<user>-<time> per attempt; a reused one is HTTP 409).

import axios, { AxiosError } from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ENV } from '../config/env';
import { baasToken } from '../api/baas';

const PROVIDER = 2;
const host = () => (ENV.TRAVEL_BASE_URL || ENV.BAAS_BASE_URL).replace(/\/+$/, '');
const base = () => `${host()}/api/v1/travel`;

export const NOT_CONNECTED =
  'Hotel booking is not connected to your sign-in yet. It opens here as soon as it goes live.';
export class TravelError extends Error {
  constructor(message: string, public code?: number, public http?: number, public body?: any) {
    super(message);
    this.name = 'TravelError';
  }
}

function signInError(): TravelError {
  return new TravelError(NOT_CONNECTED, undefined, 401);
}

/* ---------------------------------------------------------------- types (as the server sends them) */

export interface TravelCountry { Code: string; Name: string }
export interface TravelCity { Code: string; Name: string }
export interface HotelInfo {
  HotelCode: string;
  HotelName: string;
  /** "FiveStar" … "OneStar" | "All" */
  HotelRating?: string;
  Address?: string;
  Latitude?: string;
  Longitude?: string;
  CityName?: string;
  CountryCode?: string;
}
export interface HotelDetail {
  HotelCode: string;
  HotelName: string;
  /** HTML */
  Description?: string;
  HotelFacilities?: string[];
  Image?: string;
  Images?: string[];
  Address?: string;
  HotelRating?: number;
  CityName?: string;
  CountryName?: string;
  CheckInTime?: string;
  CheckOutTime?: string;
  PhoneNumber?: string;
}
export interface CancelPolicy {
  /** "DD-MM-YYYY HH:mm:ss" */
  FromDate: string;
  ChargeType: 'Fixed' | 'Percentage' | string;
  CancellationCharge: number;
}
export interface HotelRoom {
  Name: string[] | string;
  BookingCode: string;
  Inclusion?: string;
  TotalFare: number;
  TotalTax?: number;
  RoomPromotion?: string[] | string;
  CancelPolicies?: CancelPolicy[];
  MealType?: string;
  IsRefundable?: boolean;
  Amenities?: string[];
}
export interface HotelResult {
  HotelCode: string;
  Currency: string;
  Rooms: HotelRoom[];
  RateConditions?: string[];
}
export interface BookingDetail {
  BookingStatus?: string;
  VoucherStatus?: boolean;
  ConfirmationNumber?: string;
  CheckIn?: string;
  CheckOut?: string;
  BookingDate?: string;
  NoOfRooms?: number;
  HotelDetails?: { HotelName?: string; Rating?: string; AddressLine1?: string; City?: string; HotelCode?: string };
  Rooms?: (HotelRoom & {
    Currency?: string;
    Status?: string;
    CustomerDetails?: { CustomerNames?: { Title?: string; FirstName?: string; LastName?: string; Type?: string }[] }[];
  })[];
  RateConditions?: string[];
}

export interface RoomGuests { adults: number; childrenAges: number[] }
export interface HotelQuery {
  countryCode: string;
  countryName: string;
  cityCode: string;
  cityName: string;
  /** YYYY-MM-DD */
  checkIn: string;
  checkOut: string;
  /** ISO-2 of the guest */
  nationality: string;
  rooms: RoomGuests[];
}
export interface Guest { title: 'Mr' | 'Mrs' | 'Ms'; firstName: string; lastName: string }

/* ---------------------------------------------------------------- transport */

async function req<T = any>(method: 'GET' | 'POST', path: string, body?: Record<string, unknown>, timeout = 60_000): Promise<T> {
  const tok = baasToken.get();
  if (!tok) throw signInError();
  let d: any;
  try {
    const r = await axios.request({
      method,
      url: base() + path,
      data: body,
      timeout,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${tok}` },
    });
    d = r.data;
  } catch (e) {
    const err = e as AxiosError<any>;
    const st = err.response?.status;
    const b = err.response?.data;
    if (st === 401 || st === 403) throw signInError();
    if (st === 404 && typeof b === 'string') throw new TravelError('Hotel booking is not available yet. It opens here as soon as it goes live.', undefined, st, b);
    if (st === 409) throw new TravelError(b?.error || 'This booking was already submitted.', undefined, st, b);
    const words = (b && typeof b === 'object' && (b.Status?.Description || b.error || b.message)) || null;
    if (words) throw new TravelError(String(words), b?.Status?.Code, st, b);
    if (st) throw new TravelError(`Request failed (${st})`, undefined, st, b);
    throw new TravelError(
      err.code === 'ECONNABORTED' ? 'The hotel service took too long to answer. Please try again.' : 'Could not reach the hotel service. Check your internet connection.',
    );
  }
  const code = Number(d?.Status?.Code ?? 200);
  if (code === 201) throw new TravelError('No rooms are available for these dates and guests.', 201, 200, d);
  if (code !== 200) throw new TravelError(String(d?.Status?.Description || 'The hotel service refused the request.'), code, 200, d);
  if (d?.success === false) throw new TravelError(String(d?.error || d?.message || 'Request failed'), undefined, 200, d);
  return d as T;
}

/** Run `jobs` with at most `n` in flight. */
async function limit<T>(n: number, jobs: (() => Promise<T>)[]): Promise<PromiseSettledResult<T>[]> {
  const out: PromiseSettledResult<T>[] = new Array(jobs.length);
  let i = 0;
  const worker = async () => {
    while (i < jobs.length) {
      const k = i++;
      try {
        out[k] = { status: 'fulfilled', value: await jobs[k]() };
      } catch (reason) {
        out[k] = { status: 'rejected', reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, worker));
  return out;
}

const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/* ---------------------------------------------------------------- catalogue (cached for the app's life) */

let countriesCache: TravelCountry[] | null = null;
const citiesCache = new Map<string, TravelCity[]>();
const hotelsCache = new Map<string, HotelInfo[]>();
const detailCache = new Map<string, HotelDetail>();

export async function countries(): Promise<TravelCountry[]> {
  if (countriesCache) return countriesCache;
  const d = await req<{ CountryList: TravelCountry[] }>('GET', `/${PROVIDER}/countries`);
  countriesCache = (d.CountryList || []).sort((a, b) => a.Name.localeCompare(b.Name));
  return countriesCache;
}

export async function cities(countryCode: string): Promise<TravelCity[]> {
  const hit = citiesCache.get(countryCode);
  if (hit) return hit;
  const d = await req<{ CityList: TravelCity[] }>('GET', `/${PROVIDER}/cities/${encodeURIComponent(countryCode)}`);
  const list = (d.CityList || []).sort((a, b) => a.Name.localeCompare(b.Name));
  citiesCache.set(countryCode, list);
  return list;
}

export async function hotelsInCity(cityCode: string): Promise<HotelInfo[]> {
  const hit = hotelsCache.get(cityCode);
  if (hit) return hit;
  const d = await req<{ Hotels: HotelInfo[] }>('GET', `/${PROVIDER}/hotel-codes/${encodeURIComponent(cityCode)}`);
  const list = d.Hotels || [];
  hotelsCache.set(cityCode, list);
  return list;
}

/** Details (photos, description, facilities) for any number of hotels — 20 per call, 3 calls in flight. */
export async function hotelDetails(codes: string[]): Promise<Map<string, HotelDetail>> {
  const missing = codes.filter(c => !detailCache.has(c));
  const jobs = chunk(missing, 20).map(part => () =>
    req<{ HotelDetails: HotelDetail[] }>('POST', `/${PROVIDER}/hotel-details`, { hotelCodes: part.join(',') }),
  );
  const res = await limit(3, jobs);
  res.forEach(r => {
    if (r.status === 'fulfilled') (r.value.HotelDetails || []).forEach(h => detailCache.set(String(h.HotelCode), h));
  });
  const out = new Map<string, HotelDetail>();
  codes.forEach(c => {
    const h = detailCache.get(c);
    if (h) out.set(c, h);
  });
  return out;
}
export const cachedDetail = (code: string) => detailCache.get(code);

/* ---------------------------------------------------------------- search → prebook → book */

/** The last search's results, so the room screen does not carry long booking codes through route params. */
const results = new Map<string, HotelResult>();
export const searchResult = (code: string) => results.get(code);

const SEARCH_CODES_MAX = 400; // 4 calls of 100 — a big city (Dubai) has thousands

export async function search(q: HotelQuery, codes: string[]): Promise<HotelResult[]> {
  const body = (part: string[]) => ({
    checkIn: q.checkIn,
    checkOut: q.checkOut,
    hotelCodes: part.join(','), // a comma-separated STRING, not an array
    guestNationality: q.nationality,
    paxRooms: q.rooms.map(r => ({ adults: r.adults, children: r.childrenAges.length, childrenAges: r.childrenAges })),
    responseTime: 20,
    isDetailedResponse: true,
    filters: { refundable: false, noOfRooms: 0, mealType: 0 },
  });
  const jobs = chunk(codes.slice(0, SEARCH_CODES_MAX), 100).map(part => () =>
    req<{ HotelResult: HotelResult[] }>('POST', `/${PROVIDER}/search`, body(part), 90_000),
  );
  const res = await limit(4, jobs);
  const found: HotelResult[] = [];
  let firstError: unknown = null;
  res.forEach(r => {
    if (r.status === 'fulfilled') found.push(...(r.value.HotelResult || []));
    else if (!(r.reason instanceof TravelError && r.reason.code === 201)) firstError = firstError || r.reason;
  });
  // every chunk failed for a real reason (not "no rooms") → say so instead of an empty list
  if (!found.length && firstError) throw firstError;
  results.clear();
  found.forEach(h => results.set(String(h.HotelCode), h));
  return found;
}

export async function prebook(bookingCode: string): Promise<HotelResult> {
  const d = await req<{ HotelResult: HotelResult[] }>('POST', `/${PROVIDER}/prebook`, { bookingCode, paymentMode: 'Limit' });
  const h = (d.HotelResult || [])[0];
  if (!h?.Rooms?.length) throw new TravelError('This room is no longer available. Please choose another one.');
  return h;
}

export interface BookResult {
  confirmationNumber: string;
  status?: string;
  wallet?: { charged?: number; transaction_id?: string; new_balance?: number };
  raw: any;
}

export async function book(args: {
  bookingCode: string;
  /** prebook's TotalFare, unchanged — the supplier rejects any other amount */
  totalFare: number;
  guests: Guest[];
  email: string;
  phone: string;
  /** customer id for the single-use reference */
  userRef: string;
}): Promise<BookResult> {
  const clientReferenceId = `APPO-${String(args.userRef || 'C').replace(/[^A-Za-z0-9]/g, '').slice(-12)}-${Date.now()}`;
  const d = await req<any>(
    'POST',
    `/${PROVIDER}/book`,
    {
      bookingCode: args.bookingCode,
      paymentMode: 'Wallet', // charges the customer's AppO USD account at book time (live since 2026-12-01)
      guestDetails: args.guests.map(g => ({ title: g.title, firstName: g.firstName.trim(), lastName: g.lastName.trim(), type: 'Adult' })),
      clientReferenceId,
      totalFare: args.totalFare,
      emailId: args.email.trim(),
      phoneNumber: args.phone.trim(),
      bookingType: 'Voucher',
    },
    120_000,
  );
  const conf = d?.ConfirmationNumber || d?.BookResult?.ConfirmationNumber || d?.confirmation_number || d?.confirmationNumber;
  if (!conf) throw new TravelError(String(d?.Status?.Description || 'The booking did not return a confirmation number.'), undefined, 200, d);
  return { confirmationNumber: String(conf), status: d?.BookingStatus || d?.Status?.Description, wallet: d?.wallet, raw: d };
}

export async function bookingDetail(confirmationNumber: string): Promise<BookingDetail> {
  const d = await req<{ BookingDetail: BookingDetail }>('POST', `/${PROVIDER}/booking-detail`, { confirmationNumber, paymentMode: 'Limit' });
  return d.BookingDetail || {};
}

export async function cancelBooking(confirmationNumber: string): Promise<any> {
  return req<any>('POST', `/${PROVIDER}/cancel`, { confirmationNumber });
}

/* ---------------------------------------------------------------- the customer's own bookings (this phone) */

const MINE_KEY = 'appo_hotel_bookings_v1';
export interface MyBooking {
  confirmationNumber: string;
  hotelName: string;
  hotelCode: string;
  city: string;
  checkIn: string;
  checkOut: string;
  total: number;
  currency: string;
  image?: string;
  at: number;
}

export async function myBookings(): Promise<MyBooking[]> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(MINE_KEY)) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export async function rememberBooking(b: MyBooking): Promise<void> {
  try {
    const list = (await myBookings()).filter(x => x.confirmationNumber !== b.confirmationNumber);
    await AsyncStorage.setItem(MINE_KEY, JSON.stringify([b, ...list].slice(0, 100)));
  } catch {
    /* the booking itself is on the server; only the phone's shortcut list is lost */
  }
}

/* ---------------------------------------------------------------- readers */

export const roomName = (r: { Name?: string[] | string }) => (Array.isArray(r.Name) ? r.Name.join(' + ') : r.Name || 'Room');
export const minFare = (h: HotelResult) => Math.min(...h.Rooms.map(r => Number(r.TotalFare) || Infinity));

const STAR_WORDS: Record<string, number> = { OneStar: 1, TwoStar: 2, ThreeStar: 3, FourStar: 4, FiveStar: 5 };
export function stars(v?: string | number | null): number {
  if (typeof v === 'number') return Math.max(0, Math.min(5, Math.round(v)));
  return STAR_WORDS[String(v || '')] || 0;
}

/** HTML from the supplier → plain text (descriptions, rate conditions; the conditions arrive entity-escaped). */
export function plain(html?: string): string {
  return String(html || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<\s*(br|\/p|\/li|\/div|\/h\d)\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/â€™/g, '’')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "DD-MM-YYYY HH:mm:ss" (policies), "YYYY-MM-DD…" (booking detail) or "DD-Mon-YYYY" → "13 Dec 2026". */
export function prettyDate(v?: string): string {
  const s = String(v || '');
  let m = s.match(/^(\d{2})-(\d{2})-(\d{4})/);
  if (m) return `${Number(m[1])} ${MON[Number(m[2]) - 1]} ${m[3]}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${Number(m[3])} ${MON[Number(m[2]) - 1]} ${m[1]}`;
  return s;
}

/** One line per cancellation rule, oldest first. */
export function policyLines(p: CancelPolicy[] | undefined, currency: string): string[] {
  const list = [...(p || [])];
  const key = (x: CancelPolicy) => {
    const m = x.FromDate.match(/^(\d{2})-(\d{2})-(\d{4})/);
    return m ? `${m[3]}${m[2]}${m[1]}` : x.FromDate;
  };
  list.sort((a, b) => key(a).localeCompare(key(b)));
  return list.map((x, i) => {
    const charge = Number(x.CancellationCharge) || 0;
    if (charge === 0) {
      const next = list[i + 1];
      return next ? `Free cancellation until ${prettyDate(next.FromDate)}` : 'Free cancellation';
    }
    const amount = x.ChargeType === 'Percentage' ? `${charge}% of the booking` : money(charge, currency);
    return `From ${prettyDate(x.FromDate)}: ${amount} charge`;
  });
}

export function money(n: number | string | undefined, currency = 'USD'): string {
  const v = Number(n) || 0;
  return `${currency} ${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** YYYY-MM-DD of a local date. */
export function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function nightsBetween(checkIn: string, checkOut: string): number {
  const a = new Date(`${checkIn.slice(0, 10)}T00:00:00`).getTime();
  const b = new Date(`${checkOut.slice(0, 10)}T00:00:00`).getTime();
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/* ---------------------------------------------------------------- flights (and the other non-hotel services)
   Not in Moon's hotel handover — read off the travel web portal (D:/apppay-travel, `api/client.ts` + `TravelService.tsx`)
   and UAT on 2026-12-02 (GET only): `GET /travel/services` lists the 8 services; `GET /travel/flights?from=&to=` →
   `{ success, count, flights: [{ id, airline, flight_num, from, to, dep, arr, duration, price, currency, stops }] }`
   (public, the server's own inventory — sample until a live supplier is connected); `POST /travel/book` creates the
   booking, CHARGES THE WALLET and awards XP (1 XP per $1); `GET /travel/bookings?service_type=` (Bearer) lists the
   customer's own; `POST /travel/bookings/:id/cancel`. Same host + token as the hotels, so the same "not available yet"
   until prod has the module. These answers carry no `Status.Code`, so `req()` treats them as 200 and only stops on
   `success:false` / an HTTP error. */

export interface Flight {
  id: string;
  airline?: string;
  flight_num?: string;
  from?: string;
  to?: string;
  dep?: string;
  arr?: string;
  duration?: string;
  price?: number;
  currency?: string;
  stops?: number;
}

export interface ServiceBooking {
  id?: string;
  booking_id?: string;
  reference?: string;
  service_type?: string;
  item_id?: string;
  item_name?: string;
  name?: string;
  amount?: number | string;
  price?: number | string;
  currency?: string;
  status?: string;
  xp_earned?: number;
  created_at?: string;
  travel_date?: string;
}

export async function flights(from = '', to = ''): Promise<Flight[]> {
  const q = [from.trim() && `from=${encodeURIComponent(from.trim().toUpperCase())}`, to.trim() && `to=${encodeURIComponent(to.trim().toUpperCase())}`]
    .filter(Boolean)
    .join('&');
  const d = await req<{ flights?: Flight[] }>('GET', `/flights${q ? `?${q}` : ''}`);
  return Array.isArray(d?.flights) ? d.flights : [];
}

/** POST /travel/book — the web portal's body exactly: per-person services send quantity = travelers, amount = price × travelers. */
export async function bookService(body: {
  service_type: 'flights' | 'cars' | 'transfers' | 'cruises' | 'packages' | 'insurance' | 'visa';
  item_id: string;
  amount: number;
  currency: string;
  traveler_name: string;
  traveler_email?: string;
  traveler_phone?: string;
  travelers: number;
  quantity: number;
  travel_date?: string;
}): Promise<{ booking: ServiceBooking; ref: string; xp?: number }> {
  const d = await req<any>('POST', '/book', { ...body, payment_method: 'wallet' }, 90_000);
  const b: ServiceBooking = d?.booking || d || {};
  const xp = Number(d?.xp_earned ?? b.xp_earned);
  return { booking: b, ref: String(b.reference ?? b.booking_id ?? b.id ?? '—'), xp: Number.isFinite(xp) ? xp : undefined };
}

export async function serviceBookings(serviceType = ''): Promise<ServiceBooking[]> {
  const d = await req<any>('GET', `/bookings${serviceType ? `?service_type=${encodeURIComponent(serviceType)}` : ''}`);
  return Array.isArray(d) ? d : Array.isArray(d?.bookings) ? d.bookings : [];
}

export async function cancelServiceBooking(id: string): Promise<any> {
  return req<any>('POST', `/bookings/${encodeURIComponent(id)}/cancel`, {});
}

export const bookingId = (b: ServiceBooking) => String(b.id ?? b.booking_id ?? '');
