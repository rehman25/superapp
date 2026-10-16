// components/CountryPicker.tsx — "Select Country or Region" sheet (reference hbb20 CCP dialog).

import React, { useMemo, useState } from 'react';
import {
  FlatList, Image, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from './Icon';
import { flags } from '../assets/flags';
import { COUNTRIES, Country } from '../data/countries';
import { colors, radii, spacing } from '../theme';

interface Props {
  visible: boolean;
  selected?: string; // ISO-2
  onSelect: (c: Country) => void;
  onClose: () => void;
}

export function Flag({ country, size = 26 }: { country?: Country; size?: number }) {
  const src = country ? flags[country.flag] : undefined;
  if (!src) return <View style={{ width: size, height: (size * 18) / 26, borderRadius: 3, backgroundColor: colors.borderChip }} />;
  return <Image source={src} style={{ width: size, height: (size * 18) / 26, borderRadius: 3 }} resizeMode="cover" />;
}

export default function CountryPicker({ visible, selected, onSelect, onClose }: Props) {
  const [q, setQ] = useState('');
  const data = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return COUNTRIES;
    return COUNTRIES.filter(
      c => c.name.toLowerCase().includes(s) || c.dial.startsWith(s.replace('+', '')) || c.code.toLowerCase() === s,
    );
  }, [q]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.close} hitSlop={12}>
            <Icon name="close" size={18} color={colors.textInput} />
          </TouchableOpacity>
          <Text style={styles.title}>Select Country or Region</Text>
          <View style={{ width: 32 }} />
        </View>
        <View style={styles.search}>
          <Icon name="search" size={18} color={colors.textIconGrey} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search"
            placeholderTextColor={colors.textHint}
            style={styles.searchInput}
            autoCorrect={false}
          />
        </View>
        <FlatList
          data={data}
          keyExtractor={c => c.code}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={30}
          renderItem={({ item }) => {
            const sel = item.code === selected;
            return (
              <TouchableOpacity style={styles.row} onPress={() => onSelect(item)}>
                <Flag country={item} />
                <Text style={[styles.name, sel && { color: colors.primary, fontWeight: '600' }]}>{item.name}</Text>
                <Text style={styles.dial}>+{item.dial}</Text>
              </TouchableOpacity>
            );
          }}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.base, height: 52 },
  close: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginHorizontal: spacing.base, marginBottom: spacing.s, height: 44, borderRadius: radii.lg, backgroundColor: colors.surfaceMuted, paddingHorizontal: spacing.m },
  searchInput: { flex: 1, fontSize: 15, color: colors.textInput, padding: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingHorizontal: spacing.base, height: 52 },
  name: { flex: 1, fontSize: 15, color: colors.textInput },
  dial: { fontSize: 14, color: colors.textSecondary },
  sep: { height: 1, backgroundColor: colors.borderSubtle, marginLeft: 54 },
});
