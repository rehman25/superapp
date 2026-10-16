// services/myOrders.ts — the marketplace orders placed from this device. The service can list
// orders only per merchant, so the app remembers the customer's own order ids to show them again
// (each one is re-read live from GET /marketplace/orders/:id when opened).

import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'appo_mp_orders';

export interface SavedOrder {
  id: number;
  number: string;
  merchantId: number;
  store: string;
  total: string;
  items: number;
  method: string;
  createdAt: string;
}

export async function savedOrders(): Promise<SavedOrder[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SavedOrder[]) : [];
  } catch {
    return [];
  }
}

export async function rememberOrder(o: SavedOrder): Promise<void> {
  const list = (await savedOrders()).filter(x => x.id !== o.id);
  list.unshift(o);
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    /* history only */
  }
}
