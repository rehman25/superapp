// store/cartSlice.ts — the marketplace cart. One store per order (the service takes one
// merchant_id per order), so adding from another store asks to replace the cart first.

import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { MpProduct } from '../services/marketplace';

export interface CartLine {
  product: MpProduct;
  qty: number;
}

export interface CartState {
  merchantId: number | null;
  storeName: string;
  lines: CartLine[];
  address: string;
}

const initialState: CartState = { merchantId: null, storeName: '', lines: [], address: '' };

const slice = createSlice({
  name: 'cart',
  initialState,
  reducers: {
    /** add `qty` of a product; a different store's product starts a new cart */
    addToCart(s, a: PayloadAction<{ product: MpProduct; qty?: number; storeName: string }>) {
      const { product, qty = 1, storeName } = a.payload;
      if (s.merchantId !== product.merchant_id) {
        s.merchantId = product.merchant_id;
        s.storeName = storeName;
        s.lines = [];
      }
      const line = s.lines.find(l => l.product.id === product.id);
      if (line) line.qty += qty;
      else s.lines.push({ product, qty });
    },
    setQty(s, a: PayloadAction<{ productId: number; qty: number }>) {
      const line = s.lines.find(l => l.product.id === a.payload.productId);
      if (!line) return;
      line.qty = Math.max(1, Math.min(99, a.payload.qty));
    },
    removeLine(s, a: PayloadAction<number>) {
      s.lines = s.lines.filter(l => l.product.id !== a.payload);
      if (s.lines.length === 0) s.merchantId = null;
    },
    setAddress(s, a: PayloadAction<string>) {
      s.address = a.payload;
    },
    clearCart(s) {
      s.lines = [];
      s.merchantId = null;
      s.storeName = '';
    },
  },
});

export const { addToCart, setQty, removeLine, setAddress, clearCart } = slice.actions;
export default slice.reducer;

export const cartCount = (c: CartState) => c.lines.reduce((n, l) => n + l.qty, 0);
export const cartSubtotal = (c: CartState) => c.lines.reduce((n, l) => n + (parseFloat(l.product.price) || 0) * l.qty, 0);
