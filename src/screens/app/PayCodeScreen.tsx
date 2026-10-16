// screens/app/PayCodeScreen.tsx — "My QR" (portal: Dashboard "My QR Code" + /qr-pay page):
//   Static QR  — the QR linked to one of the customer's accounts (GET /qr-codes, created with
//                POST /qr-codes { account_id, linked_method: "bank_account" } when missing)
//   Dynamic QR — a one-off QR for a given amount (POST /qr/generate { amount, currency, type })
// Layout per the Figma "Pay Vendor" frame: QR + barcode card, method row, share.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import QRCode from 'react-native-qrcode-svg';
import Barcode from 'react-native-barcode-svg';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, radii, spacing } from '../../theme';
import { useAppSelector } from '../../store';
import { humanize, maskAccount, money } from '../../store/sessionSlice';
import { portal, QrCode } from '../../services/portalApi';
import type { AppStackParamList } from '../../navigation/types';
import SamilgoPayScreen from './SamilgoPayScreen';

type Props = NativeStackScreenProps<AppStackParamList, 'PayCode'>;
type Mode = 'static' | 'dynamic';

const qrValue = (q?: QrCode | null) => (q ? q.qr_string || (typeof q.qr_data === 'string' ? q.qr_data : '') : '');

/** Which "My QR" this is: a Samilgo (Mobile PIN) session gets the old app's Pay screen (customer-presented
 *  UnionPay code + the vendor's push), a BaaS session the portal's QR codes below. */
export default function PayCodeScreen(props: Props) {
  const semOnly = useAppSelector(s => s.auth.semOnly);
  return semOnly ? <SamilgoPayScreen {...props} /> : <BaasPayCodeScreen {...props} />;
}

function BaasPayCodeScreen(_props: Props) {
  const { user, accounts } = useAppSelector(s => s.session);
  const [mode, setMode] = useState<Mode>('static');
  const [accountId, setAccountId] = useState<string>(accounts[0]?.id || '');
  const [codes, setCodes] = useState<QrCode[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [payload, setPayload] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const account = accounts.find(a => a.id === accountId) || accounts[0];

  const loadCodes = useCallback(async () => {
    try {
      setCodes(await portal.qrCodes());
    } catch {
      setCodes([]);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    loadCodes();
  }, [loadCodes]);

  // static: pick the bank_account QR of the selected account, creating it once when missing
  // (POST /qr-codes { account_id, linked_method: "bank_account" }) — only after the list loaded
  const creating = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (mode !== 'static' || !loaded) return;
    setErr('');
    if (!account) {
      setPayload('');
      return;
    }
    const existing = codes.find(c => c.linked_method === 'bank_account' && c.account_id === account.id && qrValue(c));
    if (existing) {
      setPayload(qrValue(existing));
      return;
    }
    if (creating.current.has(account.id)) return;
    creating.current.add(account.id);
    let cancelled = false;
    (async () => {
      setBusy(true);
      try {
        const r: any = await portal.createQrCode({ account_id: account.id, linked_method: 'bank_account' });
        const v = qrValue(r) || qrValue(r?.qr_code);
        if (cancelled) return;
        if (v) {
          setCodes(prev => [...prev, { ...(r?.qr_code || r), id: r?.id || String(Date.now()), account_id: account.id, linked_method: 'bank_account', qr_string: v }]);
          setPayload(v);
        } else setErr(r?.error || 'Could not generate a QR code for this account.');
      } catch (e: any) {
        if (!cancelled) setErr(e?.message || 'Could not generate a QR code for this account.');
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, codes, account, loaded]);

  async function generateDynamic() {
    setBusy(true);
    setErr('');
    try {
      const r = await portal.qrGenerate(Number(amount) || 0, account?.currency || 'USD', 'dynamic');
      if (r.qr) setPayload(r.qr);
      else setErr(r?.error || 'QR generation failed');
    } catch (e: any) {
      setErr(e?.message || 'QR generation failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>My QR Code</Text>
        <TouchableOpacity style={styles.back} disabled={!payload} onPress={() => Share.share({ message: payload }).catch(() => {})} hitSlop={8}>
          <Icon name="send" size={18} color={payload ? colors.textInput : colors.textTertiary} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.segment}>
          {(['static', 'dynamic'] as Mode[]).map(m => (
            <TouchableOpacity key={m} style={[styles.segItem, mode === m && styles.segItemOn]} onPress={() => { setMode(m); setPayload(''); }}>
              <Text style={[styles.segText, mode === m && styles.segTextOn]}>{m === 'static' ? 'Static QR' : 'Dynamic QR'}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={styles.hint}>
          {mode === 'static' ? 'Share your QR code — receive payments instantly from anyone, anywhere.' : 'Generate a new QR code for each payment with a fixed amount.'}
        </Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{user?.full_name || 'AppO Customer'}</Text>
          <Text style={styles.cardSub}>{account ? `${humanize(account.account_type)} · ${maskAccount(account.account_number)}` : 'No account yet'}</Text>
          <View style={styles.qrWrap}>
            {busy ? (
              <ActivityIndicator color={colors.primary} style={{ height: 210 }} />
            ) : payload ? (
              <QRCode value={payload} size={210} />
            ) : (
              <View style={styles.qrEmpty}>
                <Icon name="qr" size={40} color={colors.textTertiary} strokeWidth={1.3} />
                <Text style={styles.empty}>{err || (mode === 'dynamic' ? 'Enter an amount and generate' : 'QR code not available')}</Text>
              </View>
            )}
          </View>
          {account ? (
            <View style={styles.barcode}>
              <Barcode value={account.account_number} format="CODE128" height={48} maxWidth={280} singleBarWidth={1.3} />
            </View>
          ) : null}
          {mode === 'dynamic' && payload ? <Text style={styles.amountTag}>{money(amount || 0, account?.currency || 'USD')}</Text> : null}
        </View>

        {accounts.length > 1 ? (
          <View style={styles.chips}>
            {accounts.map(a => (
              <TouchableOpacity key={a.id} style={[styles.chip, accountId === a.id && styles.chipOn]} onPress={() => { setAccountId(a.id); setPayload(''); }}>
                <Text style={[styles.chipText, accountId === a.id && styles.chipTextOn]}>
                  {humanize(a.account_type)} {maskAccount(a.account_number)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        {mode === 'dynamic' ? (
          <>
            <View style={styles.inputRow}>
              <Text style={styles.addon}>{account?.currency || 'USD'}</Text>
              <TextInput value={amount} onChangeText={v => setAmount(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={colors.textHint} style={styles.input} />
            </View>
            <PrimaryButton title="Generate QR Code" variant="signup" loading={busy} onPress={generateDynamic} style={{ marginTop: spacing.m }} />
          </>
        ) : null}
        {err && payload ? <Text style={styles.err}>{err}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 70, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  segment: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radii.pillWide, padding: 4 },
  segItem: { flex: 1, height: 40, borderRadius: radii.pillWide, alignItems: 'center', justifyContent: 'center' },
  segItemOn: { backgroundColor: colors.primary },
  segText: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  segTextOn: { color: colors.onPrimary },
  hint: { fontSize: 12, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.m, marginBottom: spacing.base },
  card: { backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl, alignItems: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  cardSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  qrWrap: { marginTop: spacing.base, padding: spacing.m, backgroundColor: '#FFFFFF', borderRadius: radii.lg, alignItems: 'center', justifyContent: 'center', minHeight: 230, minWidth: 230 },
  qrEmpty: { alignItems: 'center', gap: spacing.s, padding: spacing.base },
  empty: { fontSize: 12, color: colors.textSecondary, textAlign: 'center', maxWidth: 200 },
  barcode: { marginTop: spacing.m },
  amountTag: { marginTop: spacing.m, fontSize: 18, fontWeight: '800', color: colors.textPrimary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginTop: spacing.base },
  chip: { backgroundColor: colors.surface, borderRadius: radii.chip, paddingHorizontal: spacing.m, paddingVertical: 8, borderWidth: 1, borderColor: colors.surface },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.surfaceSelected },
  chipText: { fontSize: 12, color: colors.textPrimary, fontWeight: '600' },
  chipTextOn: { color: colors.primary },
  inputRow: { flexDirection: 'row', alignItems: 'center', height: 50, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m, backgroundColor: colors.surface, marginTop: spacing.base },
  addon: { color: colors.textSecondary, fontSize: 14, marginRight: spacing.s, fontWeight: '600' },
  input: { flex: 1, fontSize: 18, fontWeight: '700', color: colors.textInput, padding: 0 },
  err: { color: colors.error, fontSize: 12, marginTop: spacing.m, textAlign: 'center' },
});
