// components/market.tsx — small pieces shared by the marketplace screens, in the app's own design
// language (the round header button of the category screens, the cart button with its count, the
// "Pay with" network row and the quantity stepper).

import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon, { IconName } from './Icon';
import { images } from '../assets';
import { brandLogos } from '../assets/home';
import { useAppSelector } from '../store';
import { cartCount } from '../store/cartSlice';
import { colors } from '../theme';

/** kept for the screens: the app's brand blue, Home's navy and the screen background */
export const MP_BLUE = colors.primary;
export const MP_NAVY = '#0A1E5A';
export const MP_TINT = '#F6F7FB';

/** 40 dp round header button — grey on a screen, white over a photo (`onPhoto`) */
export function RoundButton({ icon, onPress, style, color = colors.textInput, size = 20, label, onPhoto }: { icon: IconName; onPress: () => void; style?: ViewStyle; color?: string; size?: number; label?: string; onPhoto?: boolean }) {
  return (
    <TouchableOpacity style={[styles.round, onPhoto && styles.roundPhoto, style]} onPress={onPress} hitSlop={8} accessibilityLabel={label}>
      <Icon name={icon} size={size} color={color} strokeWidth={2} />
    </TouchableOpacity>
  );
}

/** cart icon + item count; opens the cart */
export function CartButton({ style, onPhoto }: { style?: ViewStyle; onPhoto?: boolean }) {
  const navigation = useNavigation<any>();
  const n = useAppSelector(s => cartCount(s.cart));
  return (
    <TouchableOpacity style={[styles.round, onPhoto && styles.roundPhoto, style]} onPress={() => navigation.navigate('Cart')} hitSlop={8} accessibilityLabel="Cart">
      <Icon name="cart" size={20} color={colors.textInput} strokeWidth={2} />
      {n > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{n > 99 ? '99+' : n}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

/** "Pay with  [UnionPay] [VISA] [AppO]" */
export function PayWith({ compact }: { compact?: boolean }) {
  const h = compact ? 12 : 15;
  return (
    <View style={styles.payWith}>
      <Text style={[styles.payWithText, compact && { fontSize: 9 }]}>Pay with</Text>
      <View style={styles.payLogos}>
        <Image source={brandLogos.unionClean} style={{ width: h * 1.55, height: h }} resizeMode="contain" />
        <Image source={brandLogos.visa} style={{ width: h * 2.2, height: h * 0.72 }} resizeMode="contain" />
        <Image source={images.appoEmblem} style={{ width: h + 2, height: h + 2 }} resizeMode="contain" />
      </View>
    </View>
  );
}

/** "−  2  +" — grey minus, brand-blue plus */
export function QtyStepper({ value, onChange, small, max = 99 }: { value: number; onChange: (n: number) => void; small?: boolean; max?: number }) {
  const btn = small ? 28 : 34;
  return (
    <View style={styles.stepper}>
      <TouchableOpacity
        style={[styles.stepBtn, styles.stepMinus, { width: btn, height: btn, borderRadius: btn / 2 }, value <= 1 && { opacity: 0.5 }]}
        onPress={() => onChange(value - 1)}
        disabled={value <= 1}
        accessibilityLabel="Decrease quantity">
        <Icon name="minus" size={small ? 13 : 15} color={colors.textInput} strokeWidth={2.4} />
      </TouchableOpacity>
      <Text style={[styles.stepValue, small && { fontSize: 14, minWidth: 24 }]}>{value}</Text>
      <TouchableOpacity
        style={[styles.stepBtn, styles.stepPlus, { width: btn, height: btn, borderRadius: btn / 2 }, value >= max && { opacity: 0.5 }]}
        onPress={() => onChange(value + 1)}
        disabled={value >= max}
        accessibilityLabel="Increase quantity">
        <Icon name="plus" size={small ? 13 : 15} color={colors.onPrimary} strokeWidth={2.4} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  round: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  roundPhoto: { backgroundColor: 'rgba(255,255,255,0.9)' },
  badge: { position: 'absolute', top: -3, right: -3, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.surface },
  badgeText: { color: colors.onPrimary, fontSize: 9.5, fontWeight: '800' },
  payWith: { gap: 3 },
  payWithText: { fontSize: 10, color: colors.textSecondary, fontWeight: '600' },
  payLogos: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepBtn: { alignItems: 'center', justifyContent: 'center' },
  stepMinus: { backgroundColor: colors.surfaceCircle },
  stepPlus: { backgroundColor: colors.primary },
  stepValue: { fontSize: 16, fontWeight: '700', minWidth: 30, textAlign: 'center', color: colors.textPrimary },
});
