// components/LocaleSheet.tsx — language (English / Español) and, on Home, the country. Opened by the language chip
// on the welcome / sign-in screens and by Home's top-right country chip.

import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from './Icon';
import CountryPicker, { Flag } from './CountryPicker';
import { colors, radii, spacing } from '../theme';
import { LANGUAGES, setLang, useLang, useT } from '../i18n';
import { isManualCountry, pickCountry, resetToDetectedCountry, useCountry } from '../i18n/country';
import type { Country } from '../data/countries';

const NAVY = '#0A1E5A';

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Home: also choose the country */
  withCountry?: boolean;
  /** the signed-in number's dial code — the last fallback for "Use my location" */
  phoneCc?: string;
  /** after the customer picked a country (Home also moves AppO Social to it) */
  onCountry?: (c: Country) => void;
}

export default function LocaleSheet({ visible, onClose, withCountry, phoneCc, onCountry }: Props) {
  const t = useT();
  const lang = useLang();
  const country = useCountry();
  const [picker, setPicker] = useState(false);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.grip} />
        {withCountry ? (
          <>
            <Text style={styles.head}>{t('Country')}</Text>
            <TouchableOpacity style={styles.row} onPress={() => setPicker(true)} accessibilityRole="button">
              <Flag country={country} size={28} />
              <Text style={styles.rowText}>{country.name}</Text>
              <Icon name="chevron" size={16} color={colors.textIconGrey} />
            </TouchableOpacity>
            {isManualCountry() ? (
              <TouchableOpacity
                onPress={async () => onCountry?.(await resetToDetectedCountry(phoneCc))}
                hitSlop={8}
                accessibilityRole="button">
                <Text style={styles.link}>{t('Use my location')}</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.note}>{t('Detected from your mobile network')}</Text>
            )}
          </>
        ) : null}

        <Text style={[styles.head, withCountry && { marginTop: spacing.xl }]}>{t('Language')}</Text>
        {LANGUAGES.map(l => {
          const on = l.code === lang;
          return (
            <TouchableOpacity
              key={l.code}
              style={[styles.row, on && styles.rowOn]}
              onPress={() => {
                setLang(l.code);
                onClose();
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}>
              <Icon name="globe" size={20} color={on ? colors.primary : colors.textIconGrey} strokeWidth={1.7} />
              <Text style={[styles.rowText, on && { color: colors.primary }]}>{l.label}</Text>
              {on ? <Icon name="check" size={18} color={colors.primary} strokeWidth={2.2} /> : null}
            </TouchableOpacity>
          );
        })}
      </View>

      <CountryPicker
        visible={picker}
        selected={country.code}
        onSelect={c => {
          pickCountry(c);
          onCountry?.(c);
          setPicker(false);
        }}
        onClose={() => setPicker(false)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(10,30,90,0.45)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
    padding: spacing.xl,
    paddingBottom: spacing.giant,
  },
  grip: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderChip, marginBottom: spacing.base },
  head: { fontSize: 13, fontWeight: '800', color: NAVY, marginBottom: spacing.s, textTransform: 'uppercase', letterSpacing: 0.4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    height: 54,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.base,
    marginTop: spacing.s,
  },
  rowOn: { borderColor: colors.primary, backgroundColor: colors.surfaceSelected },
  rowText: { flex: 1, fontSize: 15, fontWeight: '700', color: NAVY },
  link: { fontSize: 13, fontWeight: '700', color: colors.primary, marginTop: spacing.s },
  note: { fontSize: 12, color: colors.textSecondary, marginTop: spacing.s },
});
