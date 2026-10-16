// components/CurrencyFlag.tsx — round country flag for a currency code (PEN → Peru …).
// Falls back to `fallback` (or nothing) for currencies the flag pack doesn't cover.

import React from 'react';
import { Image, StyleSheet, View, ViewStyle } from 'react-native';
import { currencyFlag } from '../data/currencyFlags';

export default function CurrencyFlag({
  currency,
  size = 20,
  fallback,
  style,
}: {
  currency?: string | null;
  size?: number;
  fallback?: React.ReactNode;
  style?: ViewStyle;
}) {
  const src = currencyFlag(currency);
  if (!src) return <>{fallback ?? null}</>;
  return (
    <View style={[styles.wrap, { width: size, height: size, borderRadius: size / 2 }, style]}>
      <Image source={src} style={styles.img} resizeMode="cover" />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden', backgroundColor: '#EEF2F8', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(11,31,75,0.12)' },
  img: { width: '100%', height: '100%' },
});
