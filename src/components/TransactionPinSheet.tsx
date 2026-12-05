// components/TransactionPinSheet.tsx — the old app's "Setup Transaction Pin" dialog, which is what
// "Activate" means for a Samilgo card (HomeLandingActivity1.showSetupTransactionPinDialog):
//
//   Enter Transaction Pin (4) + Confirm Transaction Pin (4) + eye · "No, Cancel" / "Continue"
//     → decrypt_cms_card_num (clear PAN) → mapp_setpin (ISO 0100 / 940001, fld52 = PIN block)
//     → " PIN created successfully. You can now use it for transactions."
//     → if Home had fallen back to the first card (no server default), mobile_app_set_default_card
//     → mobile_app_cust_enq again (onDone)
//
// Validation words are the old app's: "Please enter transaction pin", "Please confirm transaction pin",
// "Transaction pin mismatch". A refused setpin shows the switch's words ("Transaction PIN setup failed"
// when it gives none) and the sheet stays.

import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from './Icon';
import OtpBoxes from './OtpBoxes';
import { showAlert, showToast } from './AppModal';
import { colors, radii, spacing } from '../theme';
import { clearPan, setCardPin, setDefaultCard } from '../services/cards';
import type { CardSummary, CustomerProfile } from '../api/types';

const NAVY = '#0A1E5A';

interface Props {
  visible: boolean;
  profile: CustomerProfile | null | undefined;
  card: CardSummary | null | undefined;
  /** Home picked this card as a fallback (no server default) — make it the default after the PIN */
  makeDefault?: boolean;
  onClose: () => void;
  /** PIN set (and default updated when asked) — the caller reloads the enquiry */
  onDone: () => void;
}

export default function TransactionPinSheet({ visible, profile, card, makeDefault, onClose, onDone }: Props) {
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setPin('');
      setConfirm('');
      setShow(false);
      setBusy(null);
    }
  }, [visible]);

  const go = async () => {
    if (!card || !profile) return;
    if (pin.length < 4) return showToast('Please enter transaction pin');
    if (confirm.length < 4) return showToast('Please confirm transaction pin');
    if (pin !== confirm) return showToast('Transaction pin mismatch');
    try {
      setBusy('Verifying your card securely...\nPlease wait.');
      const pan = await clearPan(profile, card);
      setBusy('Setting up your transaction PIN securely...\nPlease wait.');
      await setCardPin(profile, card, pan, pin);
      showToast('PIN created successfully. You can now use it for transactions.');
      if (makeDefault) {
        setBusy('Updating your default card...\nPlease wait.');
        await setDefaultCard(profile, card).catch(() => {
          /* the old app only logs this; the PIN is set either way */
        });
      }
      setBusy(null);
      onDone();
    } catch (e: any) {
      setBusy(null);
      // a dialog, not a toast: the switch's words must stay on screen (and be screenshot-able)
      showAlert('Card not activated', e?.message || 'Transaction PIN setup failed');
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={busy ? undefined : onClose}>
      <Pressable style={styles.backdrop} onPress={busy ? undefined : onClose} />
      <View style={styles.center} pointerEvents="box-none">
        <View style={styles.dialog}>
          <View style={styles.head}>
            <Text style={styles.title}>Setup Transaction Pin</Text>
            <TouchableOpacity onPress={() => setShow(v => !v)} hitSlop={10} accessibilityRole="button" accessibilityLabel={show ? 'Hide PIN' : 'Show PIN'}>
              <Icon name={show ? 'eyeOff' : 'eye'} size={20} color={NAVY} strokeWidth={1.8} />
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>Enter Transaction Pin</Text>
          <OtpBoxes value={pin} onChange={setPin} length={4} secure={!show} size={50} autoFocus={visible} />
          <Text style={[styles.label, { marginTop: spacing.lg }]}>Confirm Transaction Pin</Text>
          <OtpBoxes value={confirm} onChange={setConfirm} length={4} secure={!show} size={50} />

          {busy ? (
            <View style={styles.busy}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.busyText}>{busy}</Text>
            </View>
          ) : (
            <View style={styles.row}>
              <TouchableOpacity style={[styles.btn, styles.ghost]} onPress={onClose} accessibilityRole="button">
                <Text style={[styles.btnText, { color: NAVY }]}>No, Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.btn, styles.solid]} onPress={go} accessibilityRole="button">
                <Text style={[styles.btnText, { color: '#fff' }]}>Continue</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(10,30,90,0.45)' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  dialog: { width: '100%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 17, fontWeight: '800', color: NAVY },
  label: { fontSize: 13, fontWeight: '700', color: colors.textSecondary, marginTop: spacing.base, marginBottom: spacing.s },
  row: { flexDirection: 'row', gap: spacing.m, marginTop: spacing.xl },
  btn: { flex: 1, height: 48, borderRadius: radii.cta, alignItems: 'center', justifyContent: 'center' },
  ghost: { backgroundColor: colors.surfaceSelected },
  solid: { backgroundColor: colors.primary },
  btnText: { fontSize: 15, fontWeight: '700' },
  busy: { alignItems: 'center', gap: spacing.s, marginTop: spacing.xl },
  busyText: { fontSize: 12.5, color: colors.textSecondary, textAlign: 'center', lineHeight: 18 },
});
