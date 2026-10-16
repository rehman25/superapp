// screens/app/CardDetailScreen.tsx — one card, like the portal's card pages:
//   UnionPay (/cards/:id/settings): freeze / unfreeze (PATCH /cards/{id} {status}), Card Settings
//   (monthly spending limit + contactless / online / international / notifications — the portal
//   keeps these on the device), card facts.
//   AppO card (kind "appo"): the same UnionPay card and actions, titled "AppO Card", with the AppO
//   Pay robot on the card art instead of the UnionPay mark.
//   Visa (/visa-card/:id + /activate /fund /manage): reveal number + CVV (auto-hides), Activate,
//   Fund, Set / Change PIN, Block / Unblock via /visa-issuing/cards/{id}/*.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import Icon, { IconName } from '../../components/Icon';
import BankCard from '../../components/BankCard';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { cardHolderName, humanize, loadSession, money } from '../../store/sessionSlice';
import { cardExpiry, cardLast4, portal, VisaCard } from '../../services/portalApi';
import type { AppStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';

type Props = NativeStackScreenProps<AppStackParamList, 'CardDetail'>;

interface LocalSettings {
  limit: string;
  contactless: boolean;
  online: boolean;
  international: boolean;
  notifications: boolean;
}
const DEFAULT_SETTINGS: LocalSettings = { limit: '', contactless: true, online: true, international: false, notifications: true };
const SWITCHES: { key: keyof LocalSettings; t: string; d: string }[] = [
  { key: 'contactless', t: 'Contactless Payments', d: 'Tap-to-pay in stores' },
  { key: 'online', t: 'Online Payments', d: 'E-commerce and subscriptions' },
  { key: 'international', t: 'International Transactions', d: 'Payments outside your country' },
  { key: 'notifications', t: 'Transaction Notifications', d: 'Get notified on every transaction' },
];
const settingsKey = (id: string) => `@appo/card_settings:${id}`;

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value || '—'}</Text>
    </View>
  );
}

const OTHER_REASON = 'Something else';
const BLOCK_REASONS = ['Card lost', 'Card stolen', 'I see a payment I did not make', 'Just pausing it for now', OTHER_REASON];

function Action({ icon, label, tone, busy, onPress }: { icon: IconName; label: string; tone?: 'danger' | 'success'; busy?: boolean; onPress: () => void }) {
  const color = tone === 'danger' ? colors.error : tone === 'success' ? colors.success : colors.primary;
  return (
    <TouchableOpacity style={styles.action} onPress={onPress} disabled={busy}>
      <View style={[styles.actionIcon, tone === 'danger' && { backgroundColor: '#FDECEC' }]}>
        {busy ? <ActivityIndicator size="small" color={color} /> : <Icon name={icon} size={20} color={color} />}
      </View>
      <Text style={[styles.actionLabel, { color }]}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function CardDetailScreen({ navigation, route }: Props) {
  const { kind, id } = route.params;
  /** UnionPay data + actions (the AppO card is the UnionPay card under the AppO brand) */
  const isUp = kind === 'unionpay' || kind === 'appo';
  const dispatch = useAppDispatch();
  const { user, cards, visaCards } = useAppSelector(s => s.session);
  const holder = cardHolderName(user);
  const [busy, setBusy] = useState<string | null>(null);

  /* ---------------------------------------------------------- UnionPay */
  const card = useMemo(() => cards.find(c => c.id === id), [cards, id]);
  const [settings, setSettings] = useState<LocalSettings>(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);

  // Server values first (spending_limit / nfc_enabled / online_payments_enabled come from GET /cards);
  // the switches the API does not return yet are kept on the device.
  useEffect(() => {
    if (!isUp) return;
    const fromCard: Partial<LocalSettings> = card
      ? {
          limit: card.spending_limit != null && Number(card.spending_limit) > 0 ? String(card.spending_limit) : '',
          contactless: card.nfc_enabled ?? DEFAULT_SETTINGS.contactless,
          online: card.online_payments_enabled ?? DEFAULT_SETTINGS.online,
        }
      : {};
    AsyncStorage.getItem(settingsKey(id))
      .then(v => setSettings({ ...DEFAULT_SETTINGS, ...(v ? JSON.parse(v) : {}), ...fromCard }))
      .catch(() => setSettings({ ...DEFAULT_SETTINGS, ...fromCard }));
  }, [id, isUp, card]);

  async function saveSettings() {
    setBusy('settings');
    try {
      const limit = settings.limit ? Number(settings.limit) : null;
      const r: any = await portal.updateCard(id, {
        spending_limit: limit != null && Number.isFinite(limit) ? limit : null,
        nfc_enabled: settings.contactless,
        online_payments_enabled: settings.online,
        international_enabled: settings.international,
        notifications_enabled: settings.notifications,
      });
      if (r?.error) throw new Error(r.error);
      await AsyncStorage.setItem(settingsKey(id), JSON.stringify(settings)).catch(() => {});
      setSaved(true);
      dispatch(loadSession());
    } catch (e: any) {
      showAlert('Card settings', e?.message || 'Could not save the settings');
    } finally {
      setBusy(null);
    }
  }

  async function toggleFreeze() {
    if (!card) return;
    const next = card.status === 'frozen' ? 'active' : 'frozen';
    setBusy('freeze');
    try {
      const r: any = await portal.setCardStatus(card.id, next);
      if (r?.error) throw new Error(r.error);
      await dispatch(loadSession());
    } catch (e: any) {
      showAlert('Card', e?.message || 'Could not update card');
    } finally {
      setBusy(null);
    }
  }

  /* -------------------------------------------------------------- Visa */
  const visaFromSession = useMemo(() => visaCards.find(c => c.id === id), [visaCards, id]);
  const [visa, setVisa] = useState<VisaCard | undefined>(visaFromSession);
  const [reveal, setReveal] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [fundSheet, setFundSheet] = useState(false);
  const [pinSheet, setPinSheet] = useState(false);
  const [blockSheet, setBlockSheet] = useState(false);
  const [amount, setAmount] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [reason, setReason] = useState('');
  const [reasonNote, setReasonNote] = useState('');

  const loadVisa = useCallback(async () => {
    if (kind !== 'visa') return;
    try {
      const fresh = await portal.visa.card(id);
      if (fresh) setVisa(v => ({ ...v, ...fresh }));
    } catch {
      /* keep the session copy */
    }
  }, [id, kind]);

  useEffect(() => {
    loadVisa();
  }, [loadVisa]);

  useEffect(() => {
    if (!reveal) return;
    setCountdown(30);
    const t = setInterval(() => {
      setCountdown(c => {
        if (c <= 1) {
          clearInterval(t);
          setReveal(false);
          return 0;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [reveal]);

  async function visaAction(key: string, run: () => Promise<any>, done: string) {
    setBusy(key);
    try {
      const r = await run();
      if (r?.error) throw new Error(r.error);
      await Promise.all([loadVisa(), dispatch(loadSession())]);
      showAlert('Visa Card', done);
    } catch (e: any) {
      showAlert('Visa Card', e?.message || 'Request failed');
    } finally {
      setBusy(null);
    }
  }

  const title = kind === 'visa' ? 'Visa Card' : kind === 'appo' ? 'AppO Card' : 'UnionPay Card';
  const missing = kind === 'visa' ? !visa : !card;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>{title}</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {missing ? (
          <Text style={styles.empty}>This card is no longer available.</Text>
        ) : isUp && card ? (
          <>
            <BankCard
              network={kind === 'appo' ? 'appo' : card.network}
              holder={card.card_holder || holder}
              last4={cardLast4(card)}
              expiry={cardExpiry(card)}
              cardType={card.card_type}
              status={card.status}
            />

            <View style={styles.actions}>
              <Action
                icon="lock"
                label={card.status === 'frozen' ? 'Unfreeze' : 'Freeze'}
                tone={card.status === 'frozen' ? 'success' : 'danger'}
                busy={busy === 'freeze'}
                onPress={toggleFreeze}
              />
              <Action icon="sliders" label="Settings" onPress={() => {}} />
              <Action icon="history" label="Transactions" onPress={() => navigation.navigate('Transactions')} />
            </View>

            <Text style={styles.sectionTitle}>Card Details</Text>
            <View style={styles.card}>
              <Row label="Card Holder" value={card.card_holder || holder} />
              <Row label="Card Number" value={`•••• •••• •••• ${cardLast4(card)}`} />
              <Row label="Expiry" value={cardExpiry(card)} />
              <Row label="Type" value={humanize(card.card_type)} />
              <Row label="Network" value={kind === 'appo' ? 'AppO Pay' : 'UnionPay'} />
              <Row label="Status" value={humanize(card.status)} />
              <Row label="Spending Limit" value={card.spending_limit != null ? money(card.spending_limit, 'USD') : 'No limit'} />
              <Row label="NFC" value={card.nfc_enabled ? 'Enabled' : 'Disabled'} />
              <Row label="Online Payments" value={card.online_payments_enabled ? 'Enabled' : 'Disabled'} />
            </View>

            <Text style={styles.sectionTitle}>Card Settings</Text>
            <Text style={styles.sub}>Spending limit and card controls.</Text>
            <View style={styles.card}>
              <Text style={styles.label}>Monthly Spending Limit</Text>
              <View style={styles.inputRow}>
                <Text style={styles.addon}>$</Text>
                <TextInput
                  value={settings.limit}
                  onChangeText={t => {
                    setSettings(s => ({ ...s, limit: t.replace(/[^\d.]/g, '') }));
                    setSaved(false);
                  }}
                  keyboardType="decimal-pad"
                  placeholder="No limit"
                  placeholderTextColor={colors.textHint}
                  style={styles.input}
                />
              </View>
              {SWITCHES.map(sw => (
                <View key={sw.key} style={styles.switchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.swTitle}>{sw.t}</Text>
                    <Text style={styles.swDesc}>{sw.d}</Text>
                  </View>
                  <Switch
                    value={!!settings[sw.key]}
                    onValueChange={v => {
                      setSettings(s => ({ ...s, [sw.key]: v }));
                      setSaved(false);
                    }}
                    trackColor={{ true: colors.primary, false: colors.borderAlt }}
                    thumbColor={colors.surface}
                  />
                </View>
              ))}
              <PrimaryButton title={busy === 'settings' ? 'Saving…' : saved ? 'Settings saved.' : 'Save Settings'} variant="signup" disabled={saved || busy === 'settings'} onPress={saveSettings} style={{ marginTop: spacing.base }} />
            </View>
          </>
        ) : kind === 'visa' && visa ? (
          <>
            <BankCard
              network="visa"
              holder={visa.cardholder_name || holder}
              number={reveal && visa.card_number ? visa.card_number.replace(/(\d{4})(?=\d)/g, '$1  ') : visa.masked_number}
              last4={visa.last4}
              expiry={visa.expiry}
              cardType="virtual"
              status={visa.status}
              balance={visa.balance != null ? money(visa.balance, visa.currency || 'USD') : undefined}
            />
            <TouchableOpacity style={styles.reveal} onPress={() => setReveal(r => !r)}>
              <Icon name={reveal ? 'eyeOff' : 'eye'} size={16} color={colors.primary} />
              <Text style={styles.revealText}>
                {reveal ? `CVV ${visa.cvv || '•••'} · auto-hides in ${countdown}s` : 'Reveal card number & CVV'}
              </Text>
            </TouchableOpacity>

            <View style={styles.actions}>
              {!/active/i.test(visa.status || '') ? (
                <Action
                  icon="check"
                  label="Activate"
                  tone="success"
                  busy={busy === 'activate'}
                  onPress={() => visaAction('activate', () => portal.visa.activate(id), 'Your Visa card is now active.')}
                />
              ) : null}
              <Action icon="topup" label="Fund" onPress={() => setFundSheet(true)} />
              <Action icon="pin" label="Set / Change PIN" onPress={() => setPinSheet(true)} />
              <Action
                icon="lock"
                label={/block|frozen/i.test(visa.status || '') ? 'Unblock' : 'Block'}
                tone={/block|frozen/i.test(visa.status || '') ? 'success' : 'danger'}
                busy={busy === 'block'}
                onPress={() =>
                  /block|frozen/i.test(visa.status || '')
                    ? visaAction('block', () => portal.visa.unblock(id), 'Your Visa card is unblocked.')
                    : setBlockSheet(true)
                }
              />
            </View>

            <Text style={styles.sectionTitle}>Card Details</Text>
            <View style={styles.card}>
              <Row label="Card Holder" value={visa.cardholder_name || holder} />
              <Row label="Card Number" value={visa.masked_number || `**** **** **** ${visa.last4 || '****'}`} />
              <Row label="Expiry" value={visa.expiry} />
              <Row label="Balance" value={visa.balance != null ? money(visa.balance, visa.currency || 'USD') : undefined} />
              <Row label="Status" value={humanize(visa.status || 'active')} />
              <Row label="Network" value="Visa" />
              <Row label="Type" value="Virtual" />
            </View>
          </>
        ) : null}
      </ScrollView>

      {/* Fund from wallet (portal /visa-card/:id/fund) */}
      <Modal visible={fundSheet} transparent animationType="slide" onRequestClose={() => setFundSheet(false)}>
        <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={() => setFundSheet(false)} />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Fund Visa Card</Text>
          <Text style={styles.sub}>Move money from your AppO wallet to this card.</Text>
          <View style={styles.inputRow}>
            <Text style={styles.addon}>$</Text>
            <TextInput value={amount} onChangeText={t => setAmount(t.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="Amount" placeholderTextColor={colors.textHint} style={styles.input} autoFocus />
          </View>
          <PrimaryButton
            title="Fund Card"
            variant="signup"
            loading={busy === 'fund'}
            disabled={!(parseFloat(amount) > 0)}
            style={{ marginTop: spacing.base }}
            onPress={async () => {
              setFundSheet(false);
              await visaAction('fund', () => portal.visa.fund(id, { amount: parseFloat(amount), currency: visa?.currency || 'USD' }), `${money(amount, visa?.currency || 'USD')} added to your Visa card.`);
              setAmount('');
            }}
          />
        </View>
      </Modal>

      {/* Set / Change PIN (portal /visa-card/:id/manage) */}
      <Modal visible={pinSheet} transparent animationType="slide" onRequestClose={() => setPinSheet(false)}>
        <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={() => setPinSheet(false)} />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Set / Change PIN</Text>
          <Text style={styles.label}>New PIN</Text>
          <TextInput value={pin} onChangeText={t => setPin(t.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" secureTextEntry maxLength={4} style={[styles.inputRow, styles.input, styles.pinInput]} autoFocus />
          <Text style={styles.label}>Confirm PIN</Text>
          <TextInput value={pin2} onChangeText={t => setPin2(t.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" secureTextEntry maxLength={4} style={[styles.inputRow, styles.input, styles.pinInput]} />
          {pin.length === 4 && pin2.length === 4 && pin !== pin2 ? <Text style={styles.err}>PINs do not match.</Text> : null}
          <PrimaryButton
            title="Save PIN"
            variant="signup"
            loading={busy === 'pin'}
            disabled={!(pin.length === 4 && pin === pin2)}
            style={{ marginTop: spacing.base }}
            onPress={async () => {
              setPinSheet(false);
              await visaAction('pin', () => portal.visa.setPin(id, pin), 'Your card PIN has been updated.');
              setPin('');
              setPin2('');
            }}
          />
        </View>
      </Modal>

      {/* Block card — the issuing spec's "block card with reason input" */}
      <Modal visible={blockSheet} transparent animationType="slide" onRequestClose={() => setBlockSheet(false)}>
        <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={() => setBlockSheet(false)} />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Block card</Text>
          <Text style={styles.sheetSub}>Your card stops working straight away. You can unblock it later.</Text>
          {BLOCK_REASONS.map(r => (
            <TouchableOpacity key={r} style={styles.reasonRow} onPress={() => setReason(r)} activeOpacity={0.7}>
              <View style={[styles.reasonRadio, reason === r && styles.reasonRadioOn]}>{reason === r ? <View style={styles.reasonDot} /> : null}</View>
              <Text style={styles.reasonText}>{r}</Text>
            </TouchableOpacity>
          ))}
          {reason === OTHER_REASON ? (
            <TextInput
              value={reasonNote}
              onChangeText={setReasonNote}
              placeholder="Tell us what happened"
              placeholderTextColor={colors.textHint}
              style={[styles.inputRow, styles.input, { marginTop: spacing.s }]}
            />
          ) : null}
          <PrimaryButton
            title="Block card"
            variant="signup"
            loading={busy === 'block'}
            disabled={!reason || (reason === OTHER_REASON && reasonNote.trim().length < 3)}
            style={{ marginTop: spacing.base }}
            onPress={async () => {
              const text = reason === OTHER_REASON ? reasonNote.trim() : reason;
              setBlockSheet(false);
              await visaAction('block', () => portal.visa.block(id, text), 'Your Visa card is blocked.');
              setReason('');
              setReasonNote('');
            }}
          />
          <PrimaryButton title="Cancel" variant="ghost" onPress={() => setBlockSheet(false)} style={{ marginTop: spacing.s }} />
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
  empty: { color: colors.textSecondary, textAlign: 'center', paddingVertical: spacing.giant },
  reveal: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: spacing.m },
  revealText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  actions: { flexDirection: 'row', justifyContent: 'space-around', marginTop: spacing.xl, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base },
  action: { alignItems: 'center', gap: 6, minWidth: 70 },
  actionIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { fontSize: 11, fontWeight: '600', textAlign: 'center' },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.xxl, marginBottom: spacing.s },
  sub: { fontSize: 12, color: colors.textSecondary, marginBottom: spacing.m },
  card: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.ms, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  rowLabel: { color: colors.textSecondary, fontSize: 13 },
  rowValue: { color: colors.textPrimary, fontSize: 13, fontWeight: '600', maxWidth: '60%', textAlign: 'right' },
  label: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.m, marginBottom: spacing.sm },
  inputRow: { flexDirection: 'row', alignItems: 'center', height: 48, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m, backgroundColor: colors.surface },
  addon: { color: colors.textSecondary, fontSize: 15, marginRight: spacing.s },
  input: { flex: 1, fontSize: 15, color: colors.textInput, padding: 0 },
  pinInput: { letterSpacing: 8, textAlign: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m, borderTopWidth: 1, borderTopColor: colors.borderSubtle, marginTop: spacing.s },
  swTitle: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  swDesc: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  err: { color: colors.error, fontSize: 12, marginTop: spacing.s },
  scrim: { flex: 1, backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, padding: spacing.xl, paddingBottom: spacing.giant },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.s },
  sheetSub: { fontSize: 13, color: colors.textSecondary, marginBottom: spacing.m, lineHeight: 18 },
  reasonRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.ms },
  reasonRadio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.borderAlt, alignItems: 'center', justifyContent: 'center' },
  reasonRadioOn: { borderColor: colors.primary },
  reasonDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary },
  reasonText: { flex: 1, fontSize: 14, color: colors.textPrimary },
});
