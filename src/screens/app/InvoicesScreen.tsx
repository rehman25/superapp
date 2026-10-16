// screens/app/InvoicesScreen.tsx — portal "Invoices" (/invoices): totals (paid / pending /
// overdue), Your Invoices list, New Invoice (amount, currency, description, due date) →
// POST /invoices, Pay → POST /invoices/{id}/pay.

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, radii, spacing } from '../../theme';
import { humanize, money, num, prettyDate } from '../../store/sessionSlice';
import { Invoice, portal } from '../../services/portalApi';
import { useCurrencies } from '../../services/catalog';
import { showAlert } from '../../components/AppModal';

export default function InvoicesScreen() {
  const { codes: CURRENCIES } = useCurrencies(); // GET /marketplace/currencies, was a fixed USD/PEN/BRL
  const [rows, setRows] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [sheet, setSheet] = useState(false);
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [description, setDescription] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await portal.invoices());
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const sum = (f: (i: Invoice) => boolean) => rows.filter(f).reduce((s, i) => s + num(i.amount), 0);
  const paid = sum(i => i.status === 'paid');
  const pending = sum(i => i.status !== 'paid' && i.status !== 'overdue');
  const overdue = sum(i => i.status === 'overdue');

  async function create() {
    setBusy('create');
    try {
      const r: any = await portal.createInvoice({ amount: amount || '0', currency, description, due_date: due || undefined });
      if (!(r?.id || r?.invoice_number)) throw new Error(r?.error || 'Could not create the invoice');
      setSheet(false);
      setAmount('');
      setDescription('');
      setDue('');
      await load();
      showAlert('Invoices', `Invoice created${r.invoice_number ? ` ${r.invoice_number}` : ''}.`);
    } catch (e: any) {
      showAlert('Invoices', e?.message || 'Could not create the invoice');
    } finally {
      setBusy(null);
    }
  }

  async function pay(i: Invoice) {
    setBusy(i.id);
    try {
      const r: any = await portal.payInvoice(i.id);
      if (r?.error) throw new Error(r.error);
      await load();
      showAlert('Invoices', `Invoice ${i.invoice_number || ''} paid.`);
    } catch (e: any) {
      showAlert('Invoices', e?.message || 'Payment failed');
    } finally {
      setBusy(null);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>Invoices</Text>
        <TouchableOpacity style={styles.back} onPress={() => setSheet(true)} hitSlop={8}>
          <Icon name="plus" size={20} color={colors.textInput} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={styles.body} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.primary} />}>
        <View style={styles.stats}>
          {[
            { l: 'Paid', v: paid, c: colors.success },
            { l: 'Pending', v: pending, c: colors.warningAlt },
            { l: 'Overdue', v: overdue, c: colors.error },
          ].map(s => (
            <View key={s.l} style={styles.stat}>
              <Text style={styles.statLabel}>{s.l}</Text>
              <Text style={[styles.statValue, { color: s.c }]}>{money(s.v, 'USD')}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.sectionTitle}>Your Invoices</Text>
        {rows.length === 0 && !loading ? <Text style={styles.empty}>No invoices yet. Create one with the + button.</Text> : null}
        {rows.map(i => {
          const tone = i.status === 'paid' ? colors.success : i.status === 'overdue' ? colors.error : colors.warningAlt;
          return (
            <View key={i.id} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Invoice #{i.invoice_number || i.id.slice(0, 8)}</Text>
                <Text style={styles.rowMeta}>
                  {i.description || '—'}
                  {i.due_date ? ` · Due ${prettyDate(i.due_date)}` : ''}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Text style={styles.rowAmount}>{money(i.amount, i.currency || 'USD')}</Text>
                <View style={[styles.status, { backgroundColor: `${tone}22` }]}>
                  <Text style={[styles.statusText, { color: tone }]}>{humanize(i.status)}</Text>
                </View>
                {i.status !== 'paid' ? (
                  <TouchableOpacity onPress={() => pay(i)} disabled={busy === i.id}>
                    {busy === i.id ? <ActivityIndicator size="small" color={colors.primary} /> : <Text style={styles.link}>Pay</Text>}
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          );
        })}
      </ScrollView>

      <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
        <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={() => setSheet(false)} />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>New Invoice</Text>
          <Text style={styles.label}>Amount</Text>
          <View style={styles.inputRow}>
            <TextInput value={amount} onChangeText={v => setAmount(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={colors.textHint} style={styles.input} />
          </View>
          <Text style={styles.label}>Currency</Text>
          <View style={styles.chips}>
            {CURRENCIES.map(c => (
              <TouchableOpacity key={c} style={[styles.chip, currency === c && styles.chipOn]} onPress={() => setCurrency(c)}>
                <Text style={[styles.chipText, currency === c && styles.chipTextOn]}>{c}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.label}>Description (optional)</Text>
          <View style={styles.inputRow}>
            <TextInput value={description} onChangeText={setDescription} placeholder="What is this invoice for?" placeholderTextColor={colors.textHint} style={styles.input} />
          </View>
          <Text style={styles.label}>Due date (optional, YYYY-MM-DD)</Text>
          <View style={styles.inputRow}>
            <TextInput value={due} onChangeText={setDue} placeholder="2026-12-31" placeholderTextColor={colors.textHint} style={styles.input} />
          </View>
          <PrimaryButton title="Create Invoice" variant="signup" loading={busy === 'create'} disabled={!(num(amount) > 0)} onPress={create} style={{ marginTop: spacing.xl }} />
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 70, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  stats: { flexDirection: 'row', gap: spacing.s },
  stat: { flex: 1, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.m },
  statLabel: { fontSize: 11, color: colors.textSecondary },
  statValue: { fontSize: 14, fontWeight: '700', marginTop: 4 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.xl, marginBottom: spacing.m },
  empty: { color: colors.textSecondary, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.base, marginBottom: spacing.s },
  rowTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  rowMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  rowAmount: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  status: { borderRadius: radii.chip, paddingHorizontal: 8, paddingVertical: 2 },
  statusText: { fontSize: 10, fontWeight: '700' },
  link: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  scrim: { flex: 1, backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, padding: spacing.xl, paddingBottom: spacing.giant },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  label: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.m, marginBottom: spacing.sm, fontWeight: '600' },
  inputRow: { flexDirection: 'row', alignItems: 'center', height: 48, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m, backgroundColor: colors.surface },
  input: { flex: 1, fontSize: 15, color: colors.textInput, padding: 0 },
  chips: { flexDirection: 'row', gap: spacing.s },
  chip: { backgroundColor: colors.surfaceMuted, borderRadius: radii.chip, paddingHorizontal: spacing.base, paddingVertical: 8 },
  chipOn: { backgroundColor: colors.primary },
  chipText: { fontSize: 13, color: colors.textPrimary, fontWeight: '600' },
  chipTextOn: { color: colors.onPrimary },
});
