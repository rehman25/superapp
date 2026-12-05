// store/sessionSlice.ts — the signed-in customer's portal data (what the portal's
// Dashboard / Accounts / Cards / Wallets pages load): user, accounts, cards, Visa cards,
// transactions, loyalty, wallets. Every list is loaded tolerantly so one failing service
// (e.g. the Visa issuer) never blanks the whole app.

import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import {
  Account,
  Card,
  CardPricing,
  Loyalty,
  portal,
  PortalUser,
  Transaction,
  VisaCard,
  Wallet,
} from '../services/portalApi';

export interface SessionState {
  user: PortalUser | null;
  accounts: Account[];
  cards: Card[];
  visaCards: VisaCard[];
  transactions: Transaction[];
  loyalty: Loyalty | null;
  wallets: Wallet[];
  supportedWallets: Wallet[];
  pricing: CardPricing[];
  loading: boolean;
  loadedAt: number | null;
  error: string | null;
}

const initialState: SessionState = {
  user: null,
  accounts: [],
  cards: [],
  visaCards: [],
  transactions: [],
  loyalty: null,
  wallets: [],
  supportedWallets: [],
  pricing: [],
  loading: false,
  loadedAt: null,
  error: null,
};

const quiet = <T>(p: Promise<T>, fallback: T) => p.catch(() => fallback);

/** Load everything the tabs need. `user` may be passed straight from login. */
export const loadSession = createAsyncThunk(
  'session/load',
  async (arg: { user?: PortalUser } | undefined, { getState, rejectWithValue }) => {
    try {
      const existing = (getState() as any).session?.user as PortalUser | null;
      const user = (await quiet(portal.me(), arg?.user ?? existing)) ?? arg?.user ?? existing;
      if (!user) throw new Error('No user');
      const [accounts, cards, transactions, visaCards, loyalty, wallets, supportedWallets, pricing] = await Promise.all([
        quiet(portal.accounts(), [] as Account[]),
        quiet(portal.cards(), [] as Card[]),
        quiet(portal.transactions(), [] as Transaction[]),
        quiet(portal.visa.cards(user.id), [] as VisaCard[]),
        quiet(portal.marketing.userLoyalty(user.id), null as Loyalty | null),
        quiet(portal.wallets(), [] as Wallet[]),
        quiet(portal.supportedWallets(), [] as Wallet[]),
        quiet(portal.cardPricing(), [] as CardPricing[]),
      ]);
      const sorted = [...transactions].sort(
        (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime(),
      );
      return { user, accounts, cards, transactions: sorted, visaCards, loyalty, wallets, supportedWallets, pricing };
    } catch (e: any) {
      return rejectWithValue(e?.message || 'Could not load your account');
    }
  },
);

const sessionSlice = createSlice({
  name: 'session',
  initialState,
  reducers: {
    setUser(state, action: PayloadAction<PortalUser | null>) {
      state.user = action.payload;
    },
    setAccounts(state, action: PayloadAction<Account[]>) {
      state.accounts = action.payload;
    },
    setCards(state, action: PayloadAction<Card[]>) {
      state.cards = action.payload;
    },
    setVisaCards(state, action: PayloadAction<VisaCard[]>) {
      state.visaCards = action.payload;
    },
    setWallets(state, action: PayloadAction<Wallet[]>) {
      state.wallets = action.payload;
    },
    setLoyalty(state, action: PayloadAction<Loyalty | null>) {
      state.loyalty = action.payload ? ({ ...(state.loyalty || {}), ...action.payload } as Loyalty) : null;
    },
    clearSession() {
      return initialState;
    },
  },
  extraReducers: b => {
    b.addCase(loadSession.pending, s => {
      s.loading = true;
      s.error = null;
    })
      .addCase(loadSession.fulfilled, (s, a) => {
        Object.assign(s, a.payload);
        s.loading = false;
        s.loadedAt = Date.now();
      })
      .addCase(loadSession.rejected, (s, a) => {
        s.loading = false;
        s.error = (a.payload as string) || 'Could not load your account';
      });
  },
});

export const { setUser, setAccounts, setCards, setVisaCards, setWallets, setLoyalty, clearSession } = sessionSlice.actions;
export default sessionSlice.reducer;

/* --------------------------------------------------------------- selectors */

export function num(v: unknown): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[^\d.-]/g, ''));
  return isNaN(n) ? 0 : n;
}

/** Primary currency = the currency most of the accounts use (first account wins ties). */
export function primaryCurrency(accounts: Account[]): string {
  const count = new Map<string, number>();
  for (const a of accounts) count.set(a.currency, (count.get(a.currency) || 0) + 1);
  let best = accounts[0]?.currency || 'USD';
  for (const [c, n] of count) if (n > (count.get(best) || 0)) best = c;
  return best;
}

/** Dashboard "Account Overview": totals in the primary currency. */
export function balanceSummary(accounts: Account[]) {
  const currency = primaryCurrency(accounts);
  const own = accounts.filter(a => a.currency === currency);
  const total = own.reduce((s, a) => s + num(a.balance), 0);
  const available = own.reduce((s, a) => s + num(a.available_balance ?? a.balance), 0);
  return { currency, total, available, hold: Math.max(total - available, 0), otherCurrencies: accounts.length - own.length };
}

const SYMBOLS: Record<string, string> = { USD: '$', PEN: 'S/', EUR: '€', GBP: '£', BRL: 'R$', COP: '$', MXN: '$', CNY: '¥' };

/** "S/ 1,234.50" · "$ 100.00" — currency-aware money formatting. */
export function money(v: unknown, currency?: string): string {
  const n = num(v);
  const sym = currency ? SYMBOLS[currency.toUpperCase()] ?? `${currency.toUpperCase()} ` : '$';
  const sep = sym.endsWith(' ') ? '' : ' ';
  return `${sym}${sep}${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const CREDIT = /deposit|credit|cash.?in|refund|revers|receiv|top.?up|incoming|reward|cashback|fund/i;

/** portal's credit/debit test for a transaction row. */
export function isCredit(t: Transaction): boolean {
  const x: any = t;
  if (x.direction) return /in|cr|credit/i.test(String(x.direction));
  if (num(t.amount) < 0) return false;
  return CREDIT.test(`${t.type || ''} ${t.channel || ''}`);
}

export function txnTitle(t: Transaction): string {
  return t.description || t.counterparty_name || humanize(t.type) || 'Transaction';
}

export function humanize(s?: string | null): string {
  return (s || '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, ch => ch.toUpperCase());
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function prettyDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso).slice(0, 10);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function maskAccount(n?: string): string {
  const d = (n || '').replace(/\D/g, '');
  if (d.length < 4) return n || '';
  return `•••• ${d.slice(-4)}`;
}

/** Name embossed on a card when the issuer did not return one. */
export function cardHolderName(user?: PortalUser | null): string {
  return (user?.full_name || user?.email?.split('@')[0] || 'APPO CUSTOMER').toUpperCase();
}
