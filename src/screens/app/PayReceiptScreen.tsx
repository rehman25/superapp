// screens/app/PayReceiptScreen.tsx — Figma "Payment receipt" for Scan & Pay: success mark,
// amount, merchant, reference rows, barcode, Share the Receipt / Back to Home.

import React, { useMemo } from 'react';
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Barcode from 'react-native-barcode-svg';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, radii, spacing } from '../../theme';
import { useAppSelector } from '../../store';
import { money } from '../../store/sessionSlice';
import { longDate, newTransactionId } from '../../data/transfer';
import type { AppStackParamList } from '../../navigation/types';
import BackButton from '../../components/BackButton';

type Props = NativeStackScreenProps<AppStackParamList, 'PayReceipt'>;

export default function PayReceiptScreen({ navigation, route }: Props) {
  const { amount, merchantName, mid, tid, cardNumber, couponCode, discount, pointsEarned } = route.params;
  const user = useAppSelector(s => s.session.user);
  const txn = useMemo(() => newTransactionId(), []);
  const date = useMemo(() => longDate(), []);

  // Only real values: the coupon that was applied and the points the loyalty API actually awarded.
  const rows: [string, string][] = [
    ['Transaction ID', txn],
    ['Merchant', merchantName],
    ['Merchant ID', mid || '—'],
    ['Terminal ID', tid || '—'],
    ['Paid from', cardNumber],
    ['Customer', user?.full_name || user?.email || '—'],
    ['Date', date],
    ...(couponCode ? ([['Coupon', `${couponCode} (−${money(discount || 0, 'USD')})`]] as [string, string][]) : []),
    ...(pointsEarned != null ? ([['Loyalty points', `+${pointsEarned}`]] as [string, string][]) : []),
    ['Status', 'Successful'],
  ];

  const text = `AppO payment receipt\n${rows.map(r => `${r[0]}: ${r[1]}`).join('\n')}\nAmount: ${money(amount, 'USD')}`;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.top}>
          <BackButton onPress={() => navigation.navigate('Tabs', { screen: 'Home' })} />
          <TouchableOpacity style={styles.round} onPress={() => Share.share({ message: text }).catch(() => {})}>
            <Icon name="send" size={18} color={colors.primary} />
          </TouchableOpacity>
        </View>
        <View style={styles.badge}>
          <Icon name="check" size={30} color={colors.onPrimary} strokeWidth={2.4} />
        </View>
        <Text style={styles.title}>Payment Successful</Text>
        <Text style={styles.amount}>{money(amount, 'USD')}</Text>
        <Text style={styles.sub}>Paid to {merchantName}</Text>

        <View style={styles.card}>
          {rows.map(([k, v]) => (
            <View key={k} style={styles.row}>
              <Text style={styles.rowKey}>{k}</Text>
              <Text style={styles.rowVal} numberOfLines={1}>
                {v}
              </Text>
            </View>
          ))}
          <View style={styles.barcode}>
            <Barcode value={txn.replace(/\W/g, '')} format="CODE128" height={44} maxWidth={260} singleBarWidth={1.2} />
          </View>
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <PrimaryButton title="Share the Receipt" variant="ghost" onPress={() => Share.share({ message: text }).catch(() => {})} style={{ flex: 1 }} />
        <PrimaryButton title="Back to Home" variant="signup" onPress={() => navigation.navigate('Tabs', { screen: 'Home' })} style={{ flex: 1 }} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  body: { padding: spacing.base, paddingBottom: spacing.xl, alignItems: 'center' },
  top: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  badge: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center', marginTop: spacing.base },
  title: { fontSize: 18, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.m },
  amount: { fontSize: 34, fontWeight: '800', color: colors.textBlack, marginTop: spacing.xs },
  sub: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  card: { alignSelf: 'stretch', backgroundColor: colors.surfaceMuted, borderRadius: radii.xl, padding: spacing.base, marginTop: spacing.xl },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.ms, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  rowKey: { color: colors.textSecondary, fontSize: 13 },
  rowVal: { color: colors.textPrimary, fontSize: 13, fontWeight: '600', maxWidth: '60%', textAlign: 'right' },
  barcode: { alignItems: 'center', paddingTop: spacing.base },
  footer: { flexDirection: 'row', gap: spacing.m, padding: spacing.base },
});
