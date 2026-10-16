import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { images } from '../../assets';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, radii, spacing } from '../../theme';
import type { AuthStackParamList } from '../../navigation/types';
import BackButton from '../../components/BackButton';

type Props = NativeStackScreenProps<AuthStackParamList, 'AuthHub'>;

export default function AuthHubScreen({ navigation }: Props) {
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.top}>
        <BackButton dark onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Onboarding'))} />
        <View style={styles.langChip}>
          <Text style={styles.langText}>Spanish</Text>
        </View>
      </View>

      <View style={styles.robotWrap}>
        <Image source={images.robot} style={styles.robot} resizeMode="contain" />
      </View>

      <View style={styles.sheet}>
        <Text style={styles.title}>Welcome to AppO Financial</Text>
        <Text style={styles.subtitle}>You're all set to experience smarter spending.</Text>
        <PrimaryButton title="Create new wallet" onPress={() => navigation.navigate('PhoneEntry')} />
        <TouchableOpacity onPress={() => navigation.navigate('Login')}>
          <Text style={styles.haveWallet}>I already have a wallet</Text>
        </TouchableOpacity>
        <View style={styles.legalRow}>
          <Text style={styles.legal}>Privacy Policy</Text>
          <Text style={styles.legal}>Term of Service</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.backgroundInvert },
  top: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.xl,
  },
  langChip: {
    height: 34,
    paddingHorizontal: spacing.m,
    borderRadius: radii.chip,
    backgroundColor: colors.onPrimary,
    justifyContent: 'center',
  },
  langText: { fontSize: 12, color: colors.textInput },
  // the robot stands on the white sheet, no blue gap under it (user 2026-10-05: "blue screen — bring the
  // bottom up to the robot and attach it"); the sheet overlaps its feet by a few dp
  // the art is 1536×1024 with the robot's feet on its bottom edge, so a 3:2 box puts the feet on the sheet
  robotWrap: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', marginBottom: -6, zIndex: 0 },
  robot: { width: 480, height: 320 },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: spacing.xxxl,
    borderTopRightRadius: spacing.xxxl,
    zIndex: 1,
    padding: spacing.xxl,
    paddingBottom: spacing.xxl,
    gap: spacing.xl,
  },
  title: { fontSize: 26, fontWeight: '700', color: '#101828', textAlign: 'center' },
  subtitle: { fontSize: 14, color: colors.textSecondaryOtp, textAlign: 'center', marginTop: -8 },
  haveWallet: { fontSize: 17, fontWeight: '700', color: colors.textLink, textAlign: 'center' },
  legalRow: { flexDirection: 'row', justifyContent: 'center', gap: 40 },
  legal: { fontSize: 13, color: colors.textSecondaryOtp },
});
