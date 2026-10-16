// components/AppModal.tsx — the app's own dialog, in place of the OS `Alert.alert`.
//
// Why a drop-in: `showAlert(title, message?, buttons?)` takes **exactly** the arguments
// `Alert.alert` takes, so every existing call site keeps its own callbacks and only the function
// name changes. Buttons use RN's own `{ text, onPress?, style? }` shape.
//
// It is imperative on purpose — `utils/whatsapp.ts` and thunks are not components and still need to
// speak to the customer. `<ModalHost />` is mounted once in `RootNavigator`; anything that calls
// `showAlert()` before the host is mounted is queued and shown when it appears.
//
// Design follows the app's tokens (white card at `radii.xxl`, 16 px gutters, pill CTAs), so it
// matches `ResultSheet` / `ConfirmDialog` in the same design language rather than the OS look.

import React, { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing } from '../theme';

export interface ModalButton {
  text: string;
  onPress?: () => void;
  /** 'cancel' → quiet outline, 'destructive' → red, default → primary blue */
  style?: 'default' | 'cancel' | 'destructive';
}

interface Req {
  title: string;
  message?: string;
  buttons?: ModalButton[];
}

let push: ((r: Req) => void) | null = null;
const queued: Req[] = [];

let pushToast: ((m: string) => void) | null = null;
let queuedToast: string | null = null;

/**
 * A short message that slides up from the bottom and fades away on its own — for things the
 * customer should notice but never has to acknowledge ("Signed in with Mobile PIN", "Copied").
 * Use `showAlert` instead when the message needs a decision or must not be missed.
 */
export function showToast(message: string): void {
  if (pushToast) pushToast(message);
  else queuedToast = message;
}

/**
 * Same call shape as `Alert.alert`:
 *   showAlert('Title')
 *   showAlert('Title', 'Message')
 *   showAlert('Title', 'Message', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: fn }])
 */
export function showAlert(title: string, message?: string, buttons?: ModalButton[]): void {
  const r: Req = { title, message, buttons };
  if (push) push(r);
  else queued.push(r); // host not mounted yet (very early errors) — show it as soon as it is
}

/** Mounted once, near the top of the tree. Renders whatever `showAlert` was last asked to show. */
export function ModalHost() {
  const [req, setReq] = useState<Req | null>(null);
  const pending = useRef<Req[]>([]);

  useEffect(() => {
    push = r => {
      // one at a time: a second request while one is open waits its turn
      setReq(cur => {
        if (cur) {
          pending.current.push(r);
          return cur;
        }
        return r;
      });
    };
    if (queued.length) {
      const first = queued.shift()!;
      pending.current.push(...queued.splice(0));
      setReq(first);
    }
    return () => {
      push = null;
    };
  }, []);

  function close(btn?: ModalButton) {
    setReq(null);
    // let the modal finish dismissing before the callback navigates or opens another dialog
    setTimeout(() => {
      btn?.onPress?.();
      const next = pending.current.shift();
      if (next) setReq(next);
    }, 180);
  }

  if (!req) return <Toast />;

  const buttons: ModalButton[] = req.buttons?.length ? req.buttons : [{ text: 'OK' }];
  // Two buttons sit side by side; three or more stack, so a long label is never clipped.
  const row = buttons.length === 2;
  const onDismiss = () => close(buttons.find(b => b.style === 'cancel') ?? (buttons.length === 1 ? buttons[0] : undefined));

  return (
    <>
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onDismiss}>
      <Pressable style={styles.backdrop} onPress={onDismiss}>
        {/* stop the press from closing when it lands on the card itself */}
        <Pressable style={styles.card} onPress={() => {}}>
          <Text style={styles.title}>{req.title}</Text>
          {req.message ? <Text style={styles.message}>{req.message}</Text> : null}

          <View style={[styles.actions, row ? styles.actionsRow : null]}>
            {buttons.map((b, i) => {
              const cancel = b.style === 'cancel';
              const danger = b.style === 'destructive';
              return (
                <Pressable
                  key={`${b.text}-${i}`}
                  onPress={() => close(b)}
                  style={({ pressed }) => [
                    styles.btn,
                    row ? styles.btnHalf : styles.btnFull,
                    cancel ? styles.btnCancel : danger ? styles.btnDanger : styles.btnPrimary,
                    pressed && styles.btnPressed,
                  ]}>
                  <Text
                    numberOfLines={1}
                    style={[styles.btnText, cancel ? styles.btnTextCancel : styles.btnTextOn]}>
                    {b.text}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
      <Toast />
    </>
  );
}

/** Bottom toast: slides up, waits, fades out. Sits above the tab bar and is never interactive. */
function Toast() {
  const [msg, setMsg] = useState<string | null>(null);
  const anim = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    pushToast = m => setMsg(m);
    if (queuedToast) {
      setMsg(queuedToast);
      queuedToast = null;
    }
    return () => {
      pushToast = null;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    if (!msg) return;
    anim.setValue(0);
    Animated.timing(anim, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    timer.current = setTimeout(() => {
      Animated.timing(anim, { toValue: 0, duration: 260, useNativeDriver: true }).start(({ finished }) => {
        if (finished) setMsg(null);
      });
    }, 3200);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [msg, anim]);

  if (!msg) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.toast,
        { opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] },
      ]}>
      <Text style={styles.toastText}>{msg}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8,20,50,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.surface,
    borderRadius: radii.xxl,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.base,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  message: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: spacing.ms,
  },
  actions: { marginTop: spacing.xl, gap: spacing.ms },
  actionsRow: { flexDirection: 'row' },
  btn: {
    height: 46,
    borderRadius: radii.ctaPill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.base,
  },
  btnFull: { alignSelf: 'stretch' },
  btnHalf: { flex: 1 },
  btnPrimary: { backgroundColor: colors.primary },
  btnDanger: { backgroundColor: colors.error },
  btnCancel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  btnPressed: { opacity: 0.85 },
  btnText: { fontSize: 14, fontWeight: '800' },
  btnTextOn: { color: '#FFFFFF' },
  btnTextCancel: { color: colors.textSecondary },

  toast: {
    position: 'absolute',
    left: spacing.base,
    right: spacing.base,
    bottom: spacing.giant2,
    backgroundColor: 'rgba(10,30,90,0.94)',
    borderRadius: radii.xl,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.m,
  },
  toastText: { color: '#FFFFFF', fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
