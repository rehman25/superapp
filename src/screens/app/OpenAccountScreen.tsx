// screens/app/OpenAccountScreen.tsx — portal "Open an Account" (/open-account): country →
// institution (both from one GET /institutions — the old /available-countries route is gone)
// → account type → initial deposit → POST /institutions/{code}/open-account
// { account_type, initial_deposit }.

import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, radii, spacing } from '../../theme';
import { loadSession } from '../../store/sessionSlice';
import { countriesOf, portal } from '../../services/portalApi';
import { useBanks } from '../../services/catalog';
import type { AppStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';
import { images } from '../../assets';
import { baasToken } from '../../api/baas';
import { useAppDispatch, useAppSelector } from '../../store';

type Props = NativeStackScreenProps<AppStackParamList, 'OpenAccount'>;
// Savings · Checking · Business (user 2026-10-10); the value goes to open-account as `account_type`
const TYPES = ['savings', 'checking', 'business'] as const;
const TYPE_LABEL: Record<(typeof TYPES)[number], string> = { savings: 'Savings', checking: 'Checking', business: 'Business' };

export default function OpenAccountScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const { width } = useWindowDimensions();
  // three country chips per row
  const chipW = Math.floor((width - spacing.base * 2 - spacing.s * 2) / 3);
  const [country, setCountry] = useState<string>('');
  // every partner bank with its country, from the shared live catalogue (GET /institutions,
  // cached — see services/catalog.ts); the country chips are derived from it
  const { value: allBanks, loading: loadingC } = useBanks();
  const [institution, setInstitution] = useState<string>('');
  const [type, setType] = useState<(typeof TYPES)[number]>('savings');
  const [deposit, setDeposit] = useState('0');
  const [busy, setBusy] = useState(false);

  // Peru leads and the United States comes last (client, 2026-09-18); every other country the
  // API lists is shown — Panama used to be dropped while it had no banks, prod now has eight.
  const countries = useMemo(() => {
    const rank = (code: string) => (code === 'PE' ? 0 : code === 'US' ? 2 : 1);
    return countriesOf(allBanks).sort((a, b) => rank(a.code) - rank(b.code) || a.name.localeCompare(b.name));
  }, [allBanks]);

  // first country once the list is in
  useEffect(() => {
    if (!country && countries[0]) setCountry(countries[0].code);
  }, [countries, country]);

  const institutions = useMemo(
    () => allBanks.filter(i => (i.country || '').toUpperCase() === country),
    [allBanks, country],
  );

  // the partner behind the AppO account (never shown): Ligo.pe for Peru (Moe 2026-11-03: "the integration with Ligo"),
  // else the country's first partner
  useEffect(() => {
    const preferred = country === 'PE' ? institutions.find(i => i.code === 'ligope') : undefined;
    setInstitution((preferred || institutions[0])?.code ?? '');
  }, [institutions, country]);

  const selected = institutions.find(i => i.code === institution);

  const semOnly = useAppSelector(st => st.auth.semOnly);

  async function submit() {
    if (!institution) return;
    // Open Account is a BaaS call; a Mobile PIN (Samilgo) sign-in carries no BaaS token until the BaaS <-> Samilgo
    // exchange is live, so say so instead of sending a request that can only answer 401 "No token"
    if (!baasToken.get()) {
      showAlert(
        'Open an Account',
        semOnly
          ? 'Opening a bank account is being connected to your Mobile PIN sign-in. It will be available here soon.'
          : 'Please sign in again to open an account.',
      );
      return;
    }
    setBusy(true);
    try {
      const r: any = await portal.openAccount(institution, type, parseFloat(deposit) || 0);
      if (r?.error) throw new Error(r.error);
      await dispatch(loadSession());
      showAlert('Open an Account', `Your ${type} account${r?.account_number ? ` •••• ${String(r.account_number).slice(-4)}` : ''} is open.`, [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (e: any) {
      showAlert('Open an Account', e?.message || 'Could not open the account.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>Open an Account</Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Account Details</Text>
        <Text style={styles.sub}>Please provide the basic information to open your account.</Text>

        <Text style={styles.label}>Country</Text>
        {loadingC ? (
          <ActivityIndicator color={colors.primary} style={{ alignSelf: 'flex-start' }} />
        ) : (
          <View style={styles.chips}>
            {countries.map(c => (
              <TouchableOpacity key={c.code} style={[styles.chip, { width: chipW }, country === c.code && styles.chipOn]} onPress={() => setCountry(c.code)}>
                <Text style={[styles.chipText, country === c.code && styles.chipTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {c.name}
                </Text>
              </TouchableOpacity>
            ))}
            {countries.length === 0 ? <Text style={styles.empty}>No countries available right now.</Text> : null}
          </View>
        )}

        {/* Bank = AppO only. Moe 2026-11-03: "no list of the bank, only AppO bank, only the logo of AppO" — the partner list
            was removed on 2026-10-05 and briefly restored by mistake. The partner institution that
            POST /institutions/{code}/open-account needs is still picked behind the scenes (Peru → Ligo.pe, else the
            country's first partner) and never shown. */}
        {institutions.length > 0 ? (
          <>
            <Text style={styles.label}>Bank</Text>
            <View style={[styles.inst, styles.instOn]}>
              <View style={styles.appoIcon}>
                <Image source={images.logo} style={styles.appoLogo} resizeMode="contain" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.instName} numberOfLines={1}>AppO Financial</Text>
                <Text style={styles.instMeta} numberOfLines={1}>{selected?.currency ? `${selected.currency} account` : 'Your AppO account'}</Text>
              </View>
              <Icon name="check" size={18} color={colors.primary} strokeWidth={2.6} />
            </View>
          </>
        ) : null}
        {!loadingC && institutions.length === 0 ? <Text style={styles.empty}>No institutions available in this country yet.</Text> : null}

        <Text style={styles.label}>Account Type</Text>
        <View style={styles.segment}>
          {TYPES.map(t => (
            <TouchableOpacity key={t} style={[styles.segItem, type === t && styles.segItemOn]} onPress={() => setType(t)}>
              <Text style={[styles.segText, type === t && styles.segTextOn]}>{TYPE_LABEL[t]}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Initial Deposit{selected?.currency ? ` (${selected.currency})` : ''}</Text>
        <TextInput value={deposit} onChangeText={t => setDeposit(t.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" style={styles.input} placeholder="0.00" placeholderTextColor={colors.textHint} />

        <View style={styles.info}>
          <Icon name="shield" size={18} color={colors.primary} />
          <Text style={styles.infoText}>Secure & Regulated — your account is opened with a licensed institution through AppO Pay.</Text>
        </View>

        <PrimaryButton title="Open Account" variant="signup" loading={busy} disabled={!institution} onPress={submit} style={{ marginTop: spacing.xl }} />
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
  title: { fontSize: 20, fontWeight: '700', color: colors.textPrimary },
  sub: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.xs },
  label: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.xl, marginBottom: spacing.sm, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  chip: { backgroundColor: colors.surface, borderRadius: radii.chip, paddingHorizontal: spacing.s, paddingVertical: 9, borderWidth: 1, borderColor: colors.surface, alignItems: 'center' },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.surfaceSelected },
  chipText: { fontSize: 13.5, color: colors.textPrimary, fontWeight: '600' },
  chipTextOn: { color: colors.primary },
  empty: { fontSize: 13, color: colors.textSecondary },
  inst: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.m, marginBottom: spacing.s, borderWidth: 1.5, borderColor: colors.surface },
  instOn: { borderColor: colors.primary },
  // the bank's own mark on white, like every bank picker (falls back to the generic glyph)
  instIcon: { width: 38, height: 38, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderSubtle, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  instLogo: { width: 30, height: 30, borderRadius: 6 },
  instName: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  instMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  appoIcon: { width: 76, height: 38, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderSubtle, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  appoLogo: { width: 66, height: 30 },
  segment: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radii.pillWide, padding: 4 },
  segItem: { flex: 1, height: 40, borderRadius: radii.pillWide, alignItems: 'center', justifyContent: 'center' },
  segItemOn: { backgroundColor: colors.primary },
  segText: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  segTextOn: { color: colors.onPrimary },
  input: { height: 50, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m, backgroundColor: colors.surface, fontSize: 16, color: colors.textInput },
  info: { flexDirection: 'row', gap: spacing.m, alignItems: 'center', backgroundColor: colors.surfaceSelected, borderRadius: radii.lg, padding: spacing.m, marginTop: spacing.xl },
  infoText: { flex: 1, fontSize: 12, color: colors.textPrimary },
});
