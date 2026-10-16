// components/Avatar.tsx — the customer's profile picture.
//
// A Samilgo (Mobile PIN) session shows the customer's own KYC selfie, like the old app's profile
// (services/profilePhoto.ts). Without one — a BaaS session, no KYC session id, or the image failing to
// load — a plain person icon, like the old app's my_profile (the bundled stock photo was a stranger's face).

import React, { useState } from 'react';
import { Image, StyleSheet, View, ViewStyle } from 'react-native';
import { colors } from '../theme';
import Icon from './Icon';
import { useProfilePhoto } from '../services/profilePhoto';

export default function Avatar({
  name,
  size = 44,
  ring,
  style,
}: {
  /** kept for callers that pass the customer's name — not rendered, the photo is */
  name?: string | null;
  size?: number;
  /** ring colour around the picture (the reference shows a soft white ring) */
  ring?: string;
  style?: ViewStyle;
}) {
  const photo = useProfilePhoto();
  const [broken, setBroken] = useState<string | null>(null);
  const r = size / 2;
  const ringStyle = ring ? { borderWidth: Math.max(2, size * 0.05), borderColor: ring } : null;
  return (
    <View style={[styles.wrap, { width: size, height: size, borderRadius: r }, ringStyle, style]} accessibilityLabel={name ? `${name} profile picture` : 'Profile picture'}>
      {photo && broken !== photo ? (
        <Image source={{ uri: photo }} style={styles.img} resizeMode="cover" fadeDuration={0} onError={() => setBroken(photo)} />
      ) : (
        // the old app's default (drawable/my_profile): a plain person outline, never a stranger's photo
        <View style={styles.fallback}>
          <Icon name="userFill" size={Math.round(size * 0.5)} color="#FFFFFF" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden', backgroundColor: colors.surfaceSelected },
  img: { width: '100%', height: '100%' },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
});
