// services/stepUp.ts — the 6-digit confirmation the specs ask for before money moves:
//   • Transaction Flows guide, Transfer step 4: "OTP Request — system sends OTP for transfer"
//   • Visa Card UI spec, Screen 4: "2FA OTP input field — OTP Code (6 digits, from authenticator
//     app or SMS)"
// Both wordings are covered here: if the customer has 2FA switched on, the code comes from their
// authenticator app and is checked with POST /2fa/verify; otherwise an SMS OTP is sent over the
// legacy SEM gateway (mobile_app_send_otp / mobile_app_verify_otp) and checked there.

import { portal } from './portalApi';
import * as auth from './authService';
import { COUNTRIES } from '../data/countries';
import { ALLOW_PREVIEW } from '../config/env';

export type StepUpMode = 'authenticator' | 'sms';

export interface StepUp {
  mode: StepUpMode;
  /** what to show under the OTP boxes */
  hint: string;
  /** false when the SMS could not be sent — the preview code is accepted instead */
  sent: boolean;
  cc?: string;
  local?: string;
}

/** "+507 6351 6303" → { cc: '507', local: '63516303' } using the dial codes we ship. */
export function splitPhone(phone?: string | null): { cc: string; local: string } {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return { cc: '', local: '' };
  const dials = [...new Set(COUNTRIES.map(c => c.dial))].sort((a, b) => b.length - a.length);
  const hit = dials.find(d => digits.startsWith(d));
  return hit ? { cc: hit, local: digits.slice(hit.length) } : { cc: '', local: digits };
}

const mask = (local: string) => (local.length > 3 ? `•••• ${local.slice(-3)}` : local);

/** Decide the channel and, for SMS, send the code. Never throws — a gateway that is down falls
 *  back to the preview path so the flow stays walkable (ALLOW_PREVIEW). */
export async function beginStepUp(phone?: string | null): Promise<StepUp> {
  const enabled = await portal.twoFactor
    .status()
    .then(r => !!r?.enabled)
    .catch(() => false);

  if (enabled) {
    return { mode: 'authenticator', sent: true, hint: 'Enter the 6-digit code from your authenticator app.' };
  }

  const { cc, local } = splitPhone(phone);
  if (!cc || !local) {
    return { mode: 'sms', sent: false, hint: 'We could not read your phone number. Use the test code to continue.' };
  }
  try {
    await auth.sendOtp(local, cc);
    return { mode: 'sms', sent: true, cc, local, hint: `We sent a 6-digit code to ${mask(local)}.` };
  } catch {
    return {
      mode: 'sms',
      sent: false,
      cc,
      local,
      hint: ALLOW_PREVIEW ? 'The SMS gateway did not respond. Use the test code to continue.' : 'We could not send the code. Try again.',
    };
  }
}

/** Throws with a readable message when the code is wrong. */
export async function verifyStepUp(s: StepUp, code: string): Promise<void> {
  if (!/^\d{6}$/.test(code)) throw new Error('Enter the 6-digit code.');

  // preview path: only when the real channel was unavailable, never as a bypass of a sent code
  if (!s.sent && ALLOW_PREVIEW) {
    if (code === '123456') return;
    throw new Error('Incorrect code.');
  }

  if (s.mode === 'authenticator') {
    const r = await portal.twoFactor.verify(code);
    if (!r?.verified) throw new Error(r?.error || 'Incorrect code.');
    return;
  }

  await auth.verifyOtp(s.local || '', s.cc || '', code);
}
