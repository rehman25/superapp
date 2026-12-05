// screens/app/SamilgoProfileScreens.tsx — the live old app's Profile package for a Samilgo (Mobile PIN) session
// (2026-10-09). Flows and words are the old app's; the look is this app's (golden rule). Calls: services/profileSem.ts.
//
//   ProfileDetails   ← old ProfileDetailsActivity (view; edit=true → mobile_app_edit_cms_customer_data)
//   CardStatus       ← old zaku CardStatusFragment (default card, Active / Block → mobile_app_set_card_status)
//   TransactionLimit ← old zaku TransactionLimitFragment (get / edit entity limit)
//   SamilgoTransactions ← old zaku TransactionFragment (date range + status → transaction_report)

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import BackButton from '../../components/BackButton';
import Avatar from '../../components/Avatar';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import WalletCard from '../../components/WalletCard';
import OtpBoxes from '../../components/OtpBoxes';
import StatementReceipt, { statementOk } from '../../components/StatementReceipt';
import { clearPan, forgotCardPin, preAuthReport, type PreAuthTxn } from '../../services/cards';
import { shadow } from '../../components/ui';
import { showAlert, showToast } from '../../components/AppModal';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { loadSemProfile, logout } from '../../store/authSlice';
import { ENV } from '../../config/env';
import type { IconName } from '../../components/Icon';
import { useSamilgoKycStatus } from '../../services/profilePhoto';
import { defaultCard, isDefaultCard } from '../../services/superapp';
import { editProfile, editLimit, getLimit, LimitRow, SemTxn, setCardStatus, txnReport, TxnStatus } from '../../services/profileSem';
import LocaleSheet from '../../components/LocaleSheet';
import * as bio from '../../services/biometric';
import { langLabel, useLang, useT } from '../../i18n';

const NAVY = '#0A1E5A';

function Header({ title }: { title: string }) {
  return (
    <View style={styles.bar}>
      <BackButton />
      <Text style={styles.barTitle}>{title}</Text>
      <View style={{ width: 42 }} />
    </View>
  );
}

function Chips<T extends string>({ value, options, onChange, disabled }: { value: T | null; options: { key: T; label: string }[]; onChange: (k: T) => void; disabled?: boolean }) {
  return (
    <View style={styles.chips}>
      {options.map(o => (
        <TouchableOpacity
          key={o.key}
          disabled={disabled}
          style={[styles.chip, value === o.key && styles.chipOn, disabled && { opacity: 0.5 }]}
          onPress={() => onChange(o.key)}
          accessibilityRole="button">
          <Text style={[styles.chipText, value === o.key && styles.chipTextOn]}>{o.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

/* ================================================================== Profile tab (old zaku ProfileFragment) */

/**
 * The old app's Profile, item for item: photo with "Edit profile", name + e-mail (cust_enq's secondary mail,
 * like the old Prefs "email"), then the 3-column grid in its order. Restyled in this app's tokens.
 */
export function SamilgoProfileTab() {
  const navigation = useNavigation<any>();
  const dispatch = useAppDispatch();
  const profile = useAppSelector(s => s.auth.profile) as any;
  const kyc = useSamilgoKycStatus();
  const kycOk = /^(verified|approved)\b/i.test(kyc || '');
  const name = profile?.cust_name || 'AppO Customer';
  const email = profile?.secondary_mail_addr || profile?.primary_mail_addr || '';

  const t = useT();
  const lang = useLang();
  const phone = useAppSelector(s => s.auth.phone);
  const phoneCc = useAppSelector(s => s.auth.phoneCc);
  const [langOpen, setLangOpen] = useState(false);
  // fingerprint login (services/biometric.ts): on for this number?
  const [bioOn, setBioOn] = useState(false);
  const [pinAsk, setPinAsk] = useState(false);
  const readBio = useCallback(() => {
    bio.savedLogin().then(s => setBioOn(!!s && s.phone === phone && s.cc === phoneCc));
  }, [phone, phoneCc]);
  useEffect(readBio, [readBio]);

  const fingerprint = async () => {
    if (bioOn) {
      showAlert(t('Fingerprint login'), t('Turn off fingerprint login on this phone?'), [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Turn off'), style: 'destructive', onPress: () => bio.disable().then(readBio) },
      ]);
      return;
    }
    const st = await bio.status();
    if (!st.fingerprint) {
      showAlert(t('Fingerprint login'), st.reason || t('Fingerprint is not available on this phone.'));
      return;
    }
    setPinAsk(true);
  };

  const enableWith = async (pin: string) => {
    setPinAsk(false);
    try {
      await bio.enable(phoneCc, phone, pin);
      readBio();
      showAlert(t('Fingerprint login is on'), t('Next time, sign in with your fingerprint.'));
    } catch (e: any) {
      if (e?.code !== 'CANCELLED') showAlert(t('Fingerprint login'), e?.message || t('Fingerprint could not be set up.'));
    }
  };

  const soon = () => showToast(t('Coming Soon'));
  const items: { key: string; title: string; sub?: string; icon: IconName; onPress: () => void; danger?: boolean }[] = [
    { key: 'TRANSACTION_HISTORY', title: t('Transaction History'), icon: 'history', onPress: () => navigation.navigate('Transactions') },
    { key: 'CARD_STATUS', title: t('Card Status'), icon: 'cardFill', onPress: () => navigation.navigate('CardStatus') },
    { key: 'TRANSACTION_LIMIT', title: t('Transaction limit'), icon: 'shield', onPress: () => navigation.navigate('TransactionLimit') },
    { key: 'FORGOT_CARD_PIN', title: t('Forgot Card pin'), icon: 'lock', onPress: () => navigation.navigate('ForgotCardPin') },
    { key: 'REQUEST_CARD', title: t('Request a card'), icon: 'walletFill', onPress: () => navigation.navigate('RequestWallet') },
    { key: 'CHANGE_LANGUAGE', title: t('Change Language'), sub: langLabel(lang), icon: 'globe', onPress: () => setLangOpen(true) },
    { key: 'FINGERPRINT', title: t('Fingerprint'), sub: bioOn ? t('On') : t('Off'), icon: 'fingerprint', onPress: fingerprint },
    { key: 'FACE_RECOGNITION', title: t('Face Recognition'), icon: 'face', onPress: soon },
    { key: 'PRIVACY_POLICY', title: t('Privacy policy'), icon: 'doc', onPress: () => Linking.openURL(ENV.PRIVACY_URL) },
    { key: 'TERMS_CONDITION', title: t('Terms & Condition'), icon: 'doc', onPress: () => navigation.navigate('Terms') },
    {
      key: 'LOGOUT',
      title: t('Logout'),
      icon: 'logout',
      danger: true,
      onPress: () =>
        showAlert('AppOpay', t('Are you sure to want to Logout ?'), [
          { text: t('No'), style: 'cancel' },
          { text: t('Yes'), style: 'destructive', onPress: () => dispatch(logout()) },
        ]),
    },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.bar}>
        <BackButton home />
        <Text style={styles.barTitle}>{t('Profile')}</Text>
        <View style={{ width: 42 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={[styles.profileHead, shadow.card]}>
          <TouchableOpacity onPress={() => navigation.navigate('ProfileDetails')} accessibilityLabel="Profile details">
            <Avatar name={name} size={96} ring={colors.surface} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.editPill} onPress={() => navigation.navigate('ProfileDetails', { edit: true })} accessibilityRole="button">
            <Text style={styles.editPillText}>{t('Edit profile')}</Text>
          </TouchableOpacity>
          <Text style={styles.heroName} numberOfLines={1}>
            {name}
          </Text>
          {email ? (
            <Text style={styles.heroMail} numberOfLines={1}>
              {email}
            </Text>
          ) : null}
          <View style={[styles.kycPill, { backgroundColor: kycOk ? '#E7F7EF' : '#FFF4DB' }]}>
            <Icon name={kycOk ? 'check' : 'alert'} size={12} color={kycOk ? colors.success : colors.warningAlt} />
            <Text style={[styles.kycPillText, { color: kycOk ? colors.success : colors.warningAlt }]}>
              {kycOk ? t('KYC Verified') : kyc ? `KYC ${kyc}` : t('KYC Not verified')}
            </Text>
          </View>
        </View>

        <View style={styles.grid}>
          {items.map(it => (
            <TouchableOpacity key={it.key} style={[styles.tile, shadow.card]} onPress={it.onPress} accessibilityRole="button">
              <View style={[styles.tileIcon, it.danger && { backgroundColor: '#FDECEC' }]}>
                <Icon name={it.icon} size={22} color={it.danger ? colors.error : colors.primary} />
              </View>
              <Text style={[styles.tileText, it.danger && { color: colors.error }]} numberOfLines={2}>
                {it.title}
              </Text>
              {it.sub ? <Text style={styles.tileSub}>{it.sub}</Text> : null}
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
      <LocaleSheet visible={langOpen} onClose={() => setLangOpen(false)} />
      <MpinSheet visible={pinAsk} onCancel={() => setPinAsk(false)} onConfirm={enableWith} />
    </SafeAreaView>
  );
}

/**
 * Turning fingerprint login on from Profile: the customer types their 6-digit Mobile PIN once, then scans. The PIN
 * is not checked here (a check would be a second sign-in, which kills the current Samilgo token); a wrong one is
 * caught at the first fingerprint sign-in, which then switches fingerprint login off and says so.
 */
function MpinSheet({ visible, onCancel, onConfirm }: { visible: boolean; onCancel: () => void; onConfirm: (pin: string) => void }) {
  const t = useT();
  const [pin, setPin] = useState('');
  useEffect(() => {
    if (!visible) setPin('');
  }, [visible]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.pinBackdrop} onPress={onCancel} />
      <View style={styles.pinCenter} pointerEvents="box-none">
        <View style={styles.pinDialog}>
          <Text style={styles.pinTitle}>{t('Turn on fingerprint login')}</Text>
          <Text style={styles.pinSub}>{t('Enter your 6-digit Mobile PIN — the one you sign in with.')}</Text>
          <OtpBoxes value={pin} onChange={setPin} length={6} secure size={42} autoFocus={visible} />
          <View style={styles.pinRow}>
            <TouchableOpacity style={[styles.pinBtn, styles.pinGhost]} onPress={onCancel} accessibilityRole="button">
              <Text style={[styles.pinBtnText, { color: NAVY }]}>{t('Cancel')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.pinBtn, styles.pinSolid, pin.length < 6 && { opacity: 0.5 }]}
              disabled={pin.length < 6}
              onPress={() => onConfirm(pin)}
              accessibilityRole="button">
              <Text style={[styles.pinBtnText, { color: '#fff' }]}>{t('Continue')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/* ================================================================== Profile details */

const GENDERS = [
  { key: 'M', label: 'Male' },
  { key: 'F', label: 'Female' },
  { key: 'O', label: 'Other' },
] as const;
const MARITAL = [
  { key: 'M', label: 'Married' },
  { key: 'S', label: 'Single' },
  { key: 'D', label: 'Divorced' },
  { key: 'W', label: 'Widow' },
] as const;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** ddMMyyyy → "dd MMMM yyyy" (old DateUtils.convertDobInMonthFormat) */
function prettyDob(d?: string) {
  const s = String(d || '').replace(/\D/g, '');
  if (s.length !== 8) return d || '—';
  return `${s.slice(0, 2)} ${MONTHS[Number(s.slice(2, 4)) - 1] || s.slice(2, 4)} ${s.slice(4)}`;
}
/** ddMMyyyy → dd-MM-yyyy for the input */
const dashDob = (d?: string) => {
  const s = String(d || '').replace(/\D/g, '');
  return s.length === 8 ? `${s.slice(0, 2)}-${s.slice(2, 4)}-${s.slice(4)}` : '';
};

function validDob(v: string): boolean {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(v);
  if (!m) return false;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(y, mo - 1, d);
  // old picker: 1950-01-01 .. today
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d && y >= 1950 && dt <= new Date();
}

export function ProfileDetailsScreen({ route }: any) {
  const dispatch = useAppDispatch();
  const profile = useAppSelector(s => s.auth.profile) as any;
  const [edit, setEdit] = useState(!!route?.params?.edit);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [nid, setNid] = useState('');
  const [address, setAddress] = useState('');
  const [gender, setGender] = useState<string | null>(null);
  const [marital, setMarital] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // the old screen re-reads cust_enq on open (makeJson) — refresh, then fill the fields
  useEffect(() => {
    dispatch(loadSemProfile());
  }, [dispatch]);
  useEffect(() => {
    if (!profile) return;
    setName(String(profile.cust_name || ''));
    setDob(dashDob(profile.dob));
    setNid(String(profile.national_id || ''));
    setAddress(String(profile.addr1 || ''));
    setGender(profile.gender === 'M' || profile.gender === 'F' ? profile.gender : profile.gender ? 'O' : null);
    setMarital(['M', 'S', 'D'].includes(profile.marital_status) ? profile.marital_status : profile.marital_status ? 'W' : null);
  }, [profile]);

  const save = async () => {
    // the old verifyInput order and words
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = 'Enter Name';
    if (!dob.trim()) e.dob = 'Date of Birth is required';
    else if (!validDob(dob)) e.dob = 'Enter the date as DD-MM-YYYY';
    setErrors(e);
    if (e.name || e.dob) return;
    if (!gender) return showToast('Please select gender');
    if (!marital) return showToast('Please select Marital Status');
    if (!address.trim()) return setErrors({ address: 'Address is required' });
    setBusy(true);
    try {
      await editProfile(profile, { name, dob: dob.replace(/-/g, ''), nationalId: nid, address, gender, marital });
      showToast('Updated Successfully');
      await dispatch(loadSemProfile());
      setEdit(false);
    } catch (err: any) {
      showAlert('Profile not updated', err?.message || 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const genderLabel = GENDERS.find(g => g.key === gender)?.label || '—';
  const maritalLabel = MARITAL.find(m => m.key === marital)?.label || '—';
  const cc = String(profile?.phn_no_cc || '').replace(/\D/g, '');

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Header title="Profile Details" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <Avatar name={name} size={84} ring={colors.surface} />
          <Text style={styles.heroName}>{profile?.cust_name || 'AppO Customer'}</Text>
        </View>

        <View style={[styles.card, shadow.card]}>
          <Field label="Customer Name" value={name} onChange={setName} editable={edit} error={errors.name} />
          <Field label="Mobile Number" value={`${cc ? `+${cc} ` : ''}${profile?.primary_mobile_num || ''}`} />
          <Field label="Email Id" value={String(profile?.primary_mail_addr || '')} />
          <Field label="ID Number" value={nid} onChange={setNid} editable={edit} />
          {edit ? (
            <Field label="Date Of Birth" value={dob} onChange={setDob} editable placeholder="DD-MM-YYYY" error={errors.dob} keyboard="numbers-and-punctuation" />
          ) : (
            <Field label="Date Of Birth" value={prettyDob(profile?.dob)} />
          )}
          <Text style={styles.label}>Gender</Text>
          {edit ? <Chips value={gender} options={GENDERS as any} onChange={setGender} /> : <Text style={styles.value}>{genderLabel}</Text>}
          <Text style={styles.label}>Marital Status</Text>
          {edit ? <Chips value={marital} options={MARITAL as any} onChange={setMarital} /> : <Text style={styles.value}>{maritalLabel}</Text>}
          <Field label="Address" value={address} onChange={setAddress} editable={edit} multiline error={errors.address} />
        </View>

        {edit ? (
          <PrimaryButton title="Submit" variant="pill" onPress={save} loading={busy} style={{ marginTop: spacing.xl }} />
        ) : (
          <PrimaryButton title="Edit profile" variant="pill" onPress={() => setEdit(true)} style={{ marginTop: spacing.xl }} />
        )}
        <Text style={styles.note}>Email and mobile number cannot be changed here.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Field(p: {
  label: string;
  value: string;
  onChange?: (v: string) => void;
  editable?: boolean;
  multiline?: boolean;
  placeholder?: string;
  error?: string;
  keyboard?: any;
}) {
  return (
    <View style={{ marginBottom: spacing.m }}>
      <Text style={styles.label}>{p.label}</Text>
      {p.editable ? (
        <TextInput
          style={[styles.input, p.multiline && { minHeight: 72, textAlignVertical: 'top' }, p.error && { borderColor: colors.error }]}
          value={p.value}
          onChangeText={p.onChange}
          multiline={p.multiline}
          placeholder={p.placeholder}
          placeholderTextColor={colors.textTertiary}
          keyboardType={p.keyboard}
        />
      ) : (
        <Text style={styles.value}>{p.value || '—'}</Text>
      )}
      {p.error ? <Text style={styles.err}>{p.error}</Text> : null}
    </View>
  );
}

/* ================================================================== Card status */

export function CardStatusScreen() {
  const navigation = useNavigation<any>();
  const dispatch = useAppDispatch();
  const profile = useAppSelector(s => s.auth.profile);
  const card = defaultCard(profile);
  const desc = String(card?.card_status_desc || '').toLowerCase();
  const [choice, setChoice] = useState<'active' | 'block' | null>(/block/.test(desc) ? 'block' : desc === 'active' ? 'active' : null);
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    // the old makeValidation, case for case
    if (!card || !profile) return showAlert('Alert', 'Card not found');
    if (!choice) return showToast('Please choose Active or Block');
    if (desc === 'inactive')
      return showAlert('Status', 'Your card is currently InActive. Please activate your card to use it, from the Home Screen if necessary.');
    if (desc === 'active' && choice === 'active') return showAlert('Status', 'Your card is already  Active');
    if (/block/.test(desc) && choice === 'block') return showAlert('Status', 'Your card is already  Block');
    setBusy(true);
    try {
      const status = await setCardStatus(profile, card, choice === 'active');
      showToast(status);
      await dispatch(loadSemProfile());
      navigation.goBack();
    } catch (e: any) {
      // the old app stayed silent here; say what the switch said instead
      showAlert('Card status not changed', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Header title="Card Status" />
      <ScrollView contentContainerStyle={styles.body}>
        {card ? (
          <>
            <WalletCard card={card} isDefault={isDefaultCard(profile, card)} />
            <Text style={styles.statusLine}>
              Card Status : <Text style={{ color: colors.primary, fontWeight: '800' }}>{card.card_status_desc || '—'}</Text>
            </Text>
            <View style={[styles.card, shadow.card, { marginTop: spacing.base }]}>
              <Text style={styles.cardTitle}>Change card status</Text>
              <Chips
                value={choice}
                options={[
                  { key: 'active', label: 'Active' },
                  { key: 'block', label: 'Block' },
                ]}
                onChange={setChoice}
              />
            </View>
            <PrimaryButton title="Confirm" variant="pill" onPress={confirm} loading={busy} style={{ marginTop: spacing.xl }} />
          </>
        ) : (
          <Text style={styles.empty}>No card found on this account.</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/* ================================================================== Forgot card PIN */

/**
 * Old Profile → "Forgot Card pin" → the default card (CardListActivity isForgotPin) → ForgotCardPinFragment:
 * card + new 4-digit PIN + confirm → decrypt_cms_card_num → mapp_forgotpin (ISO 940002) → "Card PIN updated
 * successfully" → back. Validation words are the old fragment's.
 */
export function ForgotCardPinScreen() {
  const navigation = useNavigation<any>();
  const profile = useAppSelector(s => s.auth.profile);
  const card = defaultCard(profile);
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const ready = pin.length === 4 && confirm.length === 4;

  const submit = async () => {
    if (!card || !profile) return showToast('Card data not found');
    if (pin.length < 4) return showToast('Please enter pin');
    if (confirm.length < 4) return showToast('Please enter confirm pin');
    if (pin !== confirm) return showToast('Pin mismatch');
    setBusy(true);
    try {
      const pan = await clearPan(profile, card);
      await forgotCardPin(profile, card, pan, pin);
      showToast('Card PIN updated successfully');
      navigation.goBack();
    } catch (e: any) {
      showAlert('Card PIN not changed', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Header title="Forgot Card PIN" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {card ? (
          <>
            <WalletCard card={card} isDefault={isDefaultCard(profile, card)} />
            <View style={[styles.card, shadow.card, { marginTop: spacing.base }]}>
              <View style={styles.pinHead}>
                <Text style={styles.cardTitle}>Set a new card PIN</Text>
                <TouchableOpacity onPress={() => setShow(v => !v)} hitSlop={10} accessibilityRole="button" accessibilityLabel={show ? 'Hide PIN' : 'Show PIN'}>
                  <Icon name={show ? 'eyeOff' : 'eye'} size={20} color={NAVY} strokeWidth={1.8} />
                </TouchableOpacity>
              </View>
              <Text style={styles.pinLabel}>New Card PIN</Text>
              <OtpBoxes value={pin} onChange={setPin} length={4} secure={!show} size={50} autoFocus />
              <Text style={[styles.pinLabel, { marginTop: spacing.base }]}>Confirm Card PIN</Text>
              <OtpBoxes value={confirm} onChange={setConfirm} length={4} secure={!show} size={50} />
            </View>
            <PrimaryButton title="Confirm" variant="pill" onPress={submit} loading={busy} disabled={!ready} style={{ marginTop: spacing.xl }} />
          </>
        ) : (
          <Text style={styles.empty}>No card found on this account.</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/* ================================================================== Pre-auth report */

/** Old Home "PreAuth Bal" → PreAuthFragment: mapp_card_preauth_txn_reports for the card; a row opens its receipt. */
export function PreAuthScreen({ route }: { route: { params?: { cardRef?: string } } }) {
  const profile = useAppSelector(s => s.auth.profile);
  const card = useMemo(
    () => (profile?.card_list || []).find(c => c.card_ref_num === route.params?.cardRef) || defaultCard(profile),
    [profile, route.params?.cardRef],
  );
  const [rows, setRows] = useState<PreAuthTxn[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<PreAuthTxn | null>(null);

  const load = useCallback(() => {
    if (!card) {
      setRows([]);
      setError('Card ref number not found');
      return;
    }
    setRows(null);
    setError(null);
    preAuthReport(card)
      .then(setRows)
      .catch(e => {
        setRows([]);
        setError(e?.message || 'Pre-auth transactions could not be loaded');
      });
  }, [card]);
  useEffect(load, [load]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Header title="Pre-Auth Transactions" />
      {rows === null ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.huge }} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(t, i) => `${t.rrn || ''}${t.stan || ''}${i}`}
          contentContainerStyle={styles.body}
          ListHeaderComponent={card ? <WalletCard card={card} isDefault={isDefaultCard(profile, card)} /> : <View style={{ height: 0 }} />}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.empty}>{error || 'No pre-auth transactions'}</Text>
              {error ? (
                <TouchableOpacity onPress={load} hitSlop={8}>
                  <Text style={styles.retry}>Try again</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          }
          renderItem={({ item }) => <PreAuthRow t={item} onPress={() => setOpen(item)} />}
        />
      )}
      <StatementReceipt txn={open} onClose={() => setOpen(null)} />
    </SafeAreaView>
  );
}

function shortDate(raw: unknown): string {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length !== 8) return d;
  return Number(d.slice(0, 4)) > 1900 ? `${d.slice(6, 8)}/${d.slice(4, 6)}/${d.slice(0, 4)}` : `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4, 8)}`;
}

const PreAuthRow = React.memo(function PreAuthRowInner({ t, onPress }: { t: PreAuthTxn; onPress: () => void }) {
  const ok = statementOk(t);
  const who = String(t.to_cust_name || '').trim();
  const tm = String(t.local_time || '').replace(/\D/g, '');
  const when = [shortDate(t.local_date), tm.length >= 4 ? `${tm.slice(0, 2)}:${tm.slice(2, 4)}` : tm].filter(Boolean).join(' · ');
  return (
    <TouchableOpacity style={[styles.txnRow, shadow.card]} onPress={onPress} activeOpacity={0.85} accessibilityRole="button">
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.txnTitle} numberOfLines={1}>
          {who.length > 20 ? `${who.slice(0, 20)}...` : who || String(t.txn_name || 'Pre-auth')}
        </Text>
        <Text style={styles.txnSub} numberOfLines={1}>
          {[String(t.txn_name || ''), when].filter(Boolean).join(' · ')}
        </Text>
        {t.rrn ? <Text style={styles.txnSub} numberOfLines={1}>Ref {String(t.rrn)}</Text> : null}
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={[styles.txnAmount, { color: colors.error }]}>USD {String(t.txn_amount || '0')}</Text>
        {!ok ? <Text style={styles.txnFail} numberOfLines={1}>{String(t.resp_desc || 'Failed')}</Text> : null}
      </View>
    </TouchableOpacity>
  );
});

/* ================================================================== Transaction limit */

const STEP = 100;
const num = (v: unknown) => {
  const n = Number(String(v ?? '').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

export function TransactionLimitScreen() {
  const profile = useAppSelector(s => s.auth.profile) as any;
  const card = defaultCard(profile);
  const [row, setRow] = useState<LimitRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [domestic, setDomestic] = useState<'D' | 'I' | null>(null);
  const [active, setActive] = useState<'1' | '0' | null>(null);
  const [amount, setAmount] = useState(0);

  const min = num(row?.subproduct_limit_info?.min_limit);
  const max = num(row?.subproduct_limit_info?.max_limit);

  const load = useCallback(async () => {
    if (!card) return setLoading(false);
    setLoading(true);
    setError(null);
    try {
      const r = await getLimit(card);
      setRow(r);
      if (r) {
        setActive(String(r.limit_status) === '1' ? '1' : '0');
        setDomestic(r.limit_region === 'I' ? 'I' : 'D');
        const own = num(r.max_limit);
        // old: the customer's limit equal to the product max shows "$0" (nothing set yet)
        setAmount(own === num(r.subproduct_limit_info?.max_limit) ? 0 : own);
      }
    } catch (e: any) {
      setRow(null);
      const msg = String(e?.message || '');
      // the switch's words when CMS has no limit row for this card (the old app shows the same and disables the form)
      setError(
        /unique values that exist/i.test(msg)
          ? 'No transaction limit is set up for this card yet. Please contact AppO support to enable it.'
          : msg || 'The transaction limit could not be loaded.',
      );
    } finally {
      setLoading(false);
    }
  }, [card]);

  useEffect(() => {
    load();
  }, [load]);

  const step = (d: number) => setAmount(a => Math.min(max || Infinity, Math.max(min, Math.round((a + d) / STEP) * STEP)));

  const submit = async () => {
    if (!row) return showToast(error ? 'Response is null, please try again later' : 'Limit data not found');
    if (!card) return showToast('Card not found');
    setBusy(true);
    try {
      await editLimit(card, row, { domestic: domestic !== 'I', active: active === '1', maxLimit: amount });
      showToast('Successfully Limit has been added.');
      await load();
    } catch (e: any) {
      showAlert('Limit not saved', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const cc = String(profile?.phn_no_cc || '').replace(/\D/g, '');
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Header title="Transaction Limit" />
      <ScrollView contentContainerStyle={styles.body}>
        {card ? <WalletCard card={card} isDefault={isDefaultCard(profile, card)} /> : <Text style={styles.empty}>No card found on this account.</Text>}
        {card ? (
          <View style={[styles.card, shadow.card, { marginTop: spacing.base }]}>
            <Text style={styles.label}>Mobile Number</Text>
            <Text style={styles.value}>{`${cc ? `+${cc} ` : ''}${profile?.primary_mobile_num || ''}`}</Text>
            {loading ? (
              <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.xl }} />
            ) : error ? (
              <>
                <Text style={[styles.err, { marginTop: spacing.m }]}>{error}</Text>
                <TouchableOpacity onPress={load}>
                  <Text style={styles.link}>Try again</Text>
                </TouchableOpacity>
              </>
            ) : row ? (
              <>
                <Text style={[styles.cardTitle, { marginTop: spacing.base }]}>Set Maximum Transaction Limit</Text>
                <View style={styles.stepper}>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => step(-STEP)} accessibilityLabel="Decrease">
                    <Text style={styles.stepText}>−</Text>
                  </TouchableOpacity>
                  <TextInput
                    style={styles.amount}
                    value={`$${amount}`}
                    keyboardType="number-pad"
                    onChangeText={t => setAmount(num(t))}
                    onEndEditing={() => step(0)}
                  />
                  <TouchableOpacity style={styles.stepBtn} onPress={() => step(STEP)} accessibilityLabel="Increase">
                    <Text style={styles.stepText}>+</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.minMax}>
                  <Text style={styles.small}>${min}</Text>
                  <Text style={styles.small}>${max}</Text>
                </View>
                <Text style={styles.label}>Limit Region</Text>
                <Chips value={domestic} options={[{ key: 'D', label: 'Domestic' }, { key: 'I', label: 'International' }]} onChange={setDomestic} />
                <Text style={styles.label}>Limit Status</Text>
                <Chips value={active} options={[{ key: '1', label: 'Activate' }, { key: '0', label: 'DeActivate' }]} onChange={setActive} />
              </>
            ) : (
              <Text style={[styles.err, { marginTop: spacing.m }]}>Limit data not found</Text>
            )}
          </View>
        ) : null}
        {card && row ? <PrimaryButton title="Submit" variant="pill" onPress={submit} loading={busy} style={{ marginTop: spacing.xl }} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

/* ================================================================== Transactions */

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
type Period = 'today' | 'week' | 'month' | 'prev' | 'year';
/** the old filter sheet's period chips */
function periodRange(p: Period): [string, string] {
  const now = new Date();
  const today = ymd(now);
  if (p === 'today') return [today, today];
  if (p === 'week') return [ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)), today];
  if (p === 'month') return [ymd(new Date(now.getFullYear(), now.getMonth(), 1)), today];
  if (p === 'prev') return [ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), ymd(new Date(now.getFullYear(), now.getMonth(), 0))];
  return [ymd(new Date(now.getFullYear(), 0, 1)), today];
}

const TxnRow = React.memo(function TxnRow({ t }: { t: SemTxn }) {
  const d = String(t.local_date || '');
  const date = d.length === 8 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d;
  const time = String(t.local_time || '').replace(/(\d{2})(?=\d)/g, '$1:');
  const name = String(t.to_cust_name || '');
  const ok = String(t.resp_code) === '0';
  return (
    <View style={[styles.txn, shadow.card]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.txnName} numberOfLines={1}>
          {name.length > 20 ? `${name.slice(0, 20)}...` : name || t.txn_type || 'Transaction'}
        </Text>
        <Text style={styles.small}>
          {date} · {time}
        </Text>
        <Text style={styles.small} numberOfLines={1}>
          {t.txn_type || ''}
          {t.rrn ? ` · ${t.rrn}` : ''}
        </Text>
        <Text style={[styles.small, { color: ok ? colors.success : colors.error }]} numberOfLines={1}>
          {t.resp_desc || ''}
        </Text>
      </View>
      <Text style={styles.txnAmt}>USD {t.txn_amount || '0'}</Text>
    </View>
  );
});

export function SamilgoTransactionsScreen() {
  const profile = useAppSelector(s => s.auth.profile);
  const [period, setPeriod] = useState<Period>('month');
  const [status, setStatus] = useState<TxnStatus>('ALL');
  const [from, setFrom] = useState(periodRange('month')[0]);
  const [to, setTo] = useState(periodRange('month')[1]);
  const [rows, setRows] = useState<SemTxn[] | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = (p: Period) => {
    setPeriod(p);
    const [f, t] = periodRange(p);
    setFrom(f);
    setTo(t);
  };

  const run = useCallback(async () => {
    if (!profile) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return showToast('Please select both dates');
    setBusy(true);
    try {
      setRows(await txnReport(profile, from, to, status));
    } catch (e: any) {
      setRows([]);
      showToast(e?.message || 'Server error. Check date format.');
    } finally {
      setBusy(false);
    }
  }, [profile, from, to, status]);

  const header = useMemo(
    () => (
      <View>
        <View style={[styles.card, shadow.card]}>
          <Text style={styles.label}>Period</Text>
          <Chips
            value={period}
            options={[
              { key: 'today', label: 'Today' },
              { key: 'week', label: 'This week' },
              { key: 'month', label: 'This month' },
              { key: 'prev', label: 'Previous month' },
              { key: 'year', label: 'This year' },
            ]}
            onChange={pick}
          />
          <View style={styles.dates}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Start Date</Text>
              <TextInput style={styles.input} value={from} onChangeText={setFrom} placeholder="yyyy-mm-dd" placeholderTextColor={colors.textTertiary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>End Date</Text>
              <TextInput style={styles.input} value={to} onChangeText={setTo} placeholder="yyyy-mm-dd" placeholderTextColor={colors.textTertiary} />
            </View>
          </View>
          <Text style={styles.label}>Status</Text>
          <Chips
            value={status}
            options={[
              { key: 'ALL', label: 'All' },
              { key: '0', label: 'Confirmed' },
              { key: '1', label: 'Canceled' },
              { key: '-1', label: 'Pending' },
            ]}
            onChange={setStatus}
          />
          <PrimaryButton title="Continue" variant="pill" onPress={run} loading={busy} style={{ marginTop: spacing.base }} />
        </View>
        {rows && rows.length ? <Text style={styles.section}>{rows.length} transactions</Text> : null}
      </View>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [period, from, to, status, busy, rows, run],
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Header title="Transaction Report" />
      <FlatList
        data={rows || []}
        keyExtractor={(t, i) => String(t.req_num || t.rrn || i)}
        renderItem={({ item }) => <TxnRow t={item} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          rows ? (
            <View style={styles.emptyBox}>
              <Icon name="history" size={28} color={colors.textTertiary} />
              <Text style={styles.emptyTitle}>No transactions found</Text>
              <Text style={styles.small}>There is no data to display right now.</Text>
            </View>
          ) : (
            <View style={{ height: 0 }} />
          )
        }
        contentContainerStyle={styles.body}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  pinHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pinLabel: { fontSize: 13, fontWeight: '700', color: colors.textSecondary, marginTop: spacing.m, marginBottom: spacing.s },
  retry: { fontSize: 13, fontWeight: '800', color: colors.primary, marginTop: spacing.s },
  txnRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.m, marginTop: spacing.s },
  txnTitle: { fontSize: 14, fontWeight: '800', color: NAVY },
  txnSub: { fontSize: 11.5, color: colors.textSecondary, marginTop: 2 },
  txnAmount: { fontSize: 14, fontWeight: '800' },
  txnFail: { fontSize: 10.5, color: colors.error, fontWeight: '600', marginTop: 2, maxWidth: 130 },
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, paddingHorizontal: spacing.base },
  barTitle: { fontSize: 16, fontWeight: '800', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  hero: { alignItems: 'center', marginBottom: spacing.base },
  profileHead: { alignItems: 'center', backgroundColor: colors.surface, borderRadius: radii.card, paddingVertical: spacing.xl, paddingHorizontal: spacing.base },
  editPill: { marginTop: -14, paddingHorizontal: spacing.base, height: 30, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  editPillText: { fontSize: 12.5, fontWeight: '800', color: '#FFFFFF' },
  heroMail: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  kycPill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radii.chip, paddingHorizontal: 10, paddingVertical: 4, marginTop: spacing.s },
  kycPillText: { fontSize: 12, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: spacing.base, rowGap: spacing.m },
  tile: { width: '31.5%', aspectRatio: 1, backgroundColor: colors.surface, borderRadius: radii.xl, alignItems: 'center', justifyContent: 'center', padding: spacing.s },
  tileIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.s },
  tileText: { fontSize: 12, fontWeight: '700', color: NAVY, textAlign: 'center' },
  tileSub: { fontSize: 10.5, fontWeight: '700', color: colors.primary, marginTop: 2 },
  pinBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(10,30,90,0.45)' },
  pinCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  pinDialog: { width: '100%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl, alignItems: 'center' },
  pinTitle: { fontSize: 17, fontWeight: '800', color: NAVY, textAlign: 'center' },
  pinSub: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.s, marginBottom: spacing.base, lineHeight: 19 },
  pinRow: { flexDirection: 'row', gap: spacing.m, marginTop: spacing.xl, alignSelf: 'stretch' },
  pinBtn: { flex: 1, height: 48, borderRadius: radii.cta, alignItems: 'center', justifyContent: 'center' },
  pinGhost: { backgroundColor: colors.surfaceSelected },
  pinSolid: { backgroundColor: colors.primary },
  pinBtnText: { fontSize: 15, fontWeight: '700' },
  heroName: { fontSize: 18, fontWeight: '800', color: NAVY, marginTop: spacing.s },
  card: { backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl },
  cardTitle: { fontSize: 15, fontWeight: '800', color: NAVY, marginBottom: spacing.m },
  label: { fontSize: 12, fontWeight: '700', color: colors.textSecondary, marginTop: spacing.s, marginBottom: spacing.xs },
  value: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  input: {
    minHeight: 46,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingHorizontal: spacing.m,
    fontSize: 15,
    color: colors.textPrimary,
    backgroundColor: '#FAFBFD',
  },
  err: { fontSize: 12, color: colors.error, marginTop: spacing.xs },
  note: { fontSize: 12, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.m },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginBottom: spacing.s },
  chip: { paddingHorizontal: spacing.base, height: 36, borderRadius: radii.chip, borderWidth: 1, borderColor: colors.borderSubtle, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  chipTextOn: { color: '#FFFFFF' },
  statusLine: { fontSize: 14, color: colors.textPrimary, marginTop: spacing.m, textAlign: 'center' },
  empty: { fontSize: 14, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xl },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary, marginTop: spacing.s },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  stepBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 22, fontWeight: '800', color: colors.primary },
  amount: { flex: 1, height: 48, textAlign: 'center', fontSize: 22, fontWeight: '800', color: NAVY, borderRadius: radii.lg, backgroundColor: '#FAFBFD' },
  minMax: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xs, marginBottom: spacing.s },
  small: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  dates: { flexDirection: 'row', gap: spacing.m },
  section: { fontSize: 12.5, fontWeight: '700', color: colors.textSecondary, marginTop: spacing.base, marginBottom: spacing.s },
  txn: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, marginBottom: spacing.s },
  txnName: { fontSize: 14, fontWeight: '800', color: NAVY },
  txnAmt: { fontSize: 14, fontWeight: '800', color: colors.error },
  emptyBox: { alignItems: 'center', paddingVertical: spacing.giant },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: NAVY, marginTop: spacing.s },
});
