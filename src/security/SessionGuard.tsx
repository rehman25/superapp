// security/SessionGuard.tsx — the portal's security requirement, on the phone:
//   • 5-minute session timeout (auto-logout on inactivity)
//   • warning at 4 minutes ("Session expiring — Stay logged in")
//   • after logout the back button shows the login page, not a cached account
//     (logout resets the auth slice, so RootNavigator swaps in AuthNavigator — nothing cached)
// The portal tracks click/keypress/mousemove/scroll; on a phone the equivalent is any touch, so the
// wrapper claims the responder *capture* phase without consuming the touch (it always returns
// false) and every tap/scroll/keystroke anywhere in the tree resets the clock. Time spent in the
// background counts as idle: the deadline is a wall-clock timestamp, re-checked on resume.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, Modal, StyleSheet, Text, View } from 'react-native';
import * as idle from './idle';
import PrimaryButton from '../components/PrimaryButton';
import { colors, radii, spacing } from '../theme';
import { useAppDispatch } from '../store';
import { logout } from '../store/authSlice';

export const IDLE_LIMIT_MS = 5 * 60 * 1000; // auto-logout
export const IDLE_WARN_MS = 4 * 60 * 1000; // "Session expiring"

export default function SessionGuard({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const dispatch = useAppDispatch();
  const [warning, setWarning] = useState(false);
  const lastActivity = useRef(Date.now());
  // the warning modal's own countdown, so the customer can see how long is left
  const [left, setLeft] = useState(Math.round((IDLE_LIMIT_MS - IDLE_WARN_MS) / 1000));

  const endSession = useCallback(() => {
    setWarning(false);
    dispatch(logout());
  }, [dispatch]);

  /** Restart the clock from now. Ignored while the warning is up — there, only "Stay logged in"
   *  counts, otherwise dismissing it by tapping anywhere would silently extend the session. */
  const bump = useCallback(() => {
    if (!enabled || warning) return;
    lastActivity.current = Date.now();
    idle.touch();
  }, [enabled, warning]);

  // One wall-clock tick drives both the warning and the logout. A pair of setTimeouts drifts badly
  // on a throttled device — measured ~45 s late on an A04e, which shrank the 60 s warning window to
  // 15 s — so the deadline is always recomputed from `lastActivity` instead of trusted to fire.
  useEffect(() => {
    if (!enabled) {
      setWarning(false);
      return;
    }
    lastActivity.current = Date.now();
    idle.touch();
    setWarning(false);
    const id = setInterval(() => {
      const idle = Date.now() - lastActivity.current;
      if (idle >= IDLE_LIMIT_MS) {
        endSession();
        return;
      }
      setLeft(Math.max(0, Math.ceil((IDLE_LIMIT_MS - idle) / 1000)));
      setWarning(idle >= IDLE_WARN_MS);
    }, 1000);
    return () => clearInterval(id);
  }, [enabled, endSession]);

  // The soft keyboard is its own window, so the portal's "keypress" activity never reaches the
  // responder capture below — typing alone would not hold the session open. Showing or hiding the
  // keyboard is the only part of a typing session React Native lets us see, so bump on both.
  useEffect(() => {
    if (!enabled) return;
    const subs = [
      Keyboard.addListener('keyboardDidShow', bump),
      Keyboard.addListener('keyboardDidHide', bump),
    ];
    return () => subs.forEach(s => s.remove());
  }, [enabled, bump]);

  // time spent in the background counts as idle — re-check the wall clock straight away on resume
  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener('change', s => {
      if (s !== 'active') return;
      const idle = Date.now() - lastActivity.current;
      if (idle >= IDLE_LIMIT_MS) endSession();
      else if (idle >= IDLE_WARN_MS) {
        setLeft(Math.max(1, Math.ceil((IDLE_LIMIT_MS - idle) / 1000)));
        setWarning(true);
      }
    });
    return () => sub.remove();
  }, [enabled, endSession]);

  const stayLoggedIn = useCallback(() => {
    lastActivity.current = Date.now();
    idle.touch();
    setLeft(Math.round((IDLE_LIMIT_MS - IDLE_WARN_MS) / 1000));
    setWarning(false);
  }, []);

  return (
    <View style={styles.fill} onStartShouldSetResponderCapture={() => { bump(); return false; }}>
      {children}
      <Modal visible={enabled && warning} transparent animationType="fade" onRequestClose={stayLoggedIn}>
        <View style={styles.scrim}>
          <View style={styles.sheet}>
            <Text style={styles.title}>Session expiring</Text>
            <Text style={styles.body}>
              You have been inactive for a while. For your security you will be signed out in{' '}
              <Text style={styles.count}>{left}s</Text>.
            </Text>
            <PrimaryButton title="Stay logged in" variant="signup" onPress={stayLoggedIn} style={{ marginTop: spacing.xl }} />
            <PrimaryButton title="Log out now" variant="ghost" onPress={endSession} style={{ marginTop: spacing.s }} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrim: { flex: 1, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  sheet: { width: '100%', backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl },
  title: { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  body: { fontSize: 14, color: colors.textSecondary, marginTop: spacing.s, lineHeight: 20 },
  count: { color: colors.error, fontWeight: '700' },
});
