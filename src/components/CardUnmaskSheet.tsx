// components/CardUnmaskSheet.tsx — the old app's "View Card Details" bottom sheet (CardUnmaskBottomSheet +
// CardUnmaskManager), the one that opens from the Home tile, My Cards "View" and the Pay screen's card row.
//
//   masked card + "Transaction Pin" (4 digits, eye) + Cancel / UnMask
//     → decrypt_cms_card_num (clear PAN) → mapp_pin_verify (resp_desc "Approved")
//     → title "Card Details": full number in groups of 4, MM/yy, CVV (cvv2 from the enquiry) + Close
//
// A refusal is shown with the switch's own words (app_corrective_action → app_err_desc → resp_desc →
// "Invalid PIN"), as a toast, and the sheet stays. Nothing from here is persisted.

import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import Icon from './Icon';
import OtpBoxes from './OtpBoxes';
import PrimaryButton from './PrimaryButton';
import CardArt from './CardArt';
import { showToast } from './AppModal';
import { colors, radii, spacing } from '../theme';
import { clearPan, verifyCardPin } from '../services/cards';
import { cardCvv } from '../services/superapp';
import type { CardSummary, CustomerProfile } from '../api/types';

const NAVY = '#0A1E5A';

interface Props {
  visible: boolean;
  profile: CustomerProfile | null | undefined;
  card: CardSummary | null | undefined;
  onClose: () => void;
}

export default function CardUnmaskSheet({ visible, profile, card, onClose }: Props) {
  const { width } = useWindowDimensions();
  const [pin, setPin] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pan, setPan] = useState<string | null>(null);

  // a fresh sheet every time it opens — the PAN never survives a close
  useEffect(() => {
    if (!visible) {
      setPin('');
      setShow(false);
      setBusy(false);
      setPan(null);
    }
  }, [visible]);

  const unmask = async () => {
    if (!card || !profile) return;
    if (pin.length !== 4) {
      showToast('Enter 4 digit PIN');
      return;
    }
    setBusy(true);
    try {
      const clear = await clearPan(profile, card);
      await verifyCardPin(clear, pin);
      setPan(clear);
    } catch (e: any) {
      showToast(e?.message || 'PIN verification failed');
    } finally {
      setBusy(false);
    }
  };

  const cardW = Math.min(width - spacing.xl * 2, 360);
  const unmasked = !!pan;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={busy ? undefined : onClose} />
      <View style={styles.sheet}>
        <View style={styles.grab} />
        <Text style={styles.title}>{unmasked ? 'Card Details' : 'View Card Details'}</Text>

        {card ? (
          <View style={{ alignSelf: 'center', marginTop: spacing.base }}>
            <CardArt card={card} width={cardW} pan={pan} cvv={unmasked ? cardCvv(card) || '***' : null} />
          </View>
        ) : null}

        {unmasked ? (
          <PrimaryButton title="Close" variant="signup" onPress={onClose} style={styles.cta} />
        ) : (
          <>
            <View style={styles.pinHead}>
              <Text style={styles.pinLabel}>Transaction Pin</Text>
              <TouchableOpacity onPress={() => setShow(v => !v)} hitSlop={10} accessibilityRole="button" accessibilityLabel={show ? 'Hide PIN' : 'Show PIN'}>
                <Icon name={show ? 'eyeOff' : 'eye'} size={20} color={NAVY} strokeWidth={1.8} />
              </TouchableOpacity>
            </View>
            <View style={{ alignItems: 'center', marginTop: spacing.s }}>
              <OtpBoxes value={pin} onChange={setPin} length={4} secure={!show} size={52} autoFocus={visible} />
            </View>
            <Text style={styles.hint}>Enter 4 digit PIN</Text>

            <View style={styles.row}>
              <TouchableOpacity style={[styles.btn, styles.ghost]} onPress={onClose} disabled={busy} accessibilityRole="button">
                <Text style={[styles.btnText, { color: NAVY }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.btn, styles.solid, busy && { opacity: 0.6 }]} onPress={unmask} disabled={busy} accessibilityRole="button">
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnText, { color: '#fff' }]}>UnMask</Text>}
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(10,30,90,0.45)' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.m,
    paddingBottom: spacing.huge,
  },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderSubtle, marginBottom: spacing.m },
  title: { fontSize: 17, fontWeight: '800', color: NAVY, textAlign: 'center' },
  pinHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xl },
  pinLabel: { fontSize: 14, fontWeight: '700', color: NAVY },
  hint: { fontSize: 12, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.s },
  row: { flexDirection: 'row', gap: spacing.m, marginTop: spacing.xl },
  btn: { flex: 1, height: 50, borderRadius: radii.cta, alignItems: 'center', justifyContent: 'center' },
  ghost: { backgroundColor: colors.surfaceSelected },
  solid: { backgroundColor: colors.primary },
  btnText: { fontSize: 15, fontWeight: '700' },
  cta: { alignSelf: 'stretch', marginTop: spacing.xl },
});
