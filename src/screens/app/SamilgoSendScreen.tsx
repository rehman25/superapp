// screens/app/SamilgoSendScreen.tsx — the old Kotlin app's Send Money, step 1 (SendMoneyFragment), for a
// Samilgo (Mobile PIN) session. User 2026-10-06: *"i want to send money flow from old app"*.
//
// Old screen, kept as-is in structure: "Reciever Mobile Number" → country / dial code (selectable here — user
// 2026-10-06 — but, as in the old app, never sent: cust_enq takes the bare number) + number + search → `mobile_app_cust_enq {inst_id, mobile}` for THAT number →
// "Recipient <cust_name>" + the receiver's cards as a radio list grouped by BIN (GMoney / UnionPay / Bank /
// Gift / Loyalty / Other, in that order) → Continue (disabled until a card is picked) → Transfer Money.
// Validation words are the old ones: "Enter mobile number", "Please enter valid mobile number" (< 8 digits),
// "Please select card". The old "New Recipient" button only toasted "Coming Soon", so it is not drawn.
// Styled in the app's own tokens.

import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { shadow } from '../../components/ui';
import { showToast } from '../../components/AppModal';
import CountryPicker, { Flag } from '../../components/CountryPicker';
import { Country, countryByDial, DEFAULT_COUNTRY } from '../../data/countries';
import { colors, radii, spacing } from '../../theme';
import { brandLogos } from '../../assets/home';
import { useAppSelector } from '../../store';
import { lookupCustomer } from '../../services/cards';
import { cardGroup, cardGroupRank } from '../../services/superapp';
import type { AppStackParamList } from '../../navigation/types';
import type { CardSummary, CustomerProfile } from '../../api/types';

type Props = NativeStackScreenProps<AppStackParamList, 'SendMoney'>;

const NAVY = '#0A1E5A';

export default function SamilgoSendScreen({ navigation, route }: Props) {
  const profile = useAppSelector(s => s.auth.profile);
  // the receiver's country: starts on the sender's own, picked from the list like the old CCP (display only)
  const [country, setCountry] = useState<Country>(() => countryByDial(String(profile?.phn_no_cc || '').replace(/\D/g, '')) || DEFAULT_COUNTRY);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mobile, setMobile] = useState((route.params?.prefillMobile || '').replace(/\D/g, ''));
  const [busy, setBusy] = useState(false);
  const [receiver, setReceiver] = useState<CustomerProfile | null>(null);
  const [picked, setPicked] = useState<CardSummary | null>(null);

  const groups = useMemo(() => {
    const list = [...(receiver?.card_list ?? [])].sort(
      (a, b) => cardGroupRank(a.bin) - cardGroupRank(b.bin) || String(a.mask_card_num).localeCompare(String(b.mask_card_num)),
    );
    const out: { title: string; cards: CardSummary[] }[] = [];
    list.forEach(c => {
      const title = cardGroup(c.bin);
      const g = out.find(x => x.title === title);
      if (g) g.cards.push(c);
      else out.push({ title, cards: [c] });
    });
    return out;
  }, [receiver]);

  const search = async () => {
    let digits = mobile.replace(/\D/g, '');
    // a number typed with its dial code ("507 6351…") goes to the switch bare, like the old app
    if (digits.startsWith(country.dial) && digits.length - country.dial.length >= 7) digits = digits.slice(country.dial.length);
    if (!digits) return showToast('Enter mobile number');
    if (digits.length < 8) return showToast('Please enter valid mobile number');
    setBusy(true);
    setReceiver(null);
    setPicked(null);
    try {
      setReceiver(await lookupCustomer(digits));
    } catch (e: any) {
      showToast(e?.message || 'Transaction failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const next = () => {
    if (!receiver || !picked) return showToast('Please select card');
    navigation.navigate('TransferAmount', {
      receiverName: String(receiver.cust_name || '').replace(/\s+/g, ' ').trim(),
      receiverMobile: `+${country.dial} ${mobile}`,
      receiverCardRef: picked.card_ref_num,
      receiverMask: picked.mask_card_num,
      receiverDetail: cardGroup(picked.bin),
      receiverCustId: String(receiver.cust_id || ''),
      receiverBin: picked.bin,
      verified: true,
    });
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>Send Money</Text>
        <View style={styles.back} />
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Text style={styles.label}>Receiver Mobile Number</Text>
        <View style={styles.inputRow}>
          <TouchableOpacity style={styles.cc} onPress={() => setPickerOpen(true)} accessibilityRole="button" accessibilityLabel={`Country ${country.name}`}>
            <Flag country={country} size={22} />
            <Text style={styles.ccText}>+{country.dial}</Text>
            <Icon name="chevron" size={12} color={colors.textSecondary} strokeWidth={2.2} />
          </TouchableOpacity>
          <TextInput
            style={styles.input}
            value={mobile}
            onChangeText={t => setMobile(t.replace(/\D/g, ''))}
            placeholder="Receiver mobile number"
            placeholderTextColor={colors.textHint}
            keyboardType="phone-pad"
            returnKeyType="search"
            onSubmitEditing={search}
            maxLength={15}
          />
          <TouchableOpacity style={styles.searchBtn} onPress={search} disabled={busy} accessibilityRole="button" accessibilityLabel="Search">
            {busy ? <ActivityIndicator color="#fff" /> : <Icon name="search" size={20} color="#fff" strokeWidth={2.2} />}
          </TouchableOpacity>
        </View>

        {receiver ? (
          <View style={[styles.card, shadow.card]}>
            <Text style={styles.small}>Recipient</Text>
            <Text style={styles.name}>{String(receiver.cust_name || '').replace(/\s+/g, ' ').trim() || '—'}</Text>

            {groups.length === 0 ? (
              <Text style={styles.empty}>This customer has no card to receive money on yet.</Text>
            ) : (
              groups.map(g => (
                <View key={g.title}>
                  <Text style={styles.group}>{g.title}</Text>
                  {g.cards.map(c => {
                    const sel = picked?.card_ref_num === c.card_ref_num;
                    const union = String(c.bin || '').startsWith('622964');
                    return (
                      <TouchableOpacity
                        key={c.card_ref_num || c.mask_card_num}
                        style={[styles.row, sel && styles.rowOn]}
                        onPress={() => setPicked(c)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: sel }}>
                        <View style={[styles.radio, sel && styles.radioOn]}>{sel ? <View style={styles.radioDot} /> : null}</View>
                        {union ? (
                          <Image source={brandLogos.unionClean} style={styles.logo} resizeMode="contain" />
                        ) : (
                          <View style={styles.logoBox}>
                            <Icon name="card" size={18} color={colors.primary} />
                          </View>
                        )}
                        <Text style={styles.mask} numberOfLines={1}>{c.mask_card_num}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))
            )}
          </View>
        ) : null}

        <PrimaryButton title="Continue" variant="signup" disabled={!picked} onPress={next} style={{ marginTop: spacing.xl }} />
      </ScrollView>

      <CountryPicker
        visible={pickerOpen}
        selected={country.code}
        onSelect={c => {
          setCountry(c);
          setPickerOpen(false);
        }}
        onClose={() => setPickerOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '800', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  label: { fontSize: 13, fontWeight: '700', color: colors.textSecondary, marginTop: spacing.s, marginBottom: spacing.s },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  cc: { height: 52, paddingHorizontal: spacing.m, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderSubtle, flexDirection: 'row', alignItems: 'center', gap: 6 },
  ccText: { fontSize: 15, fontWeight: '700', color: NAVY },
  input: { flex: 1, height: 52, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderSubtle, paddingHorizontal: spacing.m, fontSize: 15, color: colors.textPrimary },
  searchBtn: { width: 52, height: 52, borderRadius: radii.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.base, marginTop: spacing.base },
  small: { fontSize: 12, color: colors.textSecondary, fontWeight: '600' },
  name: { fontSize: 17, fontWeight: '800', color: NAVY, marginTop: 2 },
  empty: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.m, lineHeight: 18 },
  group: { fontSize: 12.5, fontWeight: '700', color: colors.textSecondary, marginTop: spacing.base, marginBottom: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m, paddingHorizontal: spacing.s, borderRadius: radii.lg },
  rowOn: { backgroundColor: colors.surfaceSelected },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.borderSubtle, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: colors.primary },
  logo: { width: 36, height: 24 },
  logoBox: { width: 36, height: 24, borderRadius: 6, backgroundColor: '#E3EEFF', alignItems: 'center', justifyContent: 'center' },
  mask: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.textPrimary, letterSpacing: 1 },
});
