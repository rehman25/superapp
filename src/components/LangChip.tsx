// components/LangChip.tsx — top-right language chip (Figma signup frames: globe + "English").

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from './Icon';
import { colors, radii, spacing } from '../theme';

export default function LangChip({ label = 'English' }: { label?: string }) {
  return (
    <View style={styles.chip}>
      <Icon name="globe" size={14} color={colors.textInput} strokeWidth={1.6} />
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    height: 32,
    paddingHorizontal: spacing.m,
    borderRadius: radii.chip,
    backgroundColor: colors.surfaceChip,
    borderWidth: 1,
    borderColor: colors.borderChip,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  text: { fontSize: 12, color: colors.textInput, fontWeight: '500' },
});
