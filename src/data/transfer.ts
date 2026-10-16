// data/transfer.ts — Transfer Money helpers (formatting only).
// The invented "suggested recipients" list was removed on 2026-09-28 — a recipient only ever
// comes from the real number/e-mail lookup.

/** "622964******4307" → "6229 64** **** 4307" (reference tvReceiverCardNumber format). */
export function groupMask(mask?: string): string {
  if (!mask) return '**** **** ****';
  return (mask.match(/.{1,4}/g) || [mask]).join(' ');
}

/** "John Doe" + "9597150396" → "John Doe (+1 **** 0396)" (reference confirmation copy). */
export function maskedRecipient(name: string, mobile?: string, cc = '+1'): string {
  if (!mobile) return name;
  return `${name} (${cc} **** ${mobile.slice(-4)})`;
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function longDate(d: Date = new Date()): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** TRX-0000000 style id used on the confirmation screen (reference "TRX-5629478"). */
export function newTransactionId(): string {
  return `TRX-${Math.floor(1000000 + Math.random() * 9000000)}`;
}
