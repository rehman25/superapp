// components/BackButton.tsx — the one back arrow every pushed screen uses (2026-10-06, user: "sary screen per back
// jane ka arrow laga achaa sa"). A 42 dp white disc with a hairline border and the app's soft card shadow, holding
// a proper arrow (shaft + head, `Icon 'back'`) in navy. `onPhoto` keeps it readable over a hero image, `dark` over
// a dark/camera background. Without `onPress` it goes back, or to Home when there is nothing to go back to.

import React from 'react';
import { StyleProp, StyleSheet, TouchableOpacity, ViewStyle } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from './Icon';
import { colors } from '../theme';

const NAVY = '#0A1E5A';

interface Props {
  onPress?: () => void;
  /** over a photo: slightly translucent white */
  onPhoto?: boolean;
  /** over a dark surface (camera, navy headers): glass disc, white arrow */
  dark?: boolean;
  style?: StyleProp<ViewStyle>;
  /** on a bottom tab (Profile, Pay, VAS, Lifestyle): always back to the Home tab */
  home?: boolean;
}

export default function BackButton({ onPress, onPhoto, dark, style, home }: Props) {
  const navigation = useNavigation<any>();
  const goBack = () => {
    if (home) navigation.navigate('Tabs', { screen: 'Home' });
    else if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('Tabs', { screen: 'Home' });
  };
  return (
    <TouchableOpacity
      style={[styles.btn, onPhoto && styles.photo, dark && styles.dark, style]}
      onPress={onPress || goBack}
      hitSlop={10}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel="Back">
      <Icon name="back" size={20} color={dark ? '#FFFFFF' : NAVY} strokeWidth={2.3} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E3E8F2',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0B1F4B',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  photo: { backgroundColor: 'rgba(255,255,255,0.94)', borderColor: 'transparent' },
  dark: { backgroundColor: 'rgba(255,255,255,0.18)', borderColor: 'rgba(255,255,255,0.28)', elevation: 0, shadowOpacity: 0 },
});
