import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, spacing } from '../theme';

interface Option {
  label: string;
  value: string;
}

interface Props {
  label?: string;
  options: Option[];
  value: string;
  onChange: (v: string) => void;
}

export default function RadioRow({ label, options, value, onChange }: Props) {
  return (
    <View style={{ marginTop: spacing.base }}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={styles.row}>
        {options.map(o => {
          const sel = o.value === value;
          return (
            <TouchableOpacity key={o.value} style={styles.opt} onPress={() => onChange(o.value)}>
              <View style={[styles.outer, sel && { borderColor: colors.primary }]}>
                {sel && <View style={styles.inner} />}
              </View>
              <Text style={[styles.optLabel, sel && { color: colors.textPrimary }]}>{o.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '600', color: colors.textBlack, marginBottom: 8 },
  row: { flexDirection: 'row', gap: spacing.xxl, flexWrap: 'wrap' },
  opt: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  outer: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.disabledBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  optLabel: { fontSize: 14, color: colors.textSecondary },
});
