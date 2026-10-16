// screens/app/WhatsAppBankingScreen.tsx — portal "WhatsApp Banking" (/whatsapp): Balance,
// Payment Link, Bill Pay, Transfer — POST /whatsapp/{balance|payment-link|bill-pay|transfer}.

import React, { useState } from 'react';
import { ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import BackButton from '../../components/BackButton';
import Icon, { IconName } from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, radii, spacing } from '../../theme';
import { money } from '../../store/sessionSlice';
import { portal } from '../../services/portalApi';

type Result = { ok: boolean; text: string } | null;

function Section({ icon, title, sub, children }: { icon: IconName; title: string; sub: string; children: React.ReactNode }) {
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.headIcon}>
          <Icon name={icon} size={20} color="#25D366" />
        </View>
        <View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.sub}>{sub}</Text>
        </View>
      </View>
      {children}
    </View>
  );
}

function Msg({ r }: { r: Result }) {
  if (!r) return null;
  return <Text style={[styles.msg, { color: r.ok ? colors.success : colors.error }]}>{r.text}</Text>;
}

export default function WhatsAppBankingScreen() {
  const [busy, setBusy] = useState<string | null>(null);
  const [balance, setBalance] = useState<Result>(null);
  const [linkAmount, setLinkAmount] = useState('');
  const [linkDesc, setLinkDesc] = useState('');
  const [link, setLink] = useState<Result>(null);
  const [biller, setBiller] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [bill, setBill] = useState<Result>(null);
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [transfer, setTransfer] = useState<Result>(null);

  async function run(key: string, fn: () => Promise<Result>, set: (r: Result) => void) {
    setBusy(key);
    set(null);
    try {
      set(await fn());
    } catch (e: any) {
      set({ ok: false, text: e?.message || 'Failed' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>WhatsApp Banking</Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Section icon="wallet" title="Balance" sub="Check your balance over WhatsApp.">
          <PrimaryButton
            title="Check Balance"
            variant="signup"
            loading={busy === 'balance'}
            onPress={() =>
              run(
                'balance',
                async () => {
                  const r: any = await portal.whatsapp.balance();
                  return r?.success || r?.balance != null
                    ? { ok: true, text: `Balance: ${money(r.balance ?? r.available_balance ?? 0, r.currency || 'USD')}${r.message ? ` — ${r.message}` : ''}` }
                    : { ok: false, text: r?.error || 'Failed' };
                },
                setBalance,
              )
            }
          />
          <Msg r={balance} />
        </Section>

        <Section icon="tag" title="Payment Link" sub="Generate a shareable payment link.">
          <View style={styles.inputRow}>
            <Text style={styles.addon}>$</Text>
            <TextInput value={linkAmount} onChangeText={v => setLinkAmount(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={colors.textHint} style={styles.input} />
          </View>
          <View style={styles.inputRow}>
            <TextInput value={linkDesc} onChangeText={setLinkDesc} placeholder="Description" placeholderTextColor={colors.textHint} style={styles.input} />
          </View>
          <PrimaryButton
            title="Generate Link"
            variant="signup"
            loading={busy === 'link'}
            disabled={!linkAmount}
            onPress={() =>
              run(
                'link',
                async () => {
                  const r: any = await portal.whatsapp.paymentLink({ amount: linkAmount, description: linkDesc });
                  const url = r?.link || r?.payment_link || r?.url;
                  if (url) {
                    Share.share({ message: url }).catch(() => {});
                    return { ok: true, text: url };
                  }
                  return r?.success ? { ok: true, text: r.message || 'Link created.' } : { ok: false, text: r?.error || 'Failed' };
                },
                setLink,
              )
            }
          />
          <Msg r={link} />
        </Section>

        <Section icon="bill" title="Bill Pay" sub="Pay a biller over WhatsApp.">
          <View style={styles.inputRow}>
            <TextInput value={biller} onChangeText={setBiller} placeholder="Biller name" placeholderTextColor={colors.textHint} style={styles.input} />
          </View>
          <View style={styles.inputRow}>
            <Text style={styles.addon}>$</Text>
            <TextInput value={billAmount} onChangeText={v => setBillAmount(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={colors.textHint} style={styles.input} />
          </View>
          <PrimaryButton
            title="Pay Bill"
            variant="signup"
            loading={busy === 'bill'}
            disabled={!biller || !billAmount}
            onPress={() =>
              run(
                'bill',
                async () => {
                  const r: any = await portal.whatsapp.billPay({ biller, amount: billAmount });
                  return r?.success ? { ok: true, text: 'Bill paid.' } : { ok: false, text: r?.error || 'Failed' };
                },
                setBill,
              )
            }
          />
          <Msg r={bill} />
        </Section>

        <Section icon="send" title="Transfer" sub="Send money over WhatsApp.">
          <View style={styles.inputRow}>
            <TextInput value={to} onChangeText={setTo} autoCapitalize="none" placeholder="Recipient (email or phone)" placeholderTextColor={colors.textHint} style={styles.input} />
          </View>
          <View style={styles.inputRow}>
            <Text style={styles.addon}>$</Text>
            <TextInput value={amount} onChangeText={v => setAmount(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={colors.textHint} style={styles.input} />
          </View>
          <PrimaryButton
            title="Send"
            variant="signup"
            loading={busy === 'transfer'}
            disabled={!to || !amount}
            onPress={() =>
              run(
                'transfer',
                async () => {
                  const r: any = await portal.whatsapp.transfer({ to, amount });
                  return r?.success ? { ok: true, text: 'Transfer sent.' } : { ok: false, text: r?.error || 'Failed' };
                },
                setTransfer,
              )
            }
          />
          <Msg r={transfer} />
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 70, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2, gap: spacing.base },
  card: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, gap: spacing.s },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, marginBottom: spacing.xs },
  headIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#E8F9EE', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  inputRow: { flexDirection: 'row', alignItems: 'center', height: 46, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m, backgroundColor: colors.surface },
  addon: { color: colors.textSecondary, fontSize: 15, marginRight: spacing.s },
  input: { flex: 1, fontSize: 14, color: colors.textInput, padding: 0 },
  msg: { fontSize: 12, fontWeight: '600', marginTop: spacing.xs },
});
