// components/ui.tsx — shared polish for every screen: elevated cards, press-scale tiles,
// section headers, skeleton placeholders and empty states. Pure presentation — no data logic.

import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import Icon, { IconName } from './Icon';
import { colors, radii, spacing } from '../theme';

/** Soft elevation used by cards, tiles and rows (iOS shadow + Android elevation). */
export const shadow = {
  card: {
    shadowColor: '#0B1F4B',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  } as ViewStyle,
  float: {
    shadowColor: '#0B1F4B',
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  } as ViewStyle,
};

/** Pastel tints for action tiles, cycled by index so a grid looks lively but coherent. */
export const TINTS: { bg: string; fg: string }[] = [
  { bg: '#E8F0FF', fg: '#0062FF' },
  { bg: '#E6F8EE', fg: '#16A34A' },
  { bg: '#FFF3E0', fg: '#EA8A00' },
  { bg: '#F1E9FF', fg: '#7C3AED' },
  { bg: '#FFE9EC', fg: '#E11D48' },
  { bg: '#E0F7FA', fg: '#0891B2' },
];

export function tint(i: number) {
  return TINTS[i % TINTS.length];
}

/** Tap feedback: the child scales down a touch while pressed. Layout (width / flex) is taken
 *  by the Pressable so grid tiles keep their size; the visual style scales inside. */
export function PressableScale({
  onPress,
  style,
  children,
  disabled,
}: {
  onPress?: () => void;
  style?: ViewStyle | ViewStyle[];
  children: React.ReactNode;
  disabled?: boolean;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 4 }).start();
  const flat = (StyleSheet.flatten(style) || {}) as ViewStyle;
  const { width, maxWidth, minWidth, flex, flexGrow, flexShrink, alignSelf, marginBottom, marginTop, marginLeft, marginRight, ...visual } = flat;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      onPressIn={() => to(0.96)}
      onPressOut={() => to(1)}
      style={{ width, maxWidth, minWidth, flex, flexGrow, flexShrink, alignSelf, marginBottom, marginTop, marginLeft, marginRight }}>
      <Animated.View style={[visual, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

export function SectionHeader({ title, action, onAction, style }: { title: string; action?: string; onAction?: () => void; style?: ViewStyle }) {
  return (
    <View style={[styles.sectionHead, style]}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action ? (
        <TouchableOpacity onPress={onAction} hitSlop={8}>
          <Text style={styles.sectionAction}>{action}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/** Pulsing placeholder block shown while a list is still loading. */
export function Skeleton({ width = '100%', height = 16, radius = radii.sm, style }: { width?: number | string; height?: number; radius?: number; style?: ViewStyle }) {
  const opacity = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <Animated.View style={[{ width: width as any, height, borderRadius: radius, backgroundColor: '#E6EAF2', opacity }, style]} />;
}

export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <View style={{ gap: spacing.s }}>
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} style={[styles.skelRow, shadow.card]}>
          <Skeleton width={38} height={38} radius={19} />
          <View style={{ flex: 1, gap: 6 }}>
            <Skeleton width="60%" height={13} />
            <Skeleton width="35%" height={10} />
          </View>
          <Skeleton width={64} height={14} />
        </View>
      ))}
    </View>
  );
}

export function EmptyState({ icon = 'statement', title, sub }: { icon?: IconName; title: string; sub?: string }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon name={icon} size={26} color={colors.primary} strokeWidth={1.6} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {sub ? <Text style={styles.emptySub}>{sub}</Text> : null}
    </View>
  );
}

/** Small status chip (Active / Pending / Frozen …). */
export function Chip({ label, tone = 'neutral' }: { label: string; tone?: 'success' | 'warning' | 'danger' | 'neutral' | 'primary' }) {
  const map = {
    success: { bg: '#E6F8EE', fg: colors.success },
    warning: { bg: '#FFF3E0', fg: '#EA8A00' },
    danger: { bg: '#FFE9EC', fg: colors.error },
    neutral: { bg: '#EEF1F6', fg: colors.textSecondary },
    primary: { bg: '#E8F0FF', fg: colors.primary },
  }[tone];
  return (
    <View style={[styles.chip, { backgroundColor: map.bg }]}>
      <Text style={[styles.chipText, { color: map.fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.xxl, marginBottom: spacing.m },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, letterSpacing: -0.2 },
  sectionAction: { fontSize: 13, color: colors.primary, fontWeight: '600' },
  skelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.m },
  empty: { alignItems: 'center', paddingVertical: spacing.xxl, gap: 6 },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#E8F0FF', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  emptySub: { fontSize: 12, color: colors.textSecondary, textAlign: 'center', maxWidth: 260 },
  chip: { borderRadius: radii.chip, paddingHorizontal: 9, paddingVertical: 3, alignSelf: 'flex-start' },
  chipText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.3 },
});
