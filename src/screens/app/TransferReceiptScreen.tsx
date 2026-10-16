// screens/app/TransferReceiptScreen.tsx — Figma "52. Transfer Money" (Payment Successful).
// Reference fragment_send_confirmation.xml: share icon, green tick, "Payment Successful",
// the amount, "<name> has received your money. They can now check their wallet balance.",
// the details card (Transaction ID / Recipient / Payment Date / Notes / Amount sent) and
// "Back to home" + "Send money again".

import React from 'react';
import { Image, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { images } from '../../assets';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, radii, spacing } from '../../theme';
import { formatAmount } from '../../components/AmountInput';
import type { AppStackParamList } from '../../navigation/types';
import BackButton from '../../components/BackButton';

type Props = NativeStackScreenProps<AppStackParamList, 'TransferReceipt'>;

export default function TransferReceiptScreen({ navigation, route }: Props) {
  const { digits, recipient, detail, transactionId, date, notes } = route.params;
  const amount = formatAmount(digits);

  const name = recipient.split(' (')[0];
  const rows: [string, string][] = [
    ['Transaction ID:', transactionId],
    ['Recipient', recipient],
    ['Payment Date', date],
    ['Notes', notes || detail || '—'],
    ['Amount sent', amount],
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.body}>
        <BackButton onPress={() => navigation.navigate('Tabs', { screen: 'Home' })} style={styles.backBtn} />
        <TouchableOpacity style={styles.share} onPress={() => Share.share({ message: `AppO transfer receipt
To: ${recipient}
Amount: $ ${amount}
Transaction ID: ${transactionId}
Date: ${date}` }).catch(() => {})} hitSlop={8}>
          <Icon name="send" size={18} color={colors.textInput} />
        </TouchableOpacity>

        <Image source={images.success} style={styles.tick} resizeMode="contain" />
        <Text style={styles.title}>Payment Successful</Text>
        <Text style={styles.amount}>{amount}</Text>
        <Text style={styles.message}>
          {name} has received your money.{'\n'}They can now check their wallet balance.
        </Text>

        <View style={styles.card}>
          {rows.map(([k, v], i) => (
            <View key={k} style={[styles.row, i === 0 && { marginTop: 0 }]}>
              <Text style={styles.rowKey}>{k}</Text>
              <Text style={styles.rowVal} numberOfLines={1}>
                {v}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={styles.actions}>
        <PrimaryButton
          title="Back to home"
          variant="ghost"
          style={{ flex: 1, height: 48, borderRadius: radii.cta }}
          onPress={() => navigation.navigate('Tabs', { screen: 'Home' })}
        />
        <PrimaryButton
          title="Send money again"
          variant="signup"
          style={{ flex: 1, height: 48, borderRadius: radii.cta }}
          onPress={() => navigation.replace('SendMoney')}
        />
      </View>


    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, alignItems: 'center' },
  backBtn: { position: 'absolute', top: spacing.s, left: spacing.xl, zIndex: 2 },
  share: {
    alignSelf: 'flex-end',
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E6EEF9',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.m,
  },
  tick: { width: 48, height: 48, marginTop: spacing.lg },
  title: { fontSize: 20, color: '#111111', marginTop: spacing.base, fontWeight: '600' },
  amount: { fontSize: 40, fontWeight: '700', color: '#111111', marginTop: spacing.ms },
  message: { fontSize: 14, color: '#8E939B', textAlign: 'center', marginTop: spacing.ms, lineHeight: 20 },
  card: {
    alignSelf: 'stretch',
    backgroundColor: '#F5F6F8',
    borderRadius: 14,
    padding: spacing.base,
    marginTop: spacing.xxxl,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.lg, gap: spacing.base },
  rowKey: { fontSize: 14, color: '#9AA0A6' },
  rowVal: { fontSize: 14, fontWeight: '700', color: '#1C1C1C', flexShrink: 1, textAlign: 'right' },
  actions: { flexDirection: 'row', gap: spacing.m, paddingHorizontal: spacing.xl, paddingBottom: spacing.s },
});
