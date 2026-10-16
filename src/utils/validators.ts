// utils/validators.ts — business rules from the API spec + reference app.

export interface FieldResult {
  ok: boolean;
  error?: string;
}

const ok: FieldResult = { ok: true };
const fail = (error: string): FieldResult => ({ ok: false, error });

/** Countries excluded from the picker in the reference app. */
export const EXCLUDED_COUNTRIES = ['MO', 'TW', 'HK'];

/**
 * Many countries write the local number with a trunk prefix "0" (Pakistan 0300…, UK 07…,
 * Germany 0…) that must be dropped once a country code is attached: +92 300… is right,
 * +92 0300… is not a number at all. The server does **not** normalise this — it simply
 * concatenates country_code + phone and reports success either way, so the OTP silently goes
 * nowhere. Strip it here, before anything is sent.
 */
export function nationalNumber(value: string, cc?: string): string {
  let v = value.replace(/\D/g, '').replace(/^0+/, '');
  // The switch only knows the **bare local** number: `50763516303` answers "MobileNumber not found"
  // and `+507…` fails pattern validation (checked on prod 2026-09-29). Customers do type the country
  // code in anyway, so strip it when the number starts with the selected dial code and is still long
  // enough to be a real number without it.
  const dial = (cc || '').replace(/\D/g, '');
  if (dial && v.length > dial.length + 5 && v.startsWith(dial)) v = v.slice(dial.length);
  return v;
}

/**
 * Phone: digits only. Reference CommonPhoneFragment accepts ≥ 8 digits; Panama numbers
 * are exactly 8 digits.
 */
export function validateMobile(value: string, cc?: string): FieldResult {
  const v = nationalNumber(value);
  if (!v) return fail('Mobile number is required');
  if (cc === '+507' && v.length !== 8) return fail('Please enter a valid phone number');
  if (v.length < 8 || v.length > 15) return fail('Please enter a valid phone number');
  return ok;
}

/** 6-digit login MPIN. Reject a PIN made of one repeated digit (reference: (\d)\1{5}). */
export function validateMpin(value: string): FieldResult {
  if (!/^\d{6}$/.test(value)) return fail('Please enter 6 digit mobile pin');
  if (/^(\d)\1{5}$/.test(value)) {
    return fail('The mobile PIN must not consist entirely of the same digit to ensure secure access');
  }
  return ok;
}

/** 4-digit transaction PIN. */
export function validateTxnPin(value: string): FieldResult {
  if (!/^\d{4}$/.test(value)) return fail('PIN must be 4 digits');
  return ok;
}

/** 6-digit OTP. */
export function validateOtp(value: string): FieldResult {
  if (!/^\d{6}$/.test(value)) return fail('Code must be 6 digits');
  return ok;
}

/** 16-digit card number. */
export function validateCardNumber(value: string): FieldResult {
  const v = value.replace(/\s+/g, '');
  if (!/^\d{16}$/.test(v)) return fail('Invalid card number. Must be 16 digits.');
  return ok;
}

/** CVV 3 or 4 digits. */
export function validateCvv(value: string): FieldResult {
  if (!/^\d{3,4}$/.test(value)) return fail('Invalid CVV. Must be 3 or 4 digits.');
  return ok;
}

/** Expiry MMYY. */
export function validateExpiryMMYY(value: string): FieldResult {
  const v = value.replace(/\D/g, '');
  if (!/^\d{4}$/.test(v)) return fail('Invalid expiry date format. Use MMYY.');
  const mm = parseInt(v.slice(0, 2), 10);
  if (mm < 1 || mm > 12) return fail('Invalid expiry date format. Use MMYY.');
  return ok;
}

export function validateEmail(value: string): FieldResult {
  if (!value) return fail('Email is required');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return fail('Enter a valid email address');
  return ok;
}

/** National ID — letters/digits, no dots (reference strips everything else). */
export function validateNationalId(value: string): FieldResult {
  if (!value.trim()) return fail('National ID is required');
  if (value.includes('.')) return fail('ID number cannot contain a dot');
  return ok;
}

/** DOB as DDMMYYYY digits; must be a real date, 1950 ≤ year ≤ today. */
export function validateDob(digits: string): FieldResult {
  if (!/^\d{8}$/.test(digits)) return fail('Date of Birth is required');
  const dd = +digits.slice(0, 2);
  const mm = +digits.slice(2, 4);
  const yyyy = +digits.slice(4);
  const d = new Date(yyyy, mm - 1, dd);
  if (d.getFullYear() !== yyyy || d.getMonth() !== mm - 1 || d.getDate() !== dd) {
    return fail('Invalid date format: DD/MM/YYYY');
  }
  if (yyyy < 1950 || d.getTime() > Date.now()) return fail('Invalid date of birth');
  return ok;
}

export function required(value: string, label: string): FieldResult {
  return value && value.trim() ? ok : fail(`${label} is required`);
}
