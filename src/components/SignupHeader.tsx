// components/SignupHeader.tsx — shared chrome for the Figma signup frames: round back
// button (left) + language chip (right), then title + subtitle.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import BackButton from './BackButton';
import LangChip from './LangChip';
import { colors, spacing } from '../theme';

interface Props {
  onBack?: () => void;
  title?: string;
  subtitle?: string;
  dark?: boolean;
}

export default function SignupHeader({ onBack, title, subtitle, dark }: Props) {
  return (
    <View>
      <View style={styles.bar}>
        {onBack ? (
          <BackButton onPress={onBack} dark={dark} />
        ) : (
          <View style={{ width: 40 }} />
        )}
        <LangChip />
      </View>
      {title ? <Text style={[styles.title, dark && { color: colors.onPrimary }]}>{title}</Text> : null}
      {subtitle ? <Text style={[styles.subtitle, dark && { color: colors.textOnBrandMuted }]}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 56 },
  back: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  backDark: { backgroundColor: colors.glassWhite },
  title: { fontSize: 20, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.base },
  subtitle: { fontSize: 13, lineHeight: 20, color: colors.textSecondaryOtp, marginTop: spacing.sm },
});

/** Footer used on every signup frame. */
export function TermsFooter({ onTerms, onPrivacy }: { onTerms?: () => void; onPrivacy?: () => void }) {
  return (
    <Text style={footer.text}>
      By continuing, you accept our{' '}
      <Text style={footer.link} onPress={onTerms}>Terms</Text> and{' '}
      <Text style={footer.link} onPress={onPrivacy}>Privacy Policy</Text>.
    </Text>
  );
}

const footer = StyleSheet.create({
  text: { textAlign: 'center', fontSize: 12, color: colors.textTertiary, marginTop: spacing.ml, lineHeight: 18 },
  link: { color: colors.primaryStrong, fontWeight: '600' },
});
