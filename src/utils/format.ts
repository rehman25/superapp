// utils/format.ts — envelope timestamp + id helpers (reference DateUtils).

function pad(n: number, len = 2): string {
  return String(n).padStart(len, '0');
}

/** ddMMyyyy (reference DateUtils.getTodayDate). */
export function orgDate(d: Date = new Date()): string {
  return pad(d.getDate()) + pad(d.getMonth() + 1) + d.getFullYear();
}

/** HHmmss (reference DateUtils.getTimeNow). */
export function orgTime(d: Date = new Date()): string {
  return pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
}

/** DDMMYYYY for dob / date fields. */
export function toDDMMYYYY(d: Date): string {
  return orgDate(d);
}

/** Reference DateUtils.generateRandom(52): "52" + 14 random digits → 16-digit id. */
export function newRequestId(): string {
  let digits = '';
  for (let i = 0; i < 14; i++) digits += Math.floor(Math.random() * 10);
  return '52' + digits;
}

/** Mask a card/PAN for display: keep first 6 + last 4. */
export function maskPan(pan: string): string {
  const clean = pan.replace(/\s+/g, '');
  if (clean.length < 10) return clean;
  return clean.slice(0, 6) + '******' + clean.slice(-4);
}

/** "DDMMYYYY" → "DD/MM/YYYY" (partial input allowed while typing). */
export function formatDob(digits: string): string {
  const d = digits.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/**
 * Normalise a date string from the ID scanner (YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY,
 * MM-DD-YYYY …) to DDMMYYYY digits. Returns '' when it can't be parsed.
 */
export function parseDobToDDMMYYYY(raw?: string | null): string {
  if (!raw) return '';
  const s = raw.trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/); // YYYY-MM-DD
  if (m) return pad(+m[3]) + pad(+m[2]) + m[1];
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/); // DD-MM-YYYY (or MM-DD-YYYY)
  if (m) {
    const a = +m[1];
    const b = +m[2];
    // if the first part can't be a month, it's the day; otherwise assume DD-MM
    const [dd, mm] = a > 12 ? [a, b] : b > 12 ? [b, a] : [a, b];
    return pad(dd) + pad(mm) + m[3];
  }
  if (/^\d{8}$/.test(s)) return s;
  const t = Date.parse(s);
  if (!Number.isNaN(t)) return toDDMMYYYY(new Date(t));
  return '';
}
