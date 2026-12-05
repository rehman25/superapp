// components/LangChip.tsx — top-right language chip (Figma signup frames: globe + "English"). Tapping it opens the
// language sheet (English / Español), like the old app's chip on its welcome and sign-in screens.

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import Icon from './Icon';
import LocaleSheet from './LocaleSheet';
import { colors, radii, spacing } from '../theme';
import { langLabel, useLang } from '../i18n';

export default function LangChip({ light }: { light?: boolean }) {
  const lang = useLang();
  const [open, setOpen] = useState(false);
  return (
    <>
      <TouchableOpacity
        style={[styles.chip, light && styles.light]}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Change language">
        <Icon name="globe" size={14} color={colors.textInput} strokeWidth={1.6} />
        <Text style={styles.text}>{langLabel(lang)}</Text>
        <Icon name="chevronDown" size={12} color={colors.textInput} />
      </TouchableOpacity>
      <LocaleSheet visible={open} onClose={() => setOpen(false)} />
    </>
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
  light: { height: 34, backgroundColor: colors.onPrimary, borderColor: colors.onPrimary },
  text: { fontSize: 12, color: colors.textInput, fontWeight: '500' },
});
