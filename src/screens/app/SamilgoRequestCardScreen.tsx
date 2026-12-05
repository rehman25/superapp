// screens/app/SamilgoRequestCardScreen.tsx — the live old app's "Request a card" (Profile → REQUEST_CARD → zaku
// AddOnCardFragment): a new virtual wallet card, for a Samilgo (Mobile PIN) session, on production Samilgo.
// User 2026-10-07: *"… add wallet"*.
//
// Old screen, kept as-is in structure: the default card (back art · masked number · expiry · CVV *** · Available
// Balance · PreAuth Balance · "Card Status : Active" · View) → "Virtual Card" picker (mobile_app_card_product_type,
// only bin 62296496… products, that BIN first) → Submit → "A fee of $X will be charged to request a new card."
// (addon_card_fee_amount) → Proceed → decrypt_cms_card_num of the default card → 4-digit PIN ("Paid to Stuffers
// SA", the old heading) → mobile_app_handle_cms_card_data_addon {inst_id, cust_id, product_id, subproduct_id,
// card_num, pin_block} → "Card added Successfully" → My Cards (enquiry refreshed).
// The old screen also draws a "Physical card" radio that can never be completed (no physical product is ever
// loaded there) — it is left out. Styled in the app's own tokens.

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import WalletCard from '../../components/WalletCard';
import CardUnmaskSheet from '../../components/CardUnmaskSheet';
import TransactionPinPrompt from '../../components/TransactionPinPrompt';
import { shadow } from '../../components/ui';
import { showAlert, showToast } from '../../components/AppModal';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { loadSemProfile } from '../../store/authSlice';
import { clearPan } from '../../services/cards';
import { CardProduct, requestWalletCard, walletProducts } from '../../services/linkCard';
import { defaultCard, isDefaultCard, isInactive } from '../../services/superapp';
import type { AppStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AppStackParamList, 'RequestWallet'>;

const NAVY = '#0A1E5A';

export default function SamilgoRequestCardScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const profile = useAppSelector(s => s.auth.profile);
  const card = defaultCard(profile);

  const [products, setProducts] = useState<CardProduct[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [product, setProduct] = useState<CardProduct | null>(null);
  const [pickOpen, setPickOpen] = useState(false);
  const [feeOpen, setFeeOpen] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [pan, setPan] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadErr(null);
    try {
      setProducts(await walletProducts());
    } catch (e: any) {
      setLoadErr(e?.message || 'Card products could not be loaded.');
      setProducts([]);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submit = () => {
    if (!product) {
      showAlert('Error', 'Please Select Virtual Card');
      return;
    }
    if (!card) {
      showAlert('Error', 'Default card not found');
      return;
    }
    // the fee is paid from the default card and checked with its transaction PIN: an Inactive card has no PIN yet,
    // so the switch would refuse the request. Say so before the fee / PIN steps.
    if (isInactive(card)) {
      showAlert('Card Inactive', 'Your default card is inactive. Please activate it (set its transaction PIN) from Home or My Cards, then request a new card.');
      return;
    }
    setFeeOpen(true);
  };

  const proceed = async () => {
    setFeeOpen(false);
    if (!profile || !card) return;
    setBusy('Please wait...');
    try {
      setPan(await clearPan(profile, card));
      setPinOpen(true);
    } catch (e: any) {
      showAlert('Error', e?.message || 'The card details could not be prepared.');
    } finally {
      setBusy(null);
    }
  };

  const request = async (pin: string) => {
    setPinOpen(false);
    if (!profile || !product || !pan) return;
    setBusy('Please wait...');
    try {
      await requestWalletCard({ profile, product, pan, pin });
      showToast('Card added Successfully');
      dispatch(loadSemProfile());
      navigation.replace('Cards');
    } catch (e: any) {
      showAlert('Error', e?.message || 'The card could not be requested.');
    } finally {
      setBusy(null);
    }
  };

  const fee = Number(product?.addon_card_fee_amount || 0);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>Request a card</Text>
        <View style={{ width: 42 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={styles.section}>Paid from</Text>
        {card ? (
          <WalletCard card={card} compact isDefault={isDefaultCard(profile, card)} onPress={() => setViewOpen(true)} />
        ) : (
          <View style={[styles.card, shadow.card]}>
            <Text style={styles.sub}>Default card not found</Text>
          </View>
        )}

        <Text style={styles.section}>Virtual Card</Text>
        <TouchableOpacity style={[styles.picker, shadow.card]} onPress={() => setPickOpen(true)} disabled={!products?.length} accessibilityRole="button">
          <Icon name="wallet" size={20} color={colors.primary} />
          <Text style={[styles.pickerText, !product && { color: colors.textHint }]} numberOfLines={1}>
            {product?.subproduct_name || product?.product_name || (products === null ? 'Loading…' : 'Please Select Virtual Card')}
          </Text>
          {products === null ? <ActivityIndicator color={colors.primary} /> : <Icon name="chevronDown" size={16} color={colors.textSecondary} />}
        </TouchableOpacity>
        {loadErr ? (
          <TouchableOpacity onPress={load} accessibilityRole="button">
            <Text style={styles.err}>{loadErr} Tap to retry.</Text>
          </TouchableOpacity>
        ) : products && products.length === 0 ? (
          <Text style={styles.sub}>No virtual card is available to request right now.</Text>
        ) : null}

        <PrimaryButton title="Submit" variant="signup" disabled={!!busy} onPress={submit} style={{ marginTop: spacing.xl }} />
      </ScrollView>

      {/* old ProductDialog: "Please Select Virtual Card" */}
      <Modal visible={pickOpen} transparent animationType="fade" onRequestClose={() => setPickOpen(false)}>
        <View style={styles.dim}>
          <View style={styles.dialog}>
            <Text style={styles.dTitle}>Please Select Virtual Card</Text>
            <ScrollView style={{ maxHeight: 360, marginTop: spacing.m }}>
              {(products || []).map(p => {
                const sel = p === product;
                return (
                  <TouchableOpacity
                    key={`${p.product_id}-${p.subproduct_id}`}
                    style={[styles.row, sel && styles.rowOn]}
                    onPress={() => {
                      setProduct(p);
                      setPickOpen(false);
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: sel }}>
                    <View style={[styles.radio, sel && styles.radioOn]}>{sel ? <View style={styles.radioDot} /> : null}</View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{p.subproduct_name || p.product_name}</Text>
                      {p.addon_card_fee_amount ? <Text style={styles.sub}>Fee ${Number(p.addon_card_fee_amount).toFixed(2)}</Text> : null}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TouchableOpacity style={[styles.btn, styles.ghost, { marginTop: spacing.base }]} onPress={() => setPickOpen(false)}>
              <Text style={[styles.btnText, { color: NAVY }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* old dialog_card_fee */}
      <Modal visible={feeOpen} transparent animationType="fade" onRequestClose={() => setFeeOpen(false)}>
        <View style={styles.dim}>
          <View style={styles.dialog}>
            <Text style={styles.dTitle}>Request a card</Text>
            <Text style={styles.feeText}>
              A fee of <Text style={styles.fee}>${fee.toFixed(2)}</Text> will be charged to request a new card.
            </Text>
            <View style={styles.btnRow}>
              <TouchableOpacity style={[styles.btn, styles.ghost]} onPress={() => setFeeOpen(false)}>
                <Text style={[styles.btnText, { color: NAVY }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.btn, styles.solid]} onPress={proceed}>
                <Text style={[styles.btnText, { color: '#fff' }]}>Proceed</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <TransactionPinPrompt visible={pinOpen} title="Paid to Stuffers SA" onCancel={() => setPinOpen(false)} onConfirm={request} />
      <CardUnmaskSheet visible={viewOpen} profile={profile} card={card} onClose={() => setViewOpen(false)} />

      <Modal visible={!!busy} transparent animationType="fade">
        <View style={styles.dim}>
          <View style={[styles.dialog, { alignItems: 'center' }]}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.sub}>{busy}</Text>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, paddingHorizontal: spacing.base },
  barTitle: { fontSize: 16, fontWeight: '800', color: colors.textBlack },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  section: { fontSize: 12.5, fontWeight: '700', color: colors.textSecondary, marginTop: spacing.base, marginBottom: spacing.s },
  card: { backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl },
  picker: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, height: 56, borderRadius: radii.xl, backgroundColor: colors.surface, paddingHorizontal: spacing.base },
  pickerText: { flex: 1, fontSize: 15, fontWeight: '700', color: NAVY },
  sub: { fontSize: 12.5, color: colors.textSecondary, marginTop: spacing.s, textAlign: 'center' },
  err: { fontSize: 12.5, color: colors.error, marginTop: spacing.s, textAlign: 'center' },
  dim: { flex: 1, backgroundColor: 'rgba(10,30,90,0.45)', alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  dialog: { width: '100%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl },
  dTitle: { fontSize: 17, fontWeight: '800', color: NAVY, textAlign: 'center' },
  feeText: { fontSize: 14, color: colors.textPrimary, textAlign: 'center', marginTop: spacing.m, lineHeight: 20 },
  fee: { color: colors.error, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m, paddingHorizontal: spacing.s, borderRadius: radii.lg },
  rowOn: { backgroundColor: colors.surfaceSelected },
  rowTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.borderSubtle, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: colors.primary },
  btnRow: { flexDirection: 'row', gap: spacing.m, marginTop: spacing.xl },
  btn: { flex: 1, height: 48, borderRadius: radii.cta, alignItems: 'center', justifyContent: 'center' },
  ghost: { backgroundColor: colors.surfaceSelected },
  solid: { backgroundColor: colors.primary },
  btnText: { fontSize: 15, fontWeight: '700' },
});
