// screens/auth/OnboardingScreen.tsx — first welcome screen, redesigned 2026-11-14 after the client's
// "Connected QR payments" mock (user: "redesign the old screen in to new"): Super App header + language chip →
// "CONNECTED QR PAYMENTS" → the map / payment-network illustration with the robot holding a QR (cut from the mock,
// `assets/images/onboarding_qr_networks.webp`, edges faded to white) → "One app. More ways to pay." → pitch →
// the scan · network · wallet strip → availability note → dots → Next.
// The art is sized from the screen so the whole page fits without scrolling on small phones too.

import React from 'react';
import { Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Line, RadialGradient, Rect, Stop } from 'react-native-svg';
import { FadeUp, Float, PulseRing } from '../../components/motion';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import PrimaryButton from '../../components/PrimaryButton';
import Icon from '../../components/Icon';
import { colors, montserrat, spacing } from '../../theme';
import type { AuthStackParamList } from '../../navigation/types';
import LangChip from '../../components/LangChip';
import { useT } from '../../i18n';

type Props = NativeStackScreenProps<AuthStackParamList, 'Onboarding'>;

const NAVY = '#0A1E5A';
const BLUE = '#1E6BFF';
const ART = require('../../assets/images/onboarding_qr_networks.webp');
const EMBLEM = require('../../assets/images/superapp_emblem.webp');
const ART_RATIO = 626 / 738; // height / width of the cut-out
/** the map pins in the art, as fractions of its width / height (measured on the 738×626 cut-out) */
const PINS: [number, number][] = [
  [0.368, 0.1],
  [0.553, 0.237],
  [0.568, 0.355],
  [0.652, 0.421],
  [0.677, 0.548],
];
/** the glowing QR in the robot's hand */
const QR: [number, number] = [0.268, 0.546];

/** three linked nodes — "networks" */
function NetworkGlyph({ size = 26, color = BLUE }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Line x1="12" y1="6" x2="5.5" y2="17.5" stroke={color} strokeWidth={2} />
      <Line x1="12" y1="6" x2="18.5" y2="17.5" stroke={color} strokeWidth={2} />
      <Circle cx="12" cy="5" r="2.6" fill="#FFFFFF" stroke={color} strokeWidth={2} />
      <Circle cx="5" cy="18.5" r="2.6" fill="#FFFFFF" stroke={color} strokeWidth={2} />
      <Circle cx="19" cy="18.5" r="2.6" fill="#FFFFFF" stroke={color} strokeWidth={2} />
    </Svg>
  );
}

export default function OnboardingScreen({ navigation }: Props) {
  const t = useT();
  const { width, height } = useWindowDimensions();
  // everything except the art takes ~480 dp; give the art what is left, never wider than the screen
  const artW = Math.min(width, Math.max(220, (height - 480) / ART_RATIO));
  const artH = artW * ART_RATIO;

  return (
    <SafeAreaView style={styles.safe}>
      {/* soft blue glow behind the page (top-right and behind the art), like the mock's wash */}
      <Svg width={width} height={height} style={styles.abs} pointerEvents="none">
        <Defs>
          <RadialGradient id="glowTR" cx="100%" cy="0%" rx="70%" ry="45%">
            <Stop offset="0" stopColor="#D6E6FF" stopOpacity="0.9" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="glowArt" cx="50%" cy="38%" rx="65%" ry="32%">
            <Stop offset="0" stopColor="#E3EEFF" stopOpacity="0.85" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width={width} height={height} fill="url(#glowTR)" />
        <Rect x="0" y="0" width={width} height={height} fill="url(#glowArt)" />
      </Svg>

      <View style={styles.body}>
        {/* header: emblem + "Super App" · language */}
        <FadeUp delay={0} distance={10} style={styles.header}>
          <View style={styles.brand}>
            <Image source={EMBLEM} style={styles.emblem} resizeMode="cover" />
            <Text style={styles.brandText}>{t('Super App')}</Text>
          </View>
          <LangChip />
        </FadeUp>

        {/* — CONNECTED QR PAYMENTS — */}
        <FadeUp delay={90} distance={10} style={styles.eyebrowRow}>
          <View style={styles.rule} />
          <Text style={styles.eyebrow}>{t('CONNECTED QR PAYMENTS')}</Text>
          <View style={styles.rule} />
        </FadeUp>

        {/* the art hovers; its map pins and the QR in the robot's hand ping */}
        <FadeUp delay={160} distance={24} duration={700} style={{ alignSelf: 'center' }}>
          <Float amplitude={5} period={3600}>
            <View style={{ width: artW, height: artH }}>
              <Image source={ART} style={{ width: artW, height: artH }} resizeMode="contain" fadeDuration={0} />
              {PINS.map(([px, py], i) => (
                <PulseRing key={i} x={px * artW} y={py * artH} size={14} delay={i * 380} />
              ))}
              <PulseRing x={QR[0] * artW} y={QR[1] * artH} size={artW * 0.12} color="#5AA0FF" delay={200} period={2600} />
            </View>
          </Float>
        </FadeUp>

        <FadeUp delay={320}>
          <Text style={styles.title} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
            {t('One app.\nMore ways to pay.')}
          </Text>
        </FadeUp>
        <FadeUp delay={420}>
          <Text style={styles.subtitle}>{t('Scan merchant QR codes across participating Latin American payment networks.')}</Text>
        </FadeUp>

        {/* scan · network · wallet | Different networks. One simple experience. */}
        <FadeUp delay={520} style={styles.strip}>
          <View style={styles.stripIcon}>
            <Icon name="scan" size={24} color={BLUE} />
          </View>
          <View style={styles.stripSep} />
          <View style={styles.stripIcon}>
            <NetworkGlyph />
          </View>
          <View style={styles.stripSep} />
          <View style={styles.stripIcon}>
            <Icon name="wallet" size={24} color={BLUE} />
          </View>
          <View style={[styles.stripSep, styles.stripSepTall]} />
          <Text style={styles.stripText}>{t('Different networks.\nOne simple experience.')}</Text>
        </FadeUp>
        <FadeUp delay={600}>
          <Text style={styles.note}>{t('Availability varies by country and provider.')}</Text>
        </FadeUp>

        <View style={{ flex: 1 }} />
        <FadeUp delay={680}>
          <View style={styles.dots}>
            <View style={[styles.dot, styles.dotActive]} />
            <View style={styles.dot} />
            <View style={styles.dot} />
          </View>
          <PrimaryButton title={t('Next')} labelStyle={{ fontFamily: montserrat.bold, fontWeight: 'normal' }} onPress={() => navigation.replace('AuthHub')} />
        </FadeUp>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  abs: { position: 'absolute', top: 0, left: 0 },
  body: { flex: 1, paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, paddingTop: spacing.s },

  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.ms },
  emblem: { width: 44, height: 44, borderRadius: 22 },
  brandText: { fontFamily: montserrat.extrabold, fontSize: 18, color: NAVY, letterSpacing: -0.3 },

  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, marginTop: spacing.base },
  rule: { flex: 1, height: 1.5, backgroundColor: '#C9D8F5' },
  eyebrow: { fontFamily: montserrat.extrabold, fontSize: 11.5, color: NAVY, letterSpacing: 2.6 },

  title: {
    fontFamily: montserrat.extrabold, fontSize: 32,
    lineHeight: 37,
    color: NAVY,
    textAlign: 'center',
    letterSpacing: -1,
    marginTop: spacing.xs,
  },
  subtitle: {
    fontFamily: montserrat.regular, fontSize: 15,
    lineHeight: 21,
    color: '#4A5670',
    textAlign: 'center',
    marginTop: spacing.s,
    paddingHorizontal: spacing.s,
  },

  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF4FD',
    borderRadius: 20,
    paddingVertical: spacing.ms,
    paddingHorizontal: spacing.m,
    marginTop: spacing.base,
  },
  stripIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  stripSep: { width: 1, height: 22, backgroundColor: '#C9D8F5', marginHorizontal: spacing.s },
  stripSepTall: { height: 30, marginHorizontal: spacing.ms },
  stripText: { flex: 1, fontFamily: montserrat.bold, fontSize: 12.5, lineHeight: 17, color: NAVY },

  note: { fontFamily: montserrat.medium, fontSize: 11.5, color: '#8A93A8', textAlign: 'center', marginTop: spacing.s },

  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: spacing.base },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#D3DDF2' },
  dotActive: { width: 22, backgroundColor: colors.primary },
});
