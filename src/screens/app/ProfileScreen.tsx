// screens/app/ProfileScreen.tsx — the Profile tab: Personal Information + Security (portal Settings
// page): name / email / phone / KYC status / member since from GET /me, My Accounts (accounts,
// cards, wallets), two-factor authentication (GET /2fa/status → enable / disable), Terms &
// Conditions, Contact Support, Logout.

import React, { useCallback, useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Icon, { IconName } from '../../components/Icon';
import { useSamilgoKycStatus } from '../../services/profilePhoto';
import Avatar from '../../components/Avatar';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { logout } from '../../store/authSlice';
import { humanize, prettyDate } from '../../store/sessionSlice';
import { APPO_WHATSAPP } from '../../utils/whatsapp';
import { portal } from '../../services/portalApi';
import { showAlert } from '../../components/AppModal';
import BackButton from '../../components/BackButton';
import { SamilgoProfileTab } from './SamilgoProfileScreens';

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue} numberOfLines={1}>
        {value || '—'}
      </Text>
    </View>
  );
}

/** Samilgo (Mobile PIN) session → the old app's Profile (SamilgoProfileTab); BaaS session → the portal profile below. */
export default function ProfileScreen() {
  const semOnly = useAppSelector(s => s.auth.semOnly);
  return semOnly ? <SamilgoProfileTab /> : <BaasProfileScreen />;
}

function BaasProfileScreen() {
  const navigation = useNavigation<any>();
  const dispatch = useAppDispatch();
  const user = useAppSelector(s => s.session.user);
  const semOnly = useAppSelector(s => s.auth.semOnly);
  const semProfile = useAppSelector(s => s.auth.profile) as any;
  const [twoFa, setTwoFa] = useState<boolean | null>(null);

  const loadTwoFa = useCallback(() => {
    portal.twoFactor
      .status()
      .then(r => setTwoFa(!!r?.enabled))
      .catch(() => setTwoFa(null));
  }, []);

  useEffect(loadTwoFa, [loadTwoFa]);
  useFocusEffect(useCallback(() => loadTwoFa(), [loadTwoFa]));

  // a Samilgo (Mobile PIN) session has no BaaS /me — the old app's header reads cust_enq (name + email)
  const name = (semOnly ? semProfile?.cust_name : null) || user?.full_name || user?.email || 'AppO Customer';
  const semCc = String(semProfile?.phn_no_cc || '').replace(/\D/g, '');
  // Samilgo session: Didit's own verdict for the customer's KYC session (there is no BaaS kyc_status)
  const semKyc = useSamilgoKycStatus();
  const kyc = ((semOnly ? semKyc || 'not verified' : user?.kyc_status) || 'pending').toLowerCase();
  const kycOk = /^(verified|approved)\b/.test(kyc);

  const banking: { label: string; sub?: string; icon: IconName; onPress: () => void }[] = [
    { label: 'My Accounts', sub: 'Accounts, cards & wallets', icon: 'wallet', onPress: () => navigation.navigate('Account') },
    { label: 'Transactions', sub: 'Your full history', icon: 'history', onPress: () => navigation.navigate('Transactions') },
    { label: 'AppO Rewards', sub: 'Badges, XP & streaks', icon: 'crown', onPress: () => navigation.navigate('Achievements') },
    { label: 'Gift Cards', sub: 'Balances & link a new card', icon: 'gift', onPress: () => navigation.navigate('GiftCards') },
    { label: 'Cashback History', sub: 'What you have earned back', icon: 'coinsFill', onPress: () => navigation.navigate('CashbackHistory') },
    { label: 'Refer & Earn', sub: 'Invite friends, earn rewards', icon: 'userFill', onPress: () => navigation.navigate('Referral') },
  ];
  // Samilgo (Mobile PIN) session: the live old app's Profile → "Request a card" and Home → "Add Card"
  if (semOnly) {
    banking.unshift(
      // the old zaku ProfileFragment grid: Transaction History · Card Status · Transaction limit · Request a card
      { label: 'Card Status', sub: 'Block or unblock your card', icon: 'cardFill', onPress: () => navigation.navigate('CardStatus') },
      { label: 'Transaction Limit', sub: 'Set your maximum transaction limit', icon: 'shield', onPress: () => navigation.navigate('TransactionLimit') },
      { label: 'Request a card', sub: 'A new AppO virtual wallet card', icon: 'walletFill', onPress: () => navigation.navigate('RequestWallet') },
      { label: 'Add Card', sub: 'Bank · Gift · Discount · Loyalty · Coupon', icon: 'cardFill', onPress: () => navigation.navigate('AddCard') },
    );
  }

  const rows: { label: string; sub?: string; icon: IconName; onPress: () => void; danger?: boolean }[] = [
    {
      label: 'Two-Factor Authentication',
      sub: twoFa == null ? 'Checking…' : twoFa ? 'Enabled — authenticator app' : 'Not set up',
      icon: 'shield',
      onPress: () => navigation.navigate('TwoFactor'),
    },
    { label: 'Terms & Conditions', icon: 'doc', onPress: () => navigation.navigate('Terms') },
    { label: 'Contact Support', sub: 'WhatsApp · 24/7', icon: 'headphones', onPress: () => Linking.openURL(`https://wa.me/${APPO_WHATSAPP}`) },
    {
      label: 'Logout',
      icon: 'logout',
      danger: true,
      onPress: () =>
        showAlert('Logout', 'Sign out of AppO?', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Logout', style: 'destructive', onPress: () => dispatch(logout()) },
        ]),
    },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.bar}>
        <BackButton home />
        <Text style={styles.barTitle}>Profile</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <TouchableOpacity disabled={!semOnly} onPress={() => navigation.navigate('ProfileDetails')} accessibilityLabel="Profile details">
            <Avatar name={name} size={84} ring={colors.surface} />
          </TouchableOpacity>
          <Text style={styles.name}>{name}</Text>
          <View style={[styles.kyc, { backgroundColor: kycOk ? '#E7F7EF' : '#FFF4DB' }]}>
            <Icon name={kycOk ? 'check' : 'alert'} size={12} color={kycOk ? colors.success : colors.warningAlt} />
            <Text style={[styles.kycText, { color: kycOk ? colors.success : colors.warningAlt }]}>{kycOk ? 'KYC Verified' : `KYC ${humanize(kyc)}`}</Text>
          </View>
        </View>

        {semOnly ? (
          <>
            <View style={styles.card}>
              <Row label="Full Name" value={semProfile?.cust_name} />
              <Row label="Email Address" value={semProfile?.secondary_mail_addr || semProfile?.primary_mail_addr} />
              <Row label="Mobile Number" value={semProfile?.primary_mobile_num ? `${semCc ? `+${semCc} ` : ''}${semProfile.primary_mobile_num}` : null} />
              <Row label="Customer ID" value={semProfile?.cust_id} />
            </View>
            <TouchableOpacity style={styles.editBtn} onPress={() => navigation.navigate('ProfileDetails', { edit: true })} accessibilityRole="button">
              <Icon name="userFill" size={16} color={colors.primary} />
              <Text style={styles.editText}>Edit profile</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
        <View style={styles.card}>
          <Row label="Full Name" value={user?.full_name} />
          <Row label="Email Address" value={user?.email} />
          <Row label="Mobile Number" value={user?.phone} />
          <Row label="KYC Status" value={humanize(kyc)} />
          {user?.kyc_reference ? <Row label="KYC Reference" value={user.kyc_reference} /> : null}
          <Row label="Member Since" value={prettyDate(user?.created_at)} />
          <Row label="Account Type" value="Personal Account" />
        </View>
        <Text style={styles.note}>To change your personal details please contact AppO support.</Text>
          </>
        )}

        <Text style={styles.sectionTitle}>My Account</Text>
        {banking.map(r => (
          <TouchableOpacity key={r.label} style={styles.settingRow} onPress={r.onPress}>
            <Icon name={r.icon} size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.settingText}>{r.label}</Text>
              {r.sub ? <Text style={styles.settingSub}>{r.sub}</Text> : null}
            </View>
            <Icon name="chevron" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        ))}

        <Text style={styles.sectionTitle}>Security</Text>
        {rows.map(r => (
          <TouchableOpacity key={r.label} style={styles.settingRow} onPress={r.onPress}>
            <Icon name={r.icon} size={20} color={r.danger ? colors.error : colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingText, r.danger && { color: colors.error }]}>{r.label}</Text>
              {r.sub ? <Text style={styles.settingSub}>{r.sub}</Text> : null}
            </View>
            <Icon name="chevron" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  editBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.s, height: 46, borderRadius: radii.cta, backgroundColor: colors.surfaceSelected, marginTop: spacing.m },
  editText: { fontSize: 14, fontWeight: '700', color: colors.primary },
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, height: 60, paddingHorizontal: spacing.base },
  barTitle: { fontSize: 22, fontWeight: '700', color: colors.textPrimary },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  hero: { alignItems: 'center', gap: spacing.s, marginBottom: spacing.base },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.onPrimary, fontSize: 24, fontWeight: '700' },
  name: { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  kyc: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radii.chip, paddingHorizontal: 10, paddingVertical: 4 },
  kycText: { fontSize: 11, fontWeight: '700' },
  card: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.ms, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  rowLabel: { color: colors.textSecondary, fontSize: 13 },
  rowValue: { color: colors.textPrimary, fontSize: 13, fontWeight: '600', maxWidth: '60%', textAlign: 'right' },
  note: { fontSize: 12, color: colors.textSecondary, marginTop: spacing.s },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.xl, marginBottom: spacing.m },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.base, marginBottom: spacing.s },
  settingText: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  settingSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
});
