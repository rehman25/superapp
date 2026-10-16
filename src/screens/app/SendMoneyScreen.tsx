// screens/app/SendMoneyScreen.tsx — Transfer, step 1 (portal /transfer: "Recipient Email or
// Phone"). Layout per the Figma "Send Money" frame: recipient field + recent recipients (built
// from the customer's own transfer history), Continue → amount.

import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, radii, spacing } from '../../theme';
import { useAppSelector } from '../../store';
import SamilgoSendScreen from './SamilgoSendScreen';
import { isCredit } from '../../store/sessionSlice';
import { portal } from '../../services/portalApi';
import type { AppStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AppStackParamList, 'SendMoney'>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?\d{7,15}$/;

/** A Samilgo (Mobile PIN) session gets the old app's Send Money (receiver mobile → their cards → card to card);
 *  a BaaS session the portal's transfer below. */
export default function SendMoneyScreen(props: Props) {
  const semOnly = useAppSelector(s => s.auth.semOnly);
  return semOnly ? <SamilgoSendScreen {...props} /> : <BaasSendMoneyScreen {...props} />;
}

function BaasSendMoneyScreen({ navigation, route }: Props) {
  const { transactions } = useAppSelector(s => s.session);
  const [to, setTo] = useState(route.params?.prefillMobile || '');
  const [picked, setPicked] = useState<string | null>(null);

  // recent recipients from outgoing transfers (counterparty name / account)
  const recent = useMemo(() => {
    const seen = new Map<string, { key: string; name: string; detail: string }>();
    for (const t of transactions) {
      if (isCredit(t)) continue;
      const detail = t.counterparty_account || '';
      const name = t.counterparty_name || '';
      if (!detail && !name) continue;
      const key = detail || name;
      if (!seen.has(key)) seen.set(key, { key, name: name || detail, detail: detail || name });
      if (seen.size >= 6) break;
    }
    return [...seen.values()];
  }, [transactions]);

  const clean = to.trim();
  const valid = EMAIL_RE.test(clean) || PHONE_RE.test(clean.replace(/[\s-]/g, ''));
  const [checking, setChecking] = useState(false);
  const [notFound, setNotFound] = useState('');

  /** Transfer step 2 in the Transaction Flows guide: verify the recipient exists and show their
   *  name before the amount screen. A gateway that cannot answer must not block the transfer, so
   *  only an explicit `valid: false` stops here. */
  async function onContinue() {
    if (!valid || checking) return;
    const identifier = EMAIL_RE.test(clean) ? clean : clean.replace(/[\s-]/g, '');
    const r = recent.find(x => x.key === picked);

    setChecking(true);
    setNotFound('');
    let verifiedName = '';
    try {
      const res: any = await portal.verifyRecipient(identifier);
      if (res?.verified === false || res?.valid === false) {
        setNotFound('We could not find an AppO account for this email or phone number.');
        setChecking(false);
        return;
      }
      verifiedName = res?.recipient?.name || res?.recipient_name || '';
    } catch {
      /* verification unavailable — continue and let the transfer itself decide */
    }
    setChecking(false);

    navigation.navigate('TransferAmount', {
      receiverName: verifiedName || r?.name || identifier,
      receiverMobile: identifier,
      verified: !!verifiedName,
    });
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>Send Money</Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>Recipient Email or Phone</Text>
        <View style={styles.search}>
          <TextInput
            value={to}
            onChangeText={t => {
              setTo(t);
              setPicked(null);
            }}
            placeholder="email@example.com or +507…"
            placeholderTextColor={colors.textHint}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            style={styles.searchInput}
          />
          <View style={styles.searchBtn}>
            <Icon name="user" size={18} color={colors.primary} />
          </View>
        </View>
        {clean.length > 0 && !valid ? <Text style={styles.err}>Enter a valid email address or phone number.</Text> : null}
        {notFound ? <Text style={styles.err}>{notFound}</Text> : null}

        <Text style={styles.sectionTitle}>Recent Recipients</Text>
        {recent.length === 0 ? (
          <Text style={styles.empty}>People you send money to will appear here.</Text>
        ) : (
          recent.map(r => (
            <TouchableOpacity
              key={r.key}
              style={styles.recipient}
              onPress={() => {
                setPicked(r.key);
                setTo(r.detail);
              }}>
              <View style={[styles.radio, picked === r.key && styles.radioOn]}>{picked === r.key ? <View style={styles.radioDot} /> : null}</View>
              <View style={{ flex: 1 }}>
                <Text style={styles.recipientName}>{r.name}</Text>
                <Text style={styles.recipientDetail}>{r.detail}</Text>
              </View>
              <View style={styles.recipientIcon}>
                <Icon name="user" size={16} color={colors.primary} />
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
      <View style={styles.footer}>
        <PrimaryButton title="Continue" variant="signup" loading={checking} disabled={!valid} onPress={onContinue} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 70, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '700', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  label: { fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.s },
  search: { flexDirection: 'row', alignItems: 'center', height: 52, borderRadius: radii.lg, backgroundColor: colors.surfaceMuted, paddingLeft: spacing.base, paddingRight: 6 },
  searchInput: { flex: 1, fontSize: 14, color: colors.textInput, padding: 0 },
  searchBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  err: { color: colors.error, fontSize: 12, marginTop: spacing.s },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.xl, marginBottom: spacing.m },
  empty: { fontSize: 13, color: colors.textSecondary },
  recipient: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.borderAlt, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary },
  recipientName: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  recipientDetail: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  recipientIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  footer: { padding: spacing.base },
});
