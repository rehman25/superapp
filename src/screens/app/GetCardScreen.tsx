// screens/app/GetCardScreen.tsx — portal "Get a UnionPay Card" (/cards/create-unionpay:
// Virtual / Physical with the /cards/pricing fees → POST /cards/request) and "Get a Visa Card"
// (/visa-card/create: cardholder name → POST /visa-issuing/cards/create).

import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import BankCard from '../../components/BankCard';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { cardHolderName, loadSession, money, num } from '../../store/sessionSlice';
import { portal } from '../../services/portalApi';
import type { AppStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';

type Props = NativeStackScreenProps<AppStackParamList, 'GetCard'>;
/** `appo` is the AppO card: issued on the UnionPay rails (same request-card call), shown with the AppO Pay
 *  emblem instead of the UnionPay logo — the Home strip's robot lands here (user 2026-10-05: "jaisy Visa per
 *  click → Get a Card per Visa ka card, waisy AppoPay aur UnionPay"). */
type Network = 'appo' | 'unionpay' | 'visa';
const NETWORK_LABEL: Record<Network, string> = { appo: 'AppO Pay', unionpay: 'UnionPay', visa: 'Visa' };
type Kind = 'virtual' | 'physical';

/** Visa_Card_Issuing_Designer_Instructions — the three programs and their BINs. */
const VISA_PROGRAMS: { id: string; title: string; bin: string; desc: string; recommended?: boolean }[] = [
  { id: 'virtual_prepaid', title: 'Visa Gold Prepaid', bin: '43938500', desc: 'Higher limits and richer benefits.', recommended: true },
  { id: 'visa_standard_prepaid', title: 'Visa Standard Prepaid', bin: '43938584', desc: 'Everyday prepaid card for online payments.' },
  { id: 'visa_debit', title: 'Visa Debit', bin: '49140302', desc: 'Spends straight from your AppO wallet balance.' },
];

/** the Visa programs' own issuing currencies (same doc) — a card-product list, not the marketplace
 *  currency table, so it deliberately stays bundled while Invoices / B2B read the live one. */
const VISA_CURRENCIES = ['USD', 'PEN', 'BRL'] as const;

export default function GetCardScreen({ navigation, route }: Props) {
  const dispatch = useAppDispatch();
  const { user, pricing } = useAppSelector(s => s.session);
  const [network, setNetwork] = useState<Network>(route.params?.network ?? 'unionpay');
  const [kind, setKind] = useState<Kind>('virtual');
  const [name, setName] = useState(user?.full_name || '');
  const [program, setProgram] = useState<string>(VISA_PROGRAMS[0].id);
  const [currency, setCurrency] = useState<string>('USD');
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);

  const price = (label: string) => pricing.find(p => new RegExp(label, 'i').test(p.card_type));
  const virtual = price('virtual');
  const physical = price('physical');
  const virtualFee = num(virtual?.actual_fee ?? virtual?.issuance_fee ?? 0);
  const physicalFee = num(physical?.actual_fee ?? physical?.issuance_fee ?? 0);
  const fee = kind === 'virtual' ? virtualFee : physicalFee;

  async function create() {
    setBusy(true);
    try {
      if (network !== 'visa') {
        // the AppO card and the UnionPay card are the same request on the UnionPay rails
        const r: any = await portal.requestCard(kind, 'unionpay');
        if (!(r?.card_number || r?.id || r?.card?.id)) throw new Error(r?.error || 'Could not create the card');
      } else {
        const r: any = await portal.visa.create(user?.id || '', name.trim().toUpperCase(), program, currency);
        if (!(r?.success || r?.card?.id || r?.id)) throw new Error(r?.error || 'Could not create the card');
      }
      await dispatch(loadSession());
      showAlert('My Cards', `${kind === 'virtual' ? 'Virtual' : 'Physical'} ${NETWORK_LABEL[network]} card issued.`, [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (e: any) {
      showAlert('Get a Card', e?.message || 'Card application failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>Get a Card</Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* network */}
        <View style={styles.segment}>
          {(['appo', 'unionpay', 'visa'] as Network[]).map(n => (
            <TouchableOpacity key={n} style={[styles.segItem, network === n && styles.segItemOn]} onPress={() => setNetwork(n)}>
              <Text style={[styles.segText, network === n && styles.segTextOn]}>{NETWORK_LABEL[n]}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <BankCard
          network={network}
          holder={network === 'visa' ? name || cardHolderName(user) : cardHolderName(user)}
          last4="0000"
          expiry="12/30"
          cardType={network === 'visa' ? 'virtual' : kind}
          style={{ marginTop: spacing.base }}
        />

        {network !== 'visa' ? (
          <>
            <Text style={styles.title}>{network === 'appo' ? 'Get an AppO Card' : 'Get a UnionPay Card'}</Text>
            <Text style={styles.sub}>Choose a card type. The fee below is charged on creation.</Text>
            {(
              [
                { k: 'virtual' as Kind, t: 'Virtual Card', d: 'Instant issue for online purchases and subscriptions.', f: virtualFee },
                { k: 'physical' as Kind, t: 'Physical Card', d: 'Delivered to your address for in-store payments and ATM withdrawals.', f: physicalFee },
              ] as const
            ).map(o => (
              <TouchableOpacity key={o.k} style={[styles.option, kind === o.k && styles.optionOn]} onPress={() => setKind(o.k)}>
                <View style={styles.optionIcon}>
                  <Icon name={o.k === 'virtual' ? 'device' : 'card'} size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>{o.t}</Text>
                  <Text style={styles.optionDesc}>{o.d}</Text>
                </View>
                <Text style={[styles.price, o.f === 0 && { color: colors.success }]}>{o.f === 0 ? 'Free' : money(o.f, 'USD')}</Text>
              </TouchableOpacity>
            ))}
            {physical?.monthly_fee && num(physical.monthly_fee) > 0 && kind === 'physical' ? (
              <Text style={styles.note}>Monthly fee {money(physical.monthly_fee, 'USD')}</Text>
            ) : null}
            <PrimaryButton
              title={`Create ${kind === 'virtual' ? 'Virtual' : 'Physical'} Card${fee === 0 ? ' — Free' : ` — ${money(fee, 'USD')}`}`}
              variant="signup"
              loading={busy}
              onPress={create}
              style={{ marginTop: spacing.xl }}
            />
          </>
        ) : (
          <>
            <Text style={styles.title}>Get a Visa Card</Text>
            <Text style={styles.sub}>Create a virtual Visa prepaid card instantly.</Text>

            <Text style={styles.groupLabel}>Card Program</Text>
            {VISA_PROGRAMS.map(p => (
              <TouchableOpacity key={p.id} style={[styles.option, program === p.id && styles.optionOn]} onPress={() => setProgram(p.id)}>
                <View style={[styles.radio, program === p.id && styles.radioOn]}>{program === p.id ? <View style={styles.radioDot} /> : null}</View>
                <View style={{ flex: 1 }}>
                  <View style={styles.titleRow}>
                    <Text style={styles.optionTitle}>{p.title}</Text>
                    {p.recommended ? <Text style={styles.badge}>Recommended</Text> : null}
                  </View>
                  <Text style={styles.optionDesc}>{p.desc}</Text>
                  <Text style={styles.bin}>BIN {p.bin}</Text>
                </View>
              </TouchableOpacity>
            ))}

            <Text style={styles.label}>Cardholder Name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              autoCapitalize="characters"
              placeholder="Name as it should appear on the card"
              placeholderTextColor={colors.textHint}
              style={styles.input}
            />

            <Text style={styles.label}>Currency</Text>
            <View style={styles.currencyRow}>
              {VISA_CURRENCIES.map(c => (
                <TouchableOpacity key={c} style={[styles.currency, currency === c && styles.currencyOn]} onPress={() => setCurrency(c)}>
                  <Text style={[styles.currencyText, currency === c && styles.currencyTextOn]}>{c}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity style={styles.termsRow} onPress={() => setTerms(t => !t)} activeOpacity={0.7}>
              <View style={[styles.check, terms && styles.checkOn]}>{terms ? <Icon name="check" size={13} color={colors.onPrimary} strokeWidth={3} /> : null}</View>
              <Text style={styles.termsText}>
                I agree to the{' '}
                <Text style={styles.termsLink} onPress={() => navigation.navigate('Terms')}>
                  Visa card terms and conditions
                </Text>
              </Text>
            </TouchableOpacity>

            <PrimaryButton
              title="Create My Visa Card"
              variant="signup"
              loading={busy}
              disabled={name.trim().length < 3 || !terms}
              onPress={create}
              style={{ marginTop: spacing.xl }}
            />
          </>
        )}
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
  title: { fontSize: 20, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.xxl },
  sub: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.xs, marginBottom: spacing.base },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, borderWidth: 1.5, borderColor: colors.surface, marginBottom: spacing.m },
  optionOn: { borderColor: colors.primary },
  optionIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  optionTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  optionDesc: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  price: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  note: { fontSize: 12, color: colors.textSecondary },
  label: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.base, marginBottom: spacing.sm },
  groupLabel: { fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.s, marginBottom: spacing.m },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, flexWrap: 'wrap' },
  badge: { fontSize: 10, fontWeight: '700', color: colors.primary, backgroundColor: colors.surfaceSelected, borderRadius: radii.chip, paddingHorizontal: 7, paddingVertical: 2, overflow: 'hidden' },
  bin: { fontSize: 11, color: colors.textHint, marginTop: 3, letterSpacing: 0.4 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.borderAlt, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary },
  currencyRow: { flexDirection: 'row', gap: spacing.m },
  currency: { flex: 1, height: 46, borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.borderAlt, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  currencyOn: { borderColor: colors.primary, backgroundColor: colors.surfaceSelected },
  currencyText: { fontSize: 14, fontWeight: '700', color: colors.textSecondary },
  currencyTextOn: { color: colors.primary },
  termsRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, marginTop: spacing.xl },
  check: { width: 22, height: 22, borderRadius: radii.xs, borderWidth: 1.5, borderColor: colors.borderAlt, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  termsText: { flex: 1, fontSize: 13, color: colors.textPrimary, lineHeight: 18 },
  termsLink: { color: colors.primary, fontWeight: '700' },
  input: { height: 50, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m, backgroundColor: colors.surface, fontSize: 15, color: colors.textInput },
});
