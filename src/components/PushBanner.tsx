// components/PushBanner.tsx — the in-app banner for a push that arrives while the app is open
// (Push Notification API guide, "Best practices": foreground → in-app banner, background → tray).
// Slides down from the top, hides itself after a few seconds, tap opens the push's target.

import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { IconName } from './Icon';
import { shadow } from './ui';
import { colors, radii, spacing } from '../theme';
import type { PushMessage } from '../services/push';

const SHOW_MS = 5000;
const TYPE_ICON: Record<string, IconName> = { badge: 'crown', reward: 'giftFill', payment: 'coinsFill', order: 'truck', streak: 'flameFill' };

export default function PushBanner({ message, onOpen, onDismiss }: { message: PushMessage | null; onOpen: () => void; onDismiss: () => void }) {
  const insets = useSafeAreaInsets();
  const y = useRef(new Animated.Value(-140)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!message) {
      Animated.timing(y, { toValue: -140, duration: 180, useNativeDriver: true }).start();
      return;
    }
    Animated.spring(y, { toValue: 0, useNativeDriver: true, friction: 8 }).start();
    timer.current = setTimeout(onDismiss, SHOW_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [message, y, onDismiss]);

  if (!message) return null;
  const title = message.notification?.title || (message.data?.title as string) || 'AppO';
  const body = message.notification?.body || (message.data?.body as string) || '';
  const type = String(message.data?.type || '').toLowerCase();

  return (
    <Animated.View style={[styles.wrap, { top: insets.top + 8, transform: [{ translateY: y }] }]} pointerEvents="box-none">
      <TouchableOpacity style={[styles.card, shadow.float]} activeOpacity={0.9} onPress={onOpen} accessibilityRole="button">
        <View style={styles.icon}>
          <Icon name={TYPE_ICON[type] || 'bellFill'} size={18} color={colors.primary} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          {body ? <Text style={styles.body} numberOfLines={2}>{body}</Text> : null}
        </View>
        <TouchableOpacity onPress={onDismiss} hitSlop={10} accessibilityLabel="Dismiss">
          <Icon name="close" size={14} color={colors.textSecondary} strokeWidth={2.4} />
        </TouchableOpacity>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, paddingHorizontal: spacing.base, zIndex: 50, elevation: 50 },
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.m, borderWidth: 1, borderColor: '#E4E9F4' },
  icon: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#E8F0FF', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 13.5, fontWeight: '800', color: colors.textPrimary },
  body: { fontSize: 12, color: colors.textSecondary, marginTop: 1, lineHeight: 16 },
});
