// components/TransactionPinPrompt.tsx — the old app's CommonPinDialogFragment ("Paid to {name}"): the
// 4-digit card transaction PIN asked right before money moves. It only collects the digits — there is no
// verify call; the PIN goes into fld52 of the payment request and the switch checks it. Validation word
// is the old one: "Enter valid 4-digit PIN".

import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import OtpBoxes from './OtpBoxes';
import { showToast } from './AppModal';
import { colors, radii, spacing } from '../theme';

const NAVY = '#0A1E5A';

interface Props {
  visible: boolean;
  /** the old heading: "Paid to <receiver name>" */
  title: string;
  onCancel: () => void;
  onConfirm: (pin: string) => void;
}

export default function TransactionPinPrompt({ visible, title, onCancel, onConfirm }: Props) {
  const [pin, setPin] = useState('');
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!visible) {
      setPin('');
      setShow(false);
    }
  }, [visible]);

  const go = () => {
    if (!/^\d{4}$/.test(pin)) {
      showToast('Enter valid 4-digit PIN');
      return;
    }
    onConfirm(pin);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel} />
      <View style={styles.center} pointerEvents="box-none">
        <View style={styles.dialog}>
          <Text style={styles.title} numberOfLines={2}>{title}</Text>
          <Text style={styles.h}>Enter your 4-digit Transaction Pin</Text>
          <Text style={styles.sub}>Please enter your 4-digit Transaction Pin to continue.</Text>
          <View style={{ alignItems: 'center', marginTop: spacing.base }}>
            <OtpBoxes value={pin} onChange={setPin} length={4} secure={!show} size={52} autoFocus={visible} />
          </View>
          <TouchableOpacity onPress={() => setShow(v => !v)} hitSlop={8} style={{ alignSelf: 'center', marginTop: spacing.s }} accessibilityRole="button">
            <Text style={styles.toggle}>{show ? 'Hide PIN' : 'Show PIN'}</Text>
          </TouchableOpacity>
          <View style={styles.row}>
            <TouchableOpacity style={[styles.btn, styles.ghost]} onPress={onCancel} accessibilityRole="button">
              <Text style={[styles.btnText, { color: NAVY }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, styles.solid]} onPress={go} accessibilityRole="button">
              <Text style={[styles.btnText, { color: '#fff' }]}>Continue</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(10,30,90,0.45)' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  dialog: { width: '100%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl },
  title: { fontSize: 13, fontWeight: '700', color: colors.textSecondary, textAlign: 'center' },
  h: { fontSize: 17, fontWeight: '800', color: NAVY, textAlign: 'center', marginTop: spacing.s },
  sub: { fontSize: 12.5, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xs, lineHeight: 18 },
  toggle: { fontSize: 13, fontWeight: '700', color: colors.primary },
  row: { flexDirection: 'row', gap: spacing.m, marginTop: spacing.xl },
  btn: { flex: 1, height: 48, borderRadius: radii.cta, alignItems: 'center', justifyContent: 'center' },
  ghost: { backgroundColor: colors.surfaceSelected },
  solid: { backgroundColor: colors.primary },
  btnText: { fontSize: 15, fontWeight: '700' },
});
