import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { images } from '../../assets';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, spacing } from '../../theme';
import type { AuthStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AuthStackParamList, 'Onboarding'>;

export default function OnboardingScreen({ navigation }: Props) {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.body}>
        <View style={styles.ring}>
          <Image source={images.robotPng} style={styles.robot} resizeMode="contain" />
        </View>
        <Text style={styles.title}>Smarter Pay starts now</Text>
        <Text style={styles.subtitle}>
          Your all-in-one digital wallet — send, pay, and manage money instantly and securely,
          anytime.
        </Text>
        <View style={{ flex: 1 }} />
        <View style={styles.dots}>
          <View style={[styles.dot, styles.dotActive]} />
          <View style={styles.dot} />
          <View style={styles.dot} />
        </View>
        <PrimaryButton title="Next" onPress={() => navigation.replace('AuthHub')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, paddingTop: spacing.giant },
  // the robot fills the disc (user 2026-10-05: "robot should show full in circle")
  ring: {
    width: 270,
    height: 270,
    borderRadius: 135,
    alignSelf: 'center',
    marginTop: spacing.xl,
    alignItems: 'center',
    justifyContent: 'flex-end',
    backgroundColor: colors.surfaceCardTint,
    borderWidth: 3,
    borderColor: '#E3ECFF',
    overflow: 'hidden',
  },
  // 3:2 art (feet on its bottom edge): sized so the robot stands on the disc's floor and fills its height
  robot: { width: 390, height: 260 },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
    marginTop: spacing.giant,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondaryOtp,
    textAlign: 'center',
    marginTop: spacing.ml,
    paddingHorizontal: spacing.base,
  },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: spacing.xl },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#D3DDF2' },
  dotActive: { width: 22, backgroundColor: colors.primary },
});
