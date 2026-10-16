// components/StepUpSheet.tsx — the shared "enter the 6-digit code" step before money moves
// (Transfer step 4 in the Transaction Flows guide; Screen 4 of the Visa Direct UI spec). Opens,
// picks the channel and sends the SMS itself; calls onVerified only after the code checks out.

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import OtpBoxes from './OtpBoxes';
import PrimaryButton from './PrimaryButton';
import { colors, radii, spacing } from '../theme';
import { beginStepUp, StepUp, verifyStepUp } from '../services/stepUp';

interface Props {
  visible: boolean;
  phone?: string | null;
  title?: string;
  amount?: string;
  /** Override the channel — e.g. Transfer uses BaaS `/advanced-banking/transfer/request-otp` +
   *  `/confirm` rather than the generic 2FA / SMS step-up. `send` returns the hint to show. */
  send?: () => Promise<string>;
  verify?: (code: string) => Promise<void>;
  onVerified: () => void;
  onCancel: () => void;
}

export default function StepUpSheet({ visible, phone, title = 'Confirm with a code', amount, send, verify, onVerified, onCancel }: Props) {
  const [state, setState] = useState<StepUp | null>(null);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);

  const start = useCallback(async () => {
    setSending(true);
    setErr('');
    setCode('');
    try {
      if (send) {
        const hint = await send().catch((e: any) => `We could not send the code: ${e?.message || 'please try again.'}`);
        setState({ mode: 'sms', sent: true, hint });
      } else {
        setState(await beginStepUp(phone));
      }
    } finally {
      setSending(false);
    }
  }, [phone, send]);

  useEffect(() => {
    if (!visible) {
      setState(null);
      setCode('');
      setErr('');
      return;
    }
    start();
  }, [visible, start]);

  async function submit() {
    if (!state) return;
    setBusy(true);
    setErr('');
    try {
      if (verify) await verify(code);
      else await verifyStepUp(state, code);
      onVerified();
    } catch (e: any) {
      setErr(e?.message || 'Incorrect code.');
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={onCancel} />
      <View style={styles.sheet}>
        <Text style={styles.title}>{title}</Text>
        {amount ? <Text style={styles.amount}>{amount}</Text> : null}
        {sending ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.hint}>Sending your code…</Text>
          </View>
        ) : (
          <>
            <Text style={styles.hint}>{state?.hint || ''}</Text>
            <View style={styles.boxes}>
              <OtpBoxes value={code} onChange={setCode} autoFocus error={!!err} />
            </View>
            {err ? <Text style={styles.err}>{err}</Text> : null}
            {state?.mode === 'sms' ? (
              <TouchableOpacity onPress={start} hitSlop={8} style={{ alignSelf: 'center', marginTop: spacing.m }}>
                <Text style={styles.resend}>Resend code</Text>
              </TouchableOpacity>
            ) : null}
            <PrimaryButton
              title="Confirm"
              variant="signup"
              loading={busy}
              disabled={code.length < 6}
              onPress={submit}
              style={{ marginTop: spacing.xl }}
            />
            <PrimaryButton title="Cancel" variant="ghost" onPress={onCancel} style={{ marginTop: spacing.s }} />
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, padding: spacing.xl, paddingBottom: spacing.giant },
  title: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  amount: { fontSize: 26, fontWeight: '700', color: colors.textBlack, marginTop: spacing.xs },
  hint: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.s },
  boxes: { alignItems: 'center', marginTop: spacing.xl },
  err: { color: colors.error, fontSize: 12.5, textAlign: 'center', marginTop: spacing.m },
  resend: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  loading: { alignItems: 'center', gap: spacing.m, paddingVertical: spacing.giant },
});
