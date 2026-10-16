// services/baas.ts — every BaaS endpoint the customer app uses, one section per chapter of
// the Mobile API Documentation v1.1. Request/response names follow the document; where UAT
// answers with a different key the observed one is accepted too (pickList / pickFirst).

import { baas, BaasError, pickFirst, pickList } from '../api/baas';

/* ------------------------------------------------------------------ 1. Authentication */

export interface BaasUser {
  id: string;
  email?: string;
  phone?: string;
  full_name?: string;
  kyc_status?: string;
  country?: string;
  role?: string;
}

export interface AuthResult {
  success: boolean;
  token: string;
  user: BaasUser;
}

/** POST /api/v1/auth/login {email, password}. The design signs in with a phone number, so the
 *  identifier is sent as both `email` and `phone`; BaaS matches whichever it stores.
 *  (The legacy `/api/login` is 404 on UAT since the cleanup-uat-v7 image, 2026-09-23.) */
export function login(email: string, password: string, phone?: string) {
  return baas.post<AuthResult>('/api/v1/auth/login', { email, password, phone: phone || email });
}

export function register(p: { email: string; password: string; full_name: string; phone: string; country: string }) {
  return baas.post<AuthResult>('/api/register', p);
}

export function me() {
  return baas.get<BaasUser>('/api/v1/me').then(d => (pickFirst<BaasUser>(d, 'user') ?? d) as BaasUser);
}

export function kycVerify(document_type: string, document_number: string) {
  return baas.post<{ status: string; reference: string; provider: string }>('/api/v1/kyc/verify', {
    document_type,
    document_number,
  });
}

export const twoFactor = {
  enable: () => baas.post<{ enabled: boolean; secret: string }>('/api/v1/2fa/enable'),
  verify: (token: string) => baas.post<{ verified: boolean }>('/api/v1/2fa/verify', { token }),
  status: () => baas.get<{ enabled: boolean }>('/api/v1/2fa/status'),
};

/* ----------------------------------------------------------------------- 2. Accounts */

export interface BaasAccount {
  id: string;
  account_number: string;
  account_type: string;
  currency: string;
  balance: string | number;
  status: string;
}

export interface BaasTransaction {
  id: string;
  type: string;
  amount: string | number;
  description?: string;
  status?: string;
  created_at?: string;
  currency?: string;
  reference?: string;
}

export const accounts = () => baas.get('/api/v1/accounts').then(d => pickList<BaasAccount>(d, 'accounts'));
export const transactions = () =>
  baas.get('/api/v1/transactions').then(d => pickList<BaasTransaction>(d, 'transactions'));
export const openAccount = (code: string, account_type: string, initial_deposit: number) =>
  baas.post<{ id: string; account_number: string }>(`/api/v1/institutions/${code}/open-account`, {
    account_type,
    initial_deposit,
  });

/* ----------------------------------------------------------------- 3. Money movement */

export interface MoveResult {
  success: boolean;
  reference?: string;
  new_balance?: string | number;
}

export const cashIn = (method: string, amount: number, bank?: string) =>
  baas.post<MoveResult>('/api/v1/cashin', { method, amount, bank });
export const cashOut = (method: string, amount: number, bank?: string) =>
  baas.post<MoveResult>('/api/v1/cashout', { method, amount, bank });
export const transfer = (to: string, amount: number, description?: string) =>
  baas.post<MoveResult>('/api/v1/transfer', { to, amount, description });

export const advancedCashIn = {
  initiate: (method: string, amount: number) =>
    baas.post<{ otp_sent: boolean }>('/api/v1/advanced-banking/cash-in/initiate', { method, amount }),
  verify: (otp: string, method: string, amount: number) =>
    baas.post<MoveResult>('/api/v1/advanced-banking/cash-in/verify', { otp, method, amount }),
};
export const advancedCashOut = {
  initiate: (method: string, amount: number) =>
    baas.post<{ otp_sent: boolean }>('/api/v1/advanced-banking/cash-out/initiate', { method, amount }),
  verify: (otp: string, method: string, amount: number) =>
    baas.post<MoveResult>('/api/v1/advanced-banking/cash-out/verify', { otp, method, amount }),
};

/* -------------------------------------------------------- 4. QR codes (customer side) */

export type QrCategory = 'bank_account' | 'loyalty' | 'cashback' | 'coupon' | 'wallet' | 'p2p' | 'card';

export interface BaasQrCode {
  id: string;
  linked_method?: string;
  qr_data?: any;
  qr_string?: string;
  status?: string;
}

export const myQrCodes = () => baas.get('/api/v1/qr-codes').then(d => pickList<BaasQrCode>(d, 'qr_codes', 'qrCodes'));
export const createQrCode = (account_id: string, linked_method: QrCategory, amount?: number) =>
  baas.post<{ id: string; qr_string: string; qr_format?: string }>('/api/v1/qr-codes', {
    account_id,
    linked_method,
    amount,
  });

/* ------------------------------------------------------- 5. QR payments (acquirer) */

export interface QrScanResult {
  merchant?: any;
  amount?: string | number;
  type?: string;
  vas?: any;
}

const routeMissing = (e: unknown) => e instanceof BaasError && e.status === 404;

/** Documented: POST /appo-qr/scan { qr_string }. UAT (2026-09-10) has no such route — it serves
 *  POST /appo-qr/parse { qrCode } → { parsed: { merchantAccount, network, … } } and
 *  POST /appo-qr/validate { qrCode } → { valid, network, serviceType } instead, so those are the
 *  fallback when scan answers 404. */
export async function qrScan(qr_string: string): Promise<QrScanResult & Record<string, any>> {
  try {
    return await baas.post<QrScanResult>('/api/v1/appo-qr/scan', { qr_string });
  } catch (e) {
    if (!routeMissing(e)) throw e;
  }
  const [parsed, validated] = await Promise.all([
    baas.post<any>('/api/v1/appo-qr/parse', { qrCode: qr_string }),
    baas.post<any>('/api/v1/appo-qr/validate', { qrCode: qr_string }).catch(() => null),
  ]);
  if (validated && validated.valid === false) throw new BaasError('This QR code is not valid.', 400);
  const inner = parsed?.parsed || {};
  return {
    ...parsed,
    ...inner,
    merchant: inner.merchant || inner.merchantAccount,
    type: validated?.serviceType || parsed?.serviceType || inner.initiationMethod,
    network: parsed?.network || inner.network?.name,
  };
}

/** Documented: POST /appo-qr/pay { qr_string, amount }. Not deployed on UAT yet (404). */
export async function qrPay(qr_string: string, amount: number): Promise<MoveResult> {
  try {
    return await baas.post<MoveResult>('/api/v1/appo-qr/pay', { qr_string, amount });
  } catch (e) {
    if (routeMissing(e)) throw new BaasError('QR payment is not available on this server yet.', 404);
    throw e;
  }
}
/** Documented as { qr_string }; UAT answers { success, qrCode, qrType, network, crc }. */
export const qrGenerate = (amount: number, currency: string, type: QrCategory | string) =>
  baas
    .post<any>('/api/v1/appo-qr/generate', { amount, currency, type })
    .then(d => pickFirst<string>(d, 'qr_string', 'qrCode', 'qr_code') || '');

/* ------------------------------------------------------ 6/7. Cards (UnionPay / Visa) */

export interface BaasCard {
  id: string;
  card_number: string;
  card_type?: string;
  status?: string;
  network?: string;
  expiry?: string;
}

export const cards = () => baas.get('/api/v1/cards').then(d => pickList<BaasCard>(d, 'cards'));
export const requestCard = (card_type: string, network: string) =>
  baas.post<BaasCard>('/api/v1/cards/request', { card_type, network });
export const blockCard = (id: string) => baas.post<{ success: boolean }>(`/api/v1/cards/${id}/block`);
export const unblockCard = (id: string) => baas.post<{ success: boolean }>(`/api/v1/cards/${id}/unblock`);
export const setCardPin = (id: string, pin: string) => baas.post<{ success: boolean }>(`/api/v1/cards/${id}/pin`, { pin });
export const cardBalance = (id: string) => baas.get<{ balance: string | number; currency: string }>(`/api/v1/cards/${id}/balance`);
export const cardTransactions = (id: string) =>
  baas.get(`/api/v1/cards/${id}/transactions`).then(d => pickList<BaasTransaction>(d, 'transactions'));

export const visa = {
  cards: () => baas.get('/api/v1/visa-issuing/cards').then(d => pickList<BaasCard>(d, 'cards')),
  create: (card_type: string) => baas.post<BaasCard>('/api/v1/visa-issuing/cards/create', { card_type }),
  block: (id: string) => baas.post<{ success: boolean }>(`/api/v1/visa-issuing/cards/${id}/block`),
  unblock: (id: string) => baas.post<{ success: boolean }>(`/api/v1/visa-issuing/cards/${id}/unblock`),
  setPin: (id: string, pin: string) => baas.post<{ success: boolean }>(`/api/v1/visa-issuing/cards/${id}/pin`, { pin }),
  fund: (id: string, amount: number, currency = 'USD') =>
    baas.post<MoveResult>(`/api/v1/visa-issuing/cards/${id}/fund`, { amount, currency }),
  /** Add Money from an external Visa card (AFT pay-in). The document lists { cardNumber,
   *  cardExpiry, amount }; UAT validates sender* + recipient* fields (observed 2026-09-10:
   *  "Missing required sender fields: senderCardNumber, senderCardExpiry, senderFirstName,
   *  senderLastName" then "…recipient fields: recipientAccountNumber, recipientFirstName,
   *  recipientLastName"), so both sets are sent. cardExpiry "MM/YY". */
  aftPayIn: (a: {
    cardNumber: string;
    cardExpiry: string;
    amount: number;
    currency?: string;
    senderFirstName: string;
    senderLastName: string;
    recipientAccountNumber: string;
    recipientFirstName?: string;
    recipientLastName?: string;
  }) =>
    baas.post<MoveResult>('/api/v1/visa/aft/payin', {
      cardNumber: a.cardNumber,
      cardExpiry: a.cardExpiry,
      amount: a.amount,
      currency: a.currency || 'USD',
      senderCardNumber: a.cardNumber,
      senderCardExpiry: a.cardExpiry,
      senderFirstName: a.senderFirstName,
      senderLastName: a.senderLastName,
      recipientAccountNumber: a.recipientAccountNumber,
      recipientFirstName: a.recipientFirstName || a.senderFirstName,
      recipientLastName: a.recipientLastName || a.senderLastName,
    }),
  eligibility: (cardNumber: string, amount: number) =>
    baas.post<{ eligible: boolean }>('/api/v1/visa/eligibility/check', { cardNumber, amount }),
};

/* ------------------------------------------------------------- 8. Marketing (offers) */

export interface BaasOffer {
  id: string;
  name?: string;
  type?: string;
  value?: string;
  description?: string;
  merchant_name?: string;
  merchant_id?: string;
  city?: string;
  country?: string;
  min_amount?: string;
  max_discount?: string;
  status?: string;
  start_date?: string;
  end_date?: string;
  qr_code?: string;
  code?: string;
}

export const marketing = {
  cashbackOffers: () => baas.get('/api/v1/marketing/cashback-offers').then(d => pickList<BaasOffer>(d, 'offers')),
  discounts: () => baas.get('/api/v1/marketing/discounts').then(d => pickList<BaasOffer>(d, 'discounts', 'offers')),
  coupons: () => baas.get('/api/v1/marketing/coupons').then(d => pickList<BaasOffer>(d, 'coupons', 'offers')),
  loyalty: () => baas.get<any>('/api/v1/marketing/loyalty').then(d => pickFirst<any>(d, 'loyalty') ?? d),
  userLoyalty: (userId: string) =>
    baas
      .get<any>(`/api/v1/marketing/loyalty/user/${userId}`)
      .then(d => (pickFirst<any>(d, 'loyalty') ?? d) as { tier?: string; points_balance?: number | string }),
  redeem: (points: number) => baas.post<{ success: boolean; cash_value: number | string }>('/api/v1/marketing/loyalty/redeem', { points }),
  activateOffer: (id: string) => baas.post<{ success: boolean; status: string }>(`/api/v1/marketing/offers/${id}/activate`),
  campaigns: () => baas.get<any>('/api/v1/marketing/campaigns'),
  marketplace: () => baas.get('/api/v1/marketing/marketplace').then(d => pickList<any>(d, 'products')),
};

/* --------------------------------------------------------------------- 9. Wallets */

export interface BaasWallet {
  id?: string;
  name: string;
  code: string;
  status?: string;
  nfc?: boolean;
  qr?: boolean;
  online?: boolean;
  networks?: string[];
}

export const wallets = {
  mine: () => baas.get('/api/v1/wallets').then(d => pickList<BaasWallet>(d, 'wallets')),
  supported: () => baas.get('/api/v1/wallets/supported').then(d => pickList<BaasWallet>(d, 'wallets')),
  bind: (code: string) => baas.post<{ success: boolean }>('/api/v1/wallets/bind', { code }),
};

/* -------------------------------------------------------------------- 10. Invoices */

export interface BaasInvoice {
  id: string;
  invoice_number: string;
  amount: string | number;
  status: string;
  currency?: string;
  description?: string;
}

export const invoices = {
  list: () => baas.get('/api/v1/invoices').then(d => pickList<BaasInvoice>(d, 'invoices')),
  create: (amount: number, currency: string, description: string) =>
    baas.post<{ id: string; invoice_number: string }>('/api/v1/invoices', { amount, currency, description }),
  pay: (id: string) => baas.post<{ success: boolean }>(`/api/v1/invoices/${id}/pay`),
};

/* ------------------------------------------------------------- 12. SecurePay (link) */

export const securePay = {
  payByLink: (mid: string, amount: number, currency: string) =>
    baas.post<{ linkId: string; payLinkUrl: string }>('/api/v1/securepay/paybylink', { mid, amount, currency }),
  status: (linkId: string) => baas.get<any>(`/api/v1/securepay/paybylink/${linkId}`),
};

/* ------------------------------------------------------------------ 14. Marketplace */

export interface MarketProduct {
  id: string;
  name: string;
  price: string | number;
  currency?: string;
  category?: string;
  stock?: number;
  description?: string;
  images?: string[];
}

export const marketplace = {
  categories: () => baas.get('/api/v1/marketplace/categories').then(d => pickList<{ id: string; name: string; icon?: string }>(d, 'categories')),
  currencies: () => baas.get('/api/v1/marketplace/currencies').then(d => pickList<any>(d, 'currencies')),
  products: (merchantId?: string) =>
    baas.get('/api/v1/marketplace/products', merchantId ? { merchantId } : undefined).then(d => pickList<MarketProduct>(d, 'products')),
  product: (id: string) => baas.get<MarketProduct>(`/api/v1/marketplace/products/${id}`),
  validateCoupon: (coupon_code: string, amount: number) =>
    baas.post<{ valid: boolean; discount_amount: number | string }>('/api/v1/marketplace/coupons/validate', { coupon_code, amount }),
  cashback: (phone: string) => baas.get<any>(`/api/v1/marketplace/cashback/${phone}`),
  createOrder: (items: any[], customer_phone: string, total: number) =>
    baas.post<{ id: string; order_number: string; status: string }>('/api/v1/marketplace/orders', { items, customer_phone, total }),
  order: (id: string) => baas.get<any>(`/api/v1/marketplace/orders/${id}`),
  paymentLink: (orderId: string) => baas.post<{ payment_link: string; link_id: string }>(`/api/v1/marketplace/orders/${orderId}/payment-link`),
};
