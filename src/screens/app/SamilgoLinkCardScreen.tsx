// screens/app/SamilgoLinkCardScreen.tsx — the live old app's "Add Card" (Home → linearAddCard → LinkCardActivity),
// for a Samilgo (Mobile PIN) session, on production Samilgo. User 2026-10-07: *"baas ko choro live semalgo waly
// endpoint use karo Add card / link card"*.
//
// Old screens, kept as-is in structure (one screen, four steps, like the old fragment back stack):
//   1. "Add Cards" (AddCardsFragment): Bank cards · Gift cards · Discounts · Loyalty · Coupons, each "Added(n)"
//      (n = the customer's cards whose BIN starts 626309 / 623305 / – / 636782 / –).
//   2. the kind's page (AddBankCardsFragment / GiftCardFragment / …): "Added(n)", the cards themselves (old
//      BankListFragment / GiftListFragment: tap = View Card Details, Inactive → Activate), and "+".
//   3. the card form (AddBankCardInfoFragment / Add*CardsFragment): card number (16, in groups of 4) → CONFIRM →
//      expiry (month / year, MMYY) + CVV (3) → SUBMIT.
//        Bank:  mobile_app_addon_card_validation → toast resp_data.message → step 4.
//        Other: mobile_app_exist_cust_instcard_register → "Card Saved" → back to step 2, enquiry refreshed.
//   4. Bank OTP (VerifyCardFragment): "…sent to ****1234", 6 digits, 116 s countdown → NEXT →
//      mobile_app_exist_cust_instcard_register with the otp → "Success" → back to step 2, enquiry refreshed.
// Styled in the app's own tokens.

import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import Icon, { IconName } from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import OtpBoxes from '../../components/OtpBoxes';
import WalletCard from '../../components/WalletCard';
import CardUnmaskSheet from '../../components/CardUnmaskSheet';
import TransactionPinSheet from '../../components/TransactionPinSheet';
import { shadow } from '../../components/ui';
import { showAlert, showToast } from '../../components/AppModal';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { loadSemProfile } from '../../store/authSlice';
import { cardsOfKind, CardInput, LINK_KINDS, linkKind, LinkKind, registerCard, validateBankCard } from '../../services/linkCard';
import { isDefaultCard, isInactive } from '../../services/superapp';
import type { CardSummary } from '../../api/types';
import type { AppStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AppStackParamList, 'AddCard'>;
type Step = 'menu' | 'list' | 'form' | 'otp';

const NAVY = '#0A1E5A';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ICONS: Record<LinkKind, IconName> = { BANK: 'bankFill', GIFT: 'gift', DISCOUNT: 'tag', LOYALTY: 'starFill', COUPON: 'ticket' };

export default function SamilgoLinkCardScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const profile = useAppSelector(s => s.auth.profile);
  const [step, setStep] = useState<Step>('menu');
  const [kind, setKind] = useState<LinkKind>('BANK');
  const [busy, setBusy] = useState<string | null>(null);

  // form
  const [num, setNum] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [expiry, setExpiry] = useState(''); // MMYY
  const [cvv, setCvv] = useState('');
  const [pickOpen, setPickOpen] = useState(false);
  // otp
  const [otp, setOtp] = useState('');
  const [left, setLeft] = useState(116);
  // list sheets
  const [viewCard, setViewCard] = useState<CardSummary | null>(null);
  const [pinCard, setPinCard] = useState<CardSummary | null>(null);

  const input: CardInput = { cardNum: num, expiry, cvv };
  const mobile = String(profile?.primary_mobile_num || '').replace(/\D/g, '');

  // hardware / header back walks the old fragment back stack before leaving
  const back = () => {
    if (step === 'otp') setStep('form');
    else if (step === 'form') setStep('list');
    else if (step === 'list') setStep('menu');
    else navigation.goBack();
  };
  useEffect(() => {
    const sub = navigation.addListener('beforeRemove', e => {
      if (step === 'menu') return;
      e.preventDefault();
      back();
    });
    return sub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, step]);

  useEffect(() => {
    if (step !== 'otp') return;
    setLeft(116);
    const t = setInterval(() => setLeft(s => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [step]);

  const openForm = () => {
    setNum('');
    setConfirmed(false);
    setExpiry('');
    setCvv('');
    setOtp('');
    setStep('form');
  };

  const done = (msg: string) => {
    showToast(msg);
    dispatch(loadSemProfile());
    setStep('list');
  };

  const submit = async () => {
    if (!profile) return;
    if (kind === 'BANK') {
      setBusy('Validating your card');
      try {
        const msg = await validateBankCard(profile, input);
        showToast(msg);
        setOtp('');
        setStep('otp');
      } catch (e: any) {
        showAlert('Card not validated', e?.message || 'The card could not be validated.');
      } finally {
        setBusy(null);
      }
      return;
    }
    setBusy('Validating your card info');
    try {
      await registerCard(profile, kind, input);
      done('Card Saved');
    } catch (e: any) {
      showAlert('Card not added', e?.message || 'The card could not be added.');
    } finally {
      setBusy(null);
    }
  };

  const verify = async () => {
    if (!profile) return;
    setBusy('Verifying otp');
    try {
      await registerCard(profile, 'BANK', input, otp);
      done('Success');
    } catch (e: any) {
      showAlert('Card not added', e?.message || 'The card could not be added.');
    } finally {
      setBusy(null);
    }
  };

  const k = linkKind(kind);
  const list = useMemo(() => cardsOfKind(profile, kind), [profile, kind]);
  const title = step === 'menu' ? 'Add Cards' : step === 'otp' ? 'Verify Card' : k.title;

  const expiryLabel = expiry.length === 4 ? `${expiry.slice(0, 2)}/${expiry.slice(2)}` : 'MM/YY';
  const formReady = num.length === 16 && expiry.length === 4 && cvv.length === 3;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton onPress={back} />
        <Text style={styles.barTitle}>{title}</Text>
        <View style={{ width: 42 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {step === 'menu' ? (
            LINK_KINDS.map(o => (
              <TouchableOpacity
                key={o.kind}
                style={[styles.option, shadow.card]}
                onPress={() => {
                  setKind(o.kind);
                  setStep('list');
                }}
                accessibilityRole="button">
                <View style={styles.optIcon}>
                  <Icon name={ICONS[o.kind]} size={22} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.optTitle}>{o.title}</Text>
                  <Text style={styles.optSub}>Added({cardsOfKind(profile, o.kind).length})</Text>
                </View>
                <Icon name="chevron" size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            ))
          ) : step === 'list' ? (
            <>
              <View style={[styles.option, shadow.card]}>
                <View style={styles.optIcon}>
                  <Icon name={ICONS[kind]} size={22} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.optTitle}>{k.title}</Text>
                  <Text style={styles.optSub}>Added({list.length})</Text>
                </View>
                <TouchableOpacity style={styles.add} onPress={openForm} accessibilityRole="button" accessibilityLabel={`Add ${k.title}`}>
                  <Icon name="plusBold" size={18} color="#fff" />
                </TouchableOpacity>
              </View>
              {list.length === 0 ? (
                <Text style={styles.empty}>No cards added yet. Tap + to add one.</Text>
              ) : (
                list.map(c => (
                  <View key={c.card_ref_num || c.mask_card_num}>
                    <WalletCard
                      card={c}
                      compact
                      isDefault={isDefaultCard(profile, c)}
                      dimmed={isInactive(c)}
                      onPress={() => (isInactive(c) ? setPinCard(c) : setViewCard(c))}
                    />
                    {isInactive(c) ? (
                      <TouchableOpacity style={styles.activate} onPress={() => setPinCard(c)} accessibilityRole="button">
                        <Text style={styles.activateText}>Activate</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ))
              )}
            </>
          ) : step === 'form' ? (
            <View style={[styles.card, shadow.card]}>
              <Text style={styles.label}>Card Number</Text>
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  value={num.replace(/(\d{4})(?=\d)/g, '$1 ')}
                  onChangeText={t => {
                    setNum(t.replace(/\D/g, '').slice(0, 16));
                    setConfirmed(false);
                  }}
                  placeholder="0000 0000 0000 0000"
                  placeholderTextColor={colors.textHint}
                  keyboardType="number-pad"
                  maxLength={19}
                  autoFocus
                />
                {num ? (
                  <TouchableOpacity onPress={() => setNum('')} hitSlop={8} accessibilityLabel="Clear">
                    <Icon name="close" size={16} color={colors.textSecondary} />
                  </TouchableOpacity>
                ) : null}
              </View>

              {!confirmed ? (
                <PrimaryButton title="CONFIRM" variant="signup" disabled={num.length !== 16} onPress={() => setConfirmed(true)} style={{ marginTop: spacing.xl }} />
              ) : (
                <>
                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.label}>Expiry</Text>
                      <TouchableOpacity style={styles.inputRow} onPress={() => setPickOpen(true)} accessibilityRole="button">
                        <Text style={[styles.inputText, !expiry && { color: colors.textHint }]}>{expiryLabel}</Text>
                        <Icon name="calendar" size={16} color={colors.textSecondary} />
                      </TouchableOpacity>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.label}>CVV</Text>
                      <View style={styles.inputRow}>
                        <TextInput
                          style={styles.input}
                          value={cvv}
                          onChangeText={t => setCvv(t.replace(/\D/g, '').slice(0, 3))}
                          placeholder="***"
                          placeholderTextColor={colors.textHint}
                          keyboardType="number-pad"
                          secureTextEntry
                          maxLength={3}
                        />
                      </View>
                    </View>
                  </View>
                  <PrimaryButton title="SUBMIT" variant="signup" disabled={!formReady || !!busy} onPress={submit} style={{ marginTop: spacing.xl }} />
                </>
              )}
            </View>
          ) : (
            <View style={[styles.card, shadow.card, { alignItems: 'center' }]}>
              <Text style={styles.otpTitle}>Enter verification code</Text>
              <Text style={styles.optSub}>We sent a code to your mobile number ending in {mobile.slice(-4)}</Text>
              <View style={{ marginTop: spacing.xl }}>
                <OtpBoxes value={otp} onChange={setOtp} length={6} autoFocus />
              </View>
              <Text style={styles.timer}>({left}s)</Text>
              <PrimaryButton title="NEXT" variant="signup" disabled={otp.length !== 6 || !!busy} onPress={verify} style={{ marginTop: spacing.xl, alignSelf: 'stretch' }} />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* old dialog_expiry_picker: month + year, no past month */}
      <ExpiryPicker
        visible={pickOpen}
        onClose={() => setPickOpen(false)}
        onPick={v => {
          setExpiry(v);
          setPickOpen(false);
        }}
      />

      <CardUnmaskSheet visible={!!viewCard} profile={profile} card={viewCard} onClose={() => setViewCard(null)} />
      <TransactionPinSheet
        visible={!!pinCard}
        profile={profile}
        card={pinCard}
        onClose={() => setPinCard(null)}
        onDone={() => {
          setPinCard(null);
          dispatch(loadSemProfile());
        }}
      />

      <Modal visible={!!busy} transparent animationType="fade">
        <View style={styles.dim}>
          <View style={styles.dialog}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.busyText}>{busy}</Text>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function ExpiryPicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (mmyy: string) => void }) {
  const now = new Date();
  const thisYear = now.getFullYear();
  const [year, setYear] = useState(thisYear);
  const [month, setMonth] = useState(now.getMonth());
  const years = Array.from({ length: 16 }, (_, i) => thisYear + i);
  const minMonth = year === thisYear ? now.getMonth() : 0;
  useEffect(() => {
    if (month < minMonth) setMonth(minMonth);
  }, [minMonth, month]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.sheetDim} onPress={onClose} />
      <View style={styles.sheet}>
        <Text style={styles.sheetTitle}>
          {MONTHS[month]} {year}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {years.map(y => (
            <TouchableOpacity key={y} style={[styles.chip, y === year && styles.chipOn]} onPress={() => setYear(y)}>
              <Text style={[styles.chipText, y === year && { color: '#fff' }]}>{y}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        <View style={styles.monthGrid}>
          {MONTHS.map((m, i) => {
            const off = i < minMonth;
            return (
              <TouchableOpacity key={m} disabled={off} style={[styles.month, i === month && styles.chipOn, off && { opacity: 0.3 }]} onPress={() => setMonth(i)}>
                <Text style={[styles.chipText, i === month && { color: '#fff' }]}>{m}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={styles.row}>
          <TouchableOpacity style={[styles.btn, styles.ghost]} onPress={onClose}>
            <Text style={[styles.btnText, { color: NAVY }]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btn, styles.solid]}
            onPress={() => onPick(`${String(month + 1).padStart(2, '0')}${String(year % 100).padStart(2, '0')}`)}>
            <Text style={[styles.btnText, { color: '#fff' }]}>Confirm</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, paddingHorizontal: spacing.base },
  barTitle: { fontSize: 16, fontWeight: '800', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2, gap: spacing.m },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base },
  optIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#E3EEFF', alignItems: 'center', justifyContent: 'center' },
  optTitle: { fontSize: 15, fontWeight: '800', color: NAVY },
  optSub: { fontSize: 12.5, color: colors.textSecondary, marginTop: 2, textAlign: 'center' },
  add: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  empty: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xl },
  activate: { alignSelf: 'center', marginTop: -spacing.xl, paddingHorizontal: 22, height: 32, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  activateText: { color: '#fff', fontSize: 12.5, fontWeight: '800' },
  card: { backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl },
  label: { fontSize: 12.5, fontWeight: '700', color: colors.textSecondary, marginBottom: spacing.s, marginTop: spacing.base },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, height: 52, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderSubtle, paddingHorizontal: spacing.m, backgroundColor: colors.surface },
  input: { flex: 1, fontSize: 16, color: colors.textPrimary, letterSpacing: 1 },
  inputText: { flex: 1, fontSize: 16, color: colors.textPrimary },
  twoCol: { flexDirection: 'row', gap: spacing.m },
  otpTitle: { fontSize: 17, fontWeight: '800', color: NAVY, marginBottom: spacing.xs },
  timer: { fontSize: 13, fontWeight: '700', color: colors.primary, marginTop: spacing.m },
  dim: { flex: 1, backgroundColor: 'rgba(10,30,90,0.45)', alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  dialog: { width: '100%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl, alignItems: 'center' },
  busyText: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.m },
  sheetDim: { flex: 1, backgroundColor: 'rgba(10,30,90,0.45)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, padding: spacing.xl, paddingBottom: spacing.xxl },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: NAVY, textAlign: 'center' },
  chips: { gap: spacing.s, paddingVertical: spacing.base },
  chip: { paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.borderSubtle, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13.5, fontWeight: '700', color: NAVY },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  month: { width: '22%', height: 40, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderSubtle, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', gap: spacing.m, marginTop: spacing.xl },
  btn: { flex: 1, height: 48, borderRadius: radii.cta, alignItems: 'center', justifyContent: 'center' },
  ghost: { backgroundColor: colors.surfaceSelected },
  solid: { backgroundColor: colors.primary },
  btnText: { fontSize: 15, fontWeight: '700' },
});
