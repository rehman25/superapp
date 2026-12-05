// screens/app/AccountScreen.tsx — "My Account" tab (design language of the Customer Super App
// image; content = the portal's Accounts, Wallets and Settings pages): profile header with the
// KYC status, balance/accounts summary, Your Accounts (+ Open an Account), My Cards entry,
// Your Wallets (bound + supported → bind), settings rows.

import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import BackButton from '../../components/BackButton';
import Icon, { IconName } from '../../components/Icon';
import Avatar from '../../components/Avatar';
import CurrencyFlag from '../../components/CurrencyFlag';
import { currencyCountry } from '../../data/currencyFlags';
import WalletLogo from '../../components/WalletLogo';
import { shadow } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { logout } from '../../store/authSlice';
import { balanceSummary, humanize, loadSession, maskAccount, money } from '../../store/sessionSlice';
import { portal, Wallet } from '../../services/portalApi';
import { APPO_WHATSAPP } from '../../utils/whatsapp';
import { showAlert } from '../../components/AppModal';
import { loadSemProfile } from '../../store/authSlice';
import { isDefaultCard, totalBalance, walletBalance, walletCurrency } from '../../services/superapp';
import { walletTitle } from '../../components/WalletCard';
import { brandLogos } from '../../assets/home';
import type { CardSummary } from '../../api/types';

/** string amount from the switch → number (missing / odd = 0) */
const amt = (v?: string | null) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
/** "000000000000000000000187" → "•••• 0187" */
const lastOf = (v?: string | null) => `•••• ${String(v || '').replace(/\W/g, '').slice(-4) || '••••'}`;

export default function AccountScreen() {
  const navigation = useNavigation<any>();
  const dispatch = useAppDispatch();
  const { user, accounts, cards, visaCards, wallets, supportedWallets, loading } = useAppSelector(s => s.session);
  // Samilgo (Mobile PIN) sign-in: the customer, the wallets and the balances come from mobile_app_cust_enq
  const semOnly = useAppSelector(s => s.auth.semOnly);
  // a Mobile PIN session that also got a BaaS token (ENV.BAAS_BRIDGE) shows its BaaS bank accounts + wallets too
  const baasLinked = useAppSelector(s => s.auth.baasLinked);
  const noBank = semOnly && !baasLinked;
  const semProfile = useAppSelector(s => s.auth.profile);
  const semCards: CardSummary[] = semOnly ? semProfile?.card_list ?? [] : [];
  // default card's wallet first, then the switch's order
  const semWallets = [...semCards].sort((a, b) => Number(isDefaultCard(semProfile, b)) - Number(isDefaultCard(semProfile, a)));
  const [refreshing, setRefreshing] = useState(false);
  const [bindSheet, setBindSheet] = useState(false);
  const [binding, setBinding] = useState<string | null>(null);

  const semName = (semProfile?.cust_name || '').replace(/\s+/g, ' ').trim();
  const name = semOnly ? semName || 'AppO Customer' : user?.full_name || user?.email || 'AppO Customer';
  const email = semOnly ? semProfile?.primary_mail_addr : user?.email;
  const phone = semOnly
    ? [semProfile?.phn_no_cc, semProfile?.primary_mobile_num].filter(Boolean).join(' ')
    : user?.phone;
  const summary = semOnly
    ? { currency: walletCurrency(semCards[0]?.wallet_info) || 'USD', total: totalBalance(semProfile) }
    : balanceSummary(accounts);
  const kyc = (user?.kyc_status || 'pending').toLowerCase();
  const kycOk = /verified|approved/.test(kyc);
  const cardCount = semOnly ? semCards.length : cards.length + visaCards.length;

  const refresh = useCallback(async () => {
    setRefreshing(true);
    if (semOnly) await dispatch(loadSemProfile());
    if (!semOnly || baasLinked) await dispatch(loadSession());
    setRefreshing(false);
  }, [dispatch, semOnly, baasLinked]);

  async function bind(w: Wallet) {
    setBinding(w.code);
    try {
      await portal.bindWallet(w.code);
      setBindSheet(false);
      await dispatch(loadSession());
      showAlert('Wallets', `${w.name} is now linked to your AppO account.`);
    } catch (e: any) {
      showAlert('Wallets', e?.message || 'Could not bind this wallet.');
    } finally {
      setBinding(null);
    }
  }

  const settings: { label: string; icon: IconName; onPress: () => void; danger?: boolean }[] = [
    { label: 'Personal Information', icon: 'user', onPress: () => navigation.navigate('Tabs', { screen: 'Profile' }) },
    { label: 'Transactions', icon: 'history', onPress: () => navigation.navigate('Transactions') },
    { label: 'Invoices', icon: 'doc', onPress: () => navigation.navigate('Invoices') },
    { label: 'Security & 2FA', icon: 'shield', onPress: () => navigation.navigate('TwoFactor') },
    { label: 'Notifications', icon: 'bell', onPress: () => navigation.navigate('Notifications') },
    { label: 'Contact Support', icon: 'headphones', onPress: () => Linking.openURL(`https://wa.me/${APPO_WHATSAPP}`) },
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

  const boundCodes = new Set(wallets.map(w => w.code));

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing || loading} onRefresh={refresh} tintColor={colors.primary} />}>
        <View style={styles.titleRow}>
          <BackButton />
          <Text style={styles.title}>My Account</Text>
        </View>

        {/* profile header */}
        <TouchableOpacity style={[styles.profileCard, shadow.float]} activeOpacity={0.9} onPress={() => navigation.navigate('Tabs', { screen: 'Profile' })}>
          <Avatar name={semOnly ? semName : user?.full_name || user?.email} size={50} ring={colors.glassWhiteBorder} />
          <View style={{ flex: 1 }}>
            <Text style={styles.profileName} numberOfLines={1}>
              {name}
            </Text>
            {email ? (
              <Text style={styles.profileSub} numberOfLines={1}>
                {email}
              </Text>
            ) : null}
            {phone ? <Text style={styles.profileSub}>{phone}</Text> : null}
          </View>
          {semOnly ? null : (
            <View style={[styles.kyc, { backgroundColor: kycOk ? 'rgba(255,255,255,0.18)' : 'rgba(255,193,7,0.25)' }]}>
              <Icon name={kycOk ? 'check' : 'alert'} size={12} color={colors.onPrimary} />
              <Text style={styles.kycText}>{kycOk ? 'KYC Verified' : `KYC ${humanize(kyc)}`}</Text>
            </View>
          )}
        </TouchableOpacity>

        <View style={styles.walletRow}>
          <View style={[styles.walletBox, shadow.card]}>
            <View style={styles.walletLabelRow}>
              <CurrencyFlag currency={summary.currency} size={16} />
              <Text style={styles.walletLabel}>Total Balance · {summary.currency}</Text>
            </View>
            <Text style={styles.walletValue}>{money(summary.total, summary.currency)}</Text>
          </View>
          <View style={[styles.walletBox, shadow.card]}>
            <Text style={styles.walletLabel}>{semOnly ? 'Wallets / Cards' : 'Accounts / Cards'}</Text>
            <Text style={styles.walletValue}>
              {semOnly ? semWallets.filter(c => c.wallet_info).length : accounts.length} / {cardCount}
            </Text>
          </View>
        </View>

        {semOnly ? (
          <>
            {/* Your Wallets — one per card, from mobile_app_cust_enq (wallet_info) */}
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>Your Wallets</Text>
              <Text style={styles.metaText}>{semWallets.length} wallet{semWallets.length === 1 ? '' : 's'}</Text>
            </View>
            {semWallets.length === 0 ? (
              <Text style={styles.empty}>No wallets yet. Your AppO wallet appears here once a card is issued.</Text>
            ) : (
              semWallets.map(c => {
                const w = c.wallet_info;
                const ccy = walletCurrency(w) || 'USD';
                const active = /^active$/i.test(c.card_status_desc || '') || c.card_status === '007';
                return (
                  <View key={c.card_ref_num || c.mask_card_num} style={[styles.card, shadow.card]}>
                    <View style={styles.cardTop}>
                      <View style={styles.acctIcon}>
                        <Image source={brandLogos.unionClean} style={{ width: 32, height: 22 }} resizeMode="contain" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardName} numberOfLines={1}>
                          {walletTitle(c)}
                          {isDefaultCard(semProfile, c) ? '  · Default' : ''}
                        </Text>
                        <Text style={styles.pan}>Wallet {lastOf(w?.wallet_num)}</Text>
                        <Text style={styles.metaText}>Card {lastOf(c.mask_card_num)}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.acctBalance}>{money(walletBalance(w), ccy)}</Text>
                        <View style={[styles.status, { backgroundColor: active ? '#E7F7EF' : '#FDECEC' }]}>
                          <Text style={[styles.statusText, { color: active ? colors.success : colors.error }]}>
                            {c.card_status_desc || humanize(c.card_status || 'unknown')}
                          </Text>
                        </View>
                      </View>
                    </View>
                    <View style={styles.metaRow}>
                      <Text style={styles.metaText}>Ledger {money(amt(w?.ledger_bal), ccy)}</Text>
                      <Text style={styles.metaText}>PreAuth {money(amt(w?.preauth_bal), ccy)}</Text>
                    </View>
                  </View>
                );
              })
            )}
          </>
        ) : null}

        {/* Your Accounts */}
        {noBank ? null : (
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>Your Accounts</Text>
          <TouchableOpacity onPress={() => navigation.navigate('OpenAccount')}>
            <Text style={styles.link}>+ Open an Account</Text>
          </TouchableOpacity>
        </View>
        )}
        {noBank ? null : accounts.length === 0 ? (
          <Text style={styles.empty}>No accounts yet.</Text>
        ) : (
          accounts.map(a => {
            const active = /active/i.test(a.status || '');
            return (
              <View key={a.id} style={[styles.card, shadow.card]}>
                <View style={styles.cardTop}>
                  <View style={styles.acctIcon}>
                    <CurrencyFlag currency={a.currency} size={30} fallback={<Icon name="wallet" size={20} color={colors.primary} />} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardName}>{humanize(a.account_type)} Account</Text>
                    <Text style={styles.pan}>{maskAccount(a.account_number)}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.acctBalance}>{money(a.balance, a.currency)}</Text>
                    <View style={[styles.status, { backgroundColor: active ? '#E7F7EF' : '#FDECEC' }]}>
                      <Text style={[styles.statusText, { color: active ? colors.success : colors.error }]}>
                        {humanize(a.status || 'active')}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={styles.metaRow}>
                  <View style={styles.metaCurrency}>
                    <CurrencyFlag currency={a.currency} size={14} />
                    <Text style={styles.metaText}>
                      {a.currency}
                      {currencyCountry(a.currency) ? ` · ${currencyCountry(a.currency)}` : ''}
                    </Text>
                  </View>
                  <Text style={styles.metaText}>Available {money(a.available_balance ?? a.balance, a.currency)}</Text>
                </View>
              </View>
            );
          })
        )}

        {/* My Cards entry */}
        <TouchableOpacity style={[styles.settingRow, shadow.card]} onPress={() => navigation.navigate('Cards')}>
          <Icon name="card" size={20} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.settingText}>My Cards</Text>
            <Text style={styles.settingSub}>
              {cardCount === 0
                ? 'Get a virtual UnionPay or Visa card'
                : semOnly
                ? `${semCards.length} UnionPay`
                : `${cards.length} UnionPay · ${visaCards.length} Visa`}
            </Text>
          </View>
          <Icon name="chevron" size={18} color={colors.textTertiary} />
        </TouchableOpacity>

        {/* Linked e-wallets (BaaS bind) — needs a BaaS session, so not shown for a Samilgo-only sign-in */}
        {noBank ? null : (
        <>
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>Linked Wallets</Text>
          <TouchableOpacity onPress={() => setBindSheet(true)}>
            <Text style={styles.link}>+ Bind a wallet</Text>
          </TouchableOpacity>
        </View>
        {wallets.length === 0 ? (
          <Text style={styles.empty}>No wallets bound yet. Bind a supported wallet.</Text>
        ) : (
          <View style={styles.chips}>
            {wallets.map(w => (
              <View key={w.code} style={styles.chip}>
                <WalletLogo code={w.code} size={26} />
                <Text style={styles.chipText}>{w.name || w.code}</Text>
              </View>
            ))}
          </View>
        )}
        </>
        )}

        {/* settings */}
        <Text style={[styles.sectionTitle, { marginTop: spacing.xl, marginBottom: spacing.m }]}>Settings</Text>
        {settings.map(r => (
          <TouchableOpacity key={r.label} style={[styles.settingRow, shadow.card]} onPress={r.onPress}>
            <Icon name={r.icon} size={20} color={r.danger ? colors.error : colors.primary} />
            <Text style={[styles.settingText, r.danger && { color: colors.error }]}>{r.label}</Text>
            <Icon name="chevron" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Supported Wallets sheet (portal: Wallets → Supported Wallets → Bind) */}
      <Modal visible={bindSheet} transparent animationType="slide" onRequestClose={() => setBindSheet(false)}>
        <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={() => setBindSheet(false)} />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Supported Wallets</Text>
          <ScrollView style={{ maxHeight: 420 }}>
            {supportedWallets.length === 0 ? (
              <Text style={styles.empty}>No supported wallets available.</Text>
            ) : (
              supportedWallets.map(w => {
                const bound = boundCodes.has(w.code);
                const caps = [w.nfc && 'NFC', w.qr && 'QR', w.online && 'Online', w.wearable && 'Wearable'].filter(Boolean).join(' · ');
                return (
                  <TouchableOpacity
                    key={w.code}
                    style={styles.walletItem}
                    disabled={bound || !!binding}
                    onPress={() => bind(w)}>
                    <WalletLogo code={w.code} size={44} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.settingText}>{w.name}</Text>
                      <Text style={styles.settingSub}>
                        {caps}
                        {w.networks?.length ? ` · ${w.networks.join(', ')}` : ''}
                      </Text>
                    </View>
                    {binding === w.code ? (
                      <ActivityIndicator color={colors.primary} />
                    ) : (
                      <Text style={[styles.link, bound && { color: colors.textTertiary }]}>{bound ? 'Linked' : 'Bind'}</Text>
                    )}
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginBottom: spacing.base },
  back: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '700', color: colors.textPrimary },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.primary, borderRadius: radii.card, padding: spacing.lg },
  avatar: { width: 50, height: 50, borderRadius: 25, backgroundColor: colors.glassWhite, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.glassWhiteBorder },
  avatarText: { color: colors.onPrimary, fontSize: 18, fontWeight: '700' },
  profileName: { color: colors.onPrimary, fontSize: 17, fontWeight: '700' },
  profileSub: { color: colors.textOnBrandMuted, fontSize: 12, marginTop: 2 },
  kyc: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radii.chip, paddingHorizontal: 8, paddingVertical: 4 },
  kycText: { color: colors.onPrimary, fontSize: 10, fontWeight: '700' },
  walletRow: { flexDirection: 'row', gap: spacing.m, marginTop: spacing.base },
  walletBox: { flex: 1, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base },
  walletLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaCurrency: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  walletLabel: { fontSize: 12, color: colors.textSecondary },
  walletValue: { fontSize: 18, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.xs },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.xl, marginBottom: spacing.m },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  link: { fontSize: 13, color: colors.primary, fontWeight: '600' },
  empty: { color: colors.textSecondary, paddingVertical: spacing.m, fontSize: 13 },
  card: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.lg, marginBottom: spacing.m },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  acctIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  cardName: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  pan: { fontSize: 13, letterSpacing: 1.5, color: colors.textSecondary, marginTop: 2 },
  acctBalance: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  status: { borderRadius: radii.chip, paddingHorizontal: spacing.m, paddingVertical: 3, marginTop: 4 },
  statusText: { fontSize: 11, fontWeight: '700' },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.m, borderTopWidth: 1, borderTopColor: colors.borderSubtle, paddingTop: spacing.m },
  metaText: { color: colors.textSecondary, fontSize: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surface, borderRadius: radii.chip, paddingHorizontal: spacing.m, paddingVertical: 8 },
  chipText: { fontSize: 13, color: colors.textPrimary, fontWeight: '600' },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.base, marginBottom: spacing.s },
  settingText: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  settingSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  scrim: { flex: 1, backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, padding: spacing.xl, paddingBottom: spacing.giant },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.m },
  walletItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
});
