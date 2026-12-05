import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  TextStyle,
  ViewStyle,
} from 'react-native';
import { colors, radii } from '../theme';

interface Props {
  title: string;
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
  /**
   * pill    — app-wide CTA (56 / radius 28)
   * primary — auth CTA (54 / radius 27)
   * signup  — Figma signup CTA (52 / radius 12, #0A63F6, disabled #7EA8FF)
   * ghost   — light grey secondary (Cancel)
   */
  variant?: 'primary' | 'pill' | 'signup' | 'ghost';
  style?: ViewStyle;
  /** optional label override (e.g. a custom font on the welcome screens) */
  labelStyle?: TextStyle;
}

export default function PrimaryButton({
  title,
  labelStyle,
  onPress,
  disabled,
  loading,
  variant = 'pill',
  style,
}: Props) {
  const isDisabled = disabled || loading;
  const bg =
    variant === 'ghost'
      ? colors.surfaceCircle
      : variant === 'signup'
      ? isDisabled
        ? colors.primaryDisabled2
        : colors.primaryStrong
      : isDisabled
      ? colors.primaryDisabled
      : colors.primary;
  const fg = variant === 'ghost' ? colors.textInput : colors.onPrimary;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={isDisabled}
      style={[
        styles.base,
        variant === 'pill' ? styles.pill : variant === 'primary' ? styles.primary : styles.signup,
        { backgroundColor: bg },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text style={[styles.label, { color: fg }, labelStyle]}>{title}</Text>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  pill: { height: 56, borderRadius: radii.ctaPill },
  primary: { height: 54, borderRadius: radii.ctaLogin },
  signup: { height: 52, borderRadius: radii.lg },
  label: { fontSize: 16, fontWeight: '600' },
});
