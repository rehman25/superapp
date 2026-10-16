// screens/app/B2BScreen.tsx — portal "B2B" (/b2b, /b2b/orders, /b2b/payouts, /b2b/cards,
// /b2b/border-trade): Orders (card-acquiring, QR to pay), Payouts, Virtual Cards, Border Trade.

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import BackButton from '../../components/BackButton';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, radii, spacing } from '../../theme';
import { humanize, money, prettyDate } from '../../store/sessionSlice';
import { portal } from '../../services/portalApi';
import { useCountries, useCurrencies } from '../../services/catalog';

type Tab = 'orders' | 'payouts' | 'cards' | 'trade';
const TABS: { key: Tab; label: string }[] = [
  { key: 'orders', label: 'Orders' },
  { key: 'payouts', label: 'Payouts' },
  { key: 'cards', label: 'Virtual Cards' },
  { key: 'trade', label: 'Border Trade' },
];
// currencies + countries come from the live catalogue (services/catalog.ts); China is kept on the
// border-trade list because that corridor was offered before the countries API existed.
const CHINA = { code: 'CN', name: 'China' };
type Result = { ok: boolean; text: string } | null;

export default function B2BScreen() {
  const [tab, setTab] = useState<Tab>('orders');
  const { codes: CURRENCIES } = useCurrencies();
  const { value: countries } = useCountries();
  const tradeCountries: { code: string; name: string }[] = [
    ...countries.map(c => ({ code: c.code, name: c.name })),
    ...(countries.some(c => c.code === CHINA.code) ? [] : [CHINA]),
  ];
  const [loading, setLoading] = useState(false);
  const [orders, setOrders] = useState<any[]>([]);
  const [payouts, setPayouts] = useState<any[]>([]);
  const [cards, setCards] = useState<any[]>([]);
  const [trades, setTrades] = useState<any[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Result>(null);

  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [description, setDescription] = useState('');
  const [recipient, setRecipient] = useState('');
  const [fromC, setFromC] = useState('PA');
  const [toC, setToC] = useState('PE');
  const [orderQr, setOrderQr] = useState<{ id: string; qr: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [o, p, c, t] = await Promise.all([
      portal.b2b.cardAcquiring().catch(() => []),
      portal.b2b.payouts().catch(() => []),
      portal.b2b.virtualCards().catch(() => []),
      portal.b2b.borderTrades().catch(() => []),
    ]);
    setOrders(o);
    setPayouts(p);
    setCards(c);
    setTrades(t);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function act(key: string, fn: () => Promise<Result>) {
    setBusy(key);
    setMsg(null);
    try {
      const r = await fn();
      setMsg(r);
      if (r?.ok) await load();
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message || 'Failed' });
    } finally {
      setBusy(null);
    }
  }

  const Status = ({ s }: { s?: string }) => (
    <View style={[styles.status, { backgroundColor: s === 'completed' || s === 'active' ? '#E7F7EF' : '#FFF4DB' }]}>
      <Text style={[styles.statusText, { color: s === 'completed' || s === 'active' ? colors.success : colors.warningAlt }]}>{humanize(s || 'pending')}</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>B2B</Text>
        <View style={{ width: 44 }} />
      </View>
      <View style={styles.tabs}>
        {TABS.map(t => (
          <TouchableOpacity key={t.key} style={[styles.tab, tab === t.key && styles.tabOn]} onPress={() => { setTab(t.key); setMsg(null); }}>
            <Text style={[styles.tabText, tab === t.key && styles.tabTextOn]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.primary} />}>
        {tab === 'orders' ? (
          <>
            <Text style={styles.sectionTitle}>Create Order</Text>
            <Text style={styles.sub}>Generate a B2B payment order with a QR code.</Text>
            <View style={styles.form}>
              <View style={styles.inputRow}><Text style={styles.addon}>{currency}</Text><TextInput value={amount} onChangeText={v => setAmount(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="Order amount" placeholderTextColor={colors.textHint} style={styles.input} /></View>
              <View style={styles.chips}>{CURRENCIES.map(c => <TouchableOpacity key={c} style={[styles.chip, currency === c && styles.chipOn]} onPress={() => setCurrency(c)}><Text style={[styles.chipText, currency === c && styles.chipTextOn]}>{c}</Text></TouchableOpacity>)}</View>
              <View style={styles.inputRow}><TextInput value={description} onChangeText={setDescription} placeholder="Order description" placeholderTextColor={colors.textHint} style={styles.input} /></View>
              <PrimaryButton title="Create Order" variant="signup" loading={busy === 'order'} disabled={!amount} onPress={() => act('order', async () => {
                const r: any = await portal.b2b.createCardAcquiring({ amount: amount || '0', currency, description });
                const id = r?.id || r?.orderId;
                if (!id) return { ok: false, text: r?.error || 'Could not create order' };
                setOrderQr({ id, qr: r.qr_string || `APPO-B2B-ORDER-${id}` });
                setAmount(''); setDescription('');
                return { ok: true, text: `Order ${id} created.` };
              })} />
              {msg ? <Text style={[styles.msg, { color: msg.ok ? colors.success : colors.error }]}>{msg.text}</Text> : null}
              {orderQr ? (
                <View style={styles.qrBox}>
                  <QRCode value={orderQr.qr} size={160} />
                  <Text style={styles.sub}>Scan to pay B2B order</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.sectionTitle}>Orders</Text>
            {orders.length === 0 ? <Text style={styles.empty}>No orders yet.</Text> : orders.map((o: any, i) => (
              <View key={o.id ?? o.orderId ?? i} style={styles.row}>
                <View style={{ flex: 1 }}><Text style={styles.rowTitle}>Order {String(o.id ?? o.orderId ?? '').slice(0, 8)}</Text><Text style={styles.rowMeta}>{o.description || '—'} · {prettyDate(o.created_at)}</Text></View>
                <Text style={styles.rowAmount}>{money(o.amount, o.currency || 'USD')}</Text>
                <Status s={o.status} />
              </View>
            ))}
          </>
        ) : null}

        {tab === 'payouts' ? (
          <>
            <Text style={styles.sectionTitle}>New Payout</Text>
            <Text style={styles.sub}>Send a B2B payout.</Text>
            <View style={styles.form}>
              <View style={styles.inputRow}><Text style={styles.addon}>$</Text><TextInput value={amount} onChangeText={v => setAmount(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={colors.textHint} style={styles.input} /></View>
              <View style={styles.inputRow}><TextInput value={recipient} onChangeText={setRecipient} placeholder="Recipient (account or card)" placeholderTextColor={colors.textHint} style={styles.input} /></View>
              <PrimaryButton title="Send Payout" variant="signup" loading={busy === 'payout'} disabled={!amount || !recipient} onPress={() => act('payout', async () => {
                const r: any = await portal.b2b.createPayout({ amount: amount || '0', recipient });
                if (r?.success || r?.id) { setAmount(''); setRecipient(''); return { ok: true, text: `Payout of ${money(amount, 'USD')} sent.` }; }
                return { ok: false, text: r?.error || 'Payout failed' };
              })} />
              {msg ? <Text style={[styles.msg, { color: msg.ok ? colors.success : colors.error }]}>{msg.text}</Text> : null}
            </View>
            <Text style={styles.sectionTitle}>Payout History</Text>
            {payouts.length === 0 ? <Text style={styles.empty}>No payouts yet.</Text> : payouts.map((p: any, i) => (
              <View key={p.id ?? i} style={styles.row}>
                <View style={{ flex: 1 }}><Text style={styles.rowTitle}>{p.recipient || 'Payout'}</Text><Text style={styles.rowMeta}>{prettyDate(p.created_at)}</Text></View>
                <Text style={styles.rowAmount}>{money(p.amount, p.currency || 'USD')}</Text>
                <Status s={p.status} />
              </View>
            ))}
          </>
        ) : null}

        {tab === 'cards' ? (
          <>
            <Text style={styles.sectionTitle}>Your B2B Virtual Cards</Text>
            <PrimaryButton title="Issue Virtual Card" variant="signup" loading={busy === 'card'} onPress={() => act('card', async () => {
              const r: any = await portal.b2b.createVirtualCard();
              return r?.id || r?.card_number ? { ok: true, text: 'B2B virtual card issued.' } : { ok: false, text: r?.error || 'Could not issue card' };
            })} style={{ marginBottom: spacing.m }} />
            {msg ? <Text style={[styles.msg, { color: msg.ok ? colors.success : colors.error }]}>{msg.text}</Text> : null}
            {cards.length === 0 ? <Text style={styles.empty}>No B2B cards yet.</Text> : cards.map((c: any, i) => (
              <View key={c.id ?? i} style={styles.row}>
                <View style={{ flex: 1 }}><Text style={styles.rowTitle}>•••• {String(c.card_number || c.last4 || '').slice(-4)}</Text><Text style={styles.rowMeta}>{c.card_holder || c.name || 'B2B virtual'} · {prettyDate(c.created_at)}</Text></View>
                <Status s={c.status} />
                {c.id ? (
                  <TouchableOpacity disabled={busy === c.id} onPress={() => act(c.id, async () => {
                    const next = c.status === 'frozen' ? 'active' : 'frozen';
                    const r: any = await portal.b2b.setVirtualCardStatus(c.id, next);
                    return r?.error ? { ok: false, text: r.error } : { ok: true, text: `Card ${next}.` };
                  })}>
                    {busy === c.id ? <ActivityIndicator size="small" color={colors.primary} /> : <Text style={styles.link}>{c.status === 'frozen' ? 'Unfreeze' : 'Freeze'}</Text>}
                  </TouchableOpacity>
                ) : null}
              </View>
            ))}
          </>
        ) : null}

        {tab === 'trade' ? (
          <>
            <Text style={styles.sectionTitle}>New Border Trade</Text>
            <Text style={styles.sub}>Create a cross-border trade.</Text>
            <View style={styles.form}>
              <View style={styles.inputRow}><Text style={styles.addon}>$</Text><TextInput value={amount} onChangeText={v => setAmount(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={colors.textHint} style={styles.input} /></View>
              <Text style={styles.label}>From Country</Text>
              <View style={styles.chips}>{tradeCountries.map(c => <TouchableOpacity key={c.code} style={[styles.chip, fromC === c.code && styles.chipOn]} onPress={() => setFromC(c.code)}><Text style={[styles.chipText, fromC === c.code && styles.chipTextOn]}>{c.name}</Text></TouchableOpacity>)}</View>
              <Text style={styles.label}>To Country</Text>
              <View style={styles.chips}>{tradeCountries.map(c => <TouchableOpacity key={c.code} style={[styles.chip, toC === c.code && styles.chipOn]} onPress={() => setToC(c.code)}><Text style={[styles.chipText, toC === c.code && styles.chipTextOn]}>{c.name}</Text></TouchableOpacity>)}</View>
              <PrimaryButton title="Create Trade" variant="signup" loading={busy === 'trade'} disabled={!amount} onPress={() => act('trade', async () => {
                const r: any = await portal.b2b.createBorderTrade({ amount: amount || '0', from_country: fromC, to_country: toC });
                if (r?.success || r?.id) { setAmount(''); return { ok: true, text: 'Border trade created.' }; }
                return { ok: false, text: r?.error || 'Could not create trade' };
              })} />
              {msg ? <Text style={[styles.msg, { color: msg.ok ? colors.success : colors.error }]}>{msg.text}</Text> : null}
            </View>
            <Text style={styles.sectionTitle}>Trade History</Text>
            {trades.length === 0 ? <Text style={styles.empty}>No trades yet.</Text> : trades.map((t: any, i) => (
              <View key={t.id ?? i} style={styles.row}>
                <View style={{ flex: 1 }}><Text style={styles.rowTitle}>{t.from_country || '—'} → {t.to_country || '—'}</Text><Text style={styles.rowMeta}>{prettyDate(t.created_at)}</Text></View>
                <Text style={styles.rowAmount}>{money(t.amount, t.currency || 'USD')}</Text>
                <Status s={t.status} />
              </View>
            ))}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  tabs: { flexDirection: 'row', gap: spacing.s, paddingHorizontal: spacing.base, paddingBottom: spacing.s },
  tab: { flex: 1, height: 34, borderRadius: radii.chip, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.primary },
  tabText: { fontSize: 12, fontWeight: '600', color: colors.textInput },
  tabTextOn: { color: colors.onPrimary },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.m, marginBottom: spacing.xs },
  sub: { fontSize: 12, color: colors.textSecondary, marginBottom: spacing.m },
  form: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, gap: spacing.s, marginBottom: spacing.base },
  label: { fontSize: 12, color: colors.textSecondary, fontWeight: '600', marginTop: spacing.xs },
  inputRow: { flexDirection: 'row', alignItems: 'center', height: 46, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m },
  addon: { color: colors.textSecondary, fontSize: 14, marginRight: spacing.s },
  input: { flex: 1, fontSize: 14, color: colors.textInput, padding: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  chip: { backgroundColor: colors.surfaceMuted, borderRadius: radii.chip, paddingHorizontal: spacing.m, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.primary },
  chipText: { fontSize: 12, color: colors.textPrimary, fontWeight: '600' },
  chipTextOn: { color: colors.onPrimary },
  msg: { fontSize: 12, fontWeight: '600' },
  qrBox: { alignItems: 'center', gap: spacing.s, paddingTop: spacing.m },
  empty: { color: colors.textSecondary, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.m, marginBottom: spacing.s },
  rowTitle: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  rowMeta: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  rowAmount: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  status: { borderRadius: radii.chip, paddingHorizontal: 8, paddingVertical: 3 },
  statusText: { fontSize: 10, fontWeight: '700' },
  link: { color: colors.primary, fontWeight: '700', fontSize: 12 },
});
