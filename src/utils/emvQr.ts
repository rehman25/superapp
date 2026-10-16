// utils/emvQr.ts — minimal EMVCo merchant-presented QR (MPM) reader.
// The gateway's `analyze_qrc_data` tells us the QR's channel/mode/type, but the merchant
// strings the "Pay to Merchant" card shows (name, city, MID, TID) are in the payload itself,
// so they are parsed locally and used as the fallback when the API shape differs.
//
// Tags used: 59 merchant name · 60 merchant city · 54 amount · 53 currency ·
//            26–51 merchant account templates (sub-tag 01/02 = merchant id) ·
//            62 additional data (sub-tag 07 = terminal label).

export interface EmvQrInfo {
  merchantName?: string;
  city?: string;
  amount?: string;
  currency?: string;
  mid?: string;
  tid?: string;
  isEmv: boolean;
}

function parseTlv(payload: string): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  while (i + 4 <= payload.length) {
    const tag = payload.slice(i, i + 2);
    const len = parseInt(payload.slice(i + 2, i + 4), 10);
    if (!/^\d{2}$/.test(tag) || isNaN(len)) break;
    const value = payload.slice(i + 4, i + 4 + len);
    if (value.length < len) break;
    out[tag] = value;
    i += 4 + len;
  }
  return out;
}

export function parseEmvQr(payload: string): EmvQrInfo {
  const data = (payload || '').trim();
  const top = parseTlv(data);
  // an EMV MPM payload always starts with "00" (payload format indicator)
  const isEmv = !!top['00'] && Object.keys(top).length > 2;
  if (!isEmv) return { isEmv: false };

  let mid: string | undefined;
  for (let t = 26; t <= 51; t++) {
    const key = String(t).padStart(2, '0');
    if (!top[key]) continue;
    const sub = parseTlv(top[key]);
    mid = sub['01'] || sub['02'] || sub['00'];
    if (mid) break;
  }

  const extra = top['62'] ? parseTlv(top['62']) : {};

  return {
    isEmv: true,
    merchantName: top['59'],
    city: top['60'],
    amount: top['54'],
    currency: top['53'],
    mid,
    tid: extra['07'] || extra['01'],
  };
}

/** Merchant details from the analyze_qrc_data response, whatever shape it comes back in. */
export function merchantFromResponse(resp: any): Partial<EmvQrInfo> {
  const d = resp?.resp_data ?? resp ?? {};
  const f = d.fields ?? d.qr_code_info ?? d;
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const v = f?.[k] ?? d?.[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return undefined;
  };
  return {
    merchantName: pick('merchant_name', 'merchantName', 'acceptor_name', 'name', 'fld43'),
    city: pick('merchant_city', 'city', 'merchantCity'),
    mid: pick('merchant_id', 'mid', 'acceptor_id', 'merchantId'),
    tid: pick('terminal_id', 'tid', 'terminal_label', 'terminalId'),
    amount: pick('amount', 'txn_amount', 'transaction_amount'),
  };
}
