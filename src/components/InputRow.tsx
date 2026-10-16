import React from 'react';
import { StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import { colors, radii, spacing } from '../theme';

interface Props extends TextInputProps {
  label?: string;
  error?: string | null;
  left?: React.ReactNode;
  right?: React.ReactNode;
  height?: number;
}

export default function InputRow({ label, error, left, right, height = 58, style, ...rest }: Props) {
  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View
        style={[
          styles.row,
          { height, borderColor: error ? colors.error : colors.borderAlt },
        ]}>
        {left}
        <TextInput
          placeholderTextColor={colors.textHint}
          style={[styles.input, style]}
          {...rest}
        />
        {right}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.base },
  label: { fontSize: 13, fontWeight: '600', color: colors.textBlack, marginBottom: 7 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.m,
    backgroundColor: colors.surface,
    gap: spacing.ms,
  },
  input: { flex: 1, fontSize: 15, color: colors.textInput, padding: 0 },
  error: { color: colors.error, fontSize: 12, marginTop: 4 },
});
