// screens/auth/AuthHubScreen.tsx — "Welcome to AppO Financial", redesigned 2026-11-14 after the client's mock
// (user: "now this screen"): blue gradient top with back · Super App emblem · language, "Your money. More
// possibilities.", the pitch and a "Bank. Pay. QR. Grow." pill, then the globe / robot / Visa + UnionPay card art
// (cut from the mock, `assets/images/welcome_cards_robot.webp`, edges feathered to transparent so it melts into the
// native gradient) and a white sheet: title, pitch, Create new wallet, I already have a wallet, secure note, legal.
// The art is sized from what the screen leaves free, so small phones keep everything visible without scrolling.

import React, { useCallback } from 'react';
import { Image, StatusBar, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusEffect } from '@react-navigation/native';
import { colors, montserrat, spacing } from '../../theme';
import type { AuthStackParamList } from '../../navigation/types';
import BackButton from '../../components/BackButton';
import LangChip from '../../components/LangChip';
import Icon from '../../components/Icon';
import { PressableScale } from '../../components/ui';
import { FadeUp, Float, Twinkle } from '../../components/motion';
import { useT } from '../../i18n';

type Props = NativeStackScreenProps<AuthStackParamList, 'AuthHub'>;

const NAVY = '#0A1E5A';
const BLUE = '#0B5CF0';
const ART = require('../../assets/images/welcome_cards_robot.webp');
const EMBLEM = require('../../assets/images/superapp_emblem_blue.webp');
const ART_RATIO = 570 / 738; // height / width of the cut-out
/** city lights on the globe in the art: [x, y] as fractions of its width / height, and a dot size */
const STARS: [number, number, number][] = [
  [0.084, 0.18, 6],
  [0.246, 0.12, 5],
  [0.506, 0.075, 6],
  [0.42, 0.26, 5],
  [0.454, 0.3, 4],
  [0.44, 0.39, 5],
  [0.62, 0.11, 4],
  [0.93, 0.34, 5],
];

export default function AuthHubScreen({ navigation }: Props) {
  const t = useT();
  const { width, height } = useWindowDimensions();
  // white status-bar icons on the blue top, dark again when the next screen takes over
  useFocusEffect(
    useCallback(() => {
      StatusBar.setBarStyle('light-content');
      return () => StatusBar.setBarStyle('dark-content');
    }, []),
  );
  // header + titles + pill ≈ 230 dp, the white sheet ≈ 360 dp: the art gets the rest, never wider than the screen
  const artW = Math.min(width, Math.max(220, (height - 590) / ART_RATIO));
  const artH = artW * ART_RATIO;

  return (
    <View style={styles.root}>
      {/* blue backdrop: bright in the middle, deep navy-blue at the edges (the mock's glow) */}
      <Svg width={width} height={height} style={styles.abs}>
        <Defs>
          <RadialGradient id="bg" cx="50%" cy="48%" rx="75%" ry="60%">
            <Stop offset="0" stopColor="#0A63F2" />
            <Stop offset="0.6" stopColor="#0047C8" />
            <Stop offset="1" stopColor="#012C98" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width={width} height={height} fill="url(#bg)" />
      </Svg>

      <SafeAreaView style={styles.safe} edges={['top']}>
        <FadeUp delay={0} distance={10} style={styles.top}>
          <View style={styles.topLeft}>
            <BackButton dark onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Onboarding'))} />
            <View style={styles.topSep} />
            <Image source={EMBLEM} style={styles.emblem} resizeMode="cover" />
            <Text style={styles.brandText}>{t('Super App')}</Text>
          </View>
          <LangChip light />
        </FadeUp>

        <FadeUp delay={100}>
          <Text style={styles.heroTitle} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
            {t('Your money.\nMore possibilities.')}
          </Text>
        </FadeUp>
        <FadeUp delay={190}>
          <Text style={styles.heroSub}>{t('Wallet, cards and QR payments in one app.')}</Text>
        </FadeUp>
        <FadeUp delay={260} style={styles.pill}>
          <Text style={styles.pillText}>{t('Bank. Pay. QR. Grow.')}</Text>
        </FadeUp>

        {/* the art hovers, and the city lights on the globe twinkle */}
        <View style={styles.artWrap}>
          <FadeUp delay={320} distance={28} duration={760}>
            <Float amplitude={6} period={4000}>
              <View style={{ width: artW, height: artH }}>
                <Image source={ART} style={{ width: artW, height: artH }} resizeMode="contain" fadeDuration={0} />
                {STARS.map(([sx, sy, sz], i) => (
                  <Twinkle key={i} x={sx * artW} y={sy * artH} size={sz} delay={i * 330} period={2200 + (i % 3) * 600} />
                ))}
              </View>
            </Float>
          </FadeUp>
        </View>

        {/* the sheet rises in last */}
        <FadeUp delay={420} distance={60} duration={640}>
          <SafeAreaView edges={['bottom']} style={styles.sheet}>
            <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {t('Welcome to AppO Financial')}
            </Text>
            <Text style={styles.subtitle}>{t('Your wallet, cards and everyday payments.')}</Text>

            <PressableScale style={styles.primary} onPress={() => navigation.navigate('PhoneEntry')}>
              <View style={styles.btnRow}>
                <Icon name="wallet" size={22} color="#FFFFFF" />
                <Text style={styles.primaryText}>{t('Create new wallet')}</Text>
              </View>
            </PressableScale>
            <PressableScale style={styles.outline} onPress={() => navigation.navigate('Login')}>
              <View style={styles.btnRow}>
                <View style={styles.flip}>
                  <Icon name="logout" size={21} color={BLUE} />
                </View>
                <Text style={styles.outlineText}>{t('I already have a wallet')}</Text>
              </View>
            </PressableScale>

            <View style={styles.secure}>
              <Icon name="lock" size={15} color="#7C869B" />
              <Text style={styles.secureText}>{t('Secure access to your wallet')}</Text>
            </View>
            <View style={styles.legalRow}>
              <Text style={styles.legal}>{t('Privacy Policy')}</Text>
              <View style={styles.legalSep} />
              <Text style={styles.legal}>{t('Terms of Service')}</Text>
            </View>
          </SafeAreaView>
        </FadeUp>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0047C8' },
  abs: { position: 'absolute', top: 0, left: 0 },
  safe: { flex: 1 },

  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.xl, paddingTop: spacing.s },
  topLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.ms },
  topSep: { width: 1, height: 24, backgroundColor: 'rgba(255,255,255,0.35)' },
  emblem: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.45)' },
  brandText: { fontFamily: montserrat.extrabold, fontSize: 17, color: '#FFFFFF', letterSpacing: -0.2 },

  heroTitle: {
    fontFamily: montserrat.extrabold, fontSize: 30,
    lineHeight: 35,
    color: '#FFFFFF',
    textAlign: 'center',
    letterSpacing: -0.8,
    marginTop: spacing.base,
  },
  heroSub: { fontFamily: montserrat.regular, fontSize: 14.5, color: 'rgba(255,255,255,0.88)', textAlign: 'center', marginTop: spacing.s },
  pill: {
    alignSelf: 'center',
    marginTop: spacing.m,
    paddingHorizontal: spacing.xl,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.7)',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  pillText: { fontFamily: montserrat.bold, fontSize: 13.5, color: '#FFFFFF' },

  artWrap: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', marginBottom: -4 },

  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.base,
  },
  title: { fontFamily: montserrat.extrabold, fontSize: 25, color: NAVY, textAlign: 'center', letterSpacing: -0.5 },
  subtitle: { fontFamily: montserrat.regular, fontSize: 14.5, color: '#5B6782', textAlign: 'center', marginTop: spacing.xs },
  btnRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.m },
  primary: {
    height: 54,
    borderRadius: 27,
    backgroundColor: BLUE,
    justifyContent: 'center',
    marginTop: spacing.xl,
    shadowColor: BLUE,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  primaryText: { fontFamily: montserrat.bold, fontSize: 17, color: '#FFFFFF' },
  outline: {
    height: 54,
    borderRadius: 27,
    borderWidth: 1.5,
    borderColor: BLUE,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    marginTop: spacing.m,
  },
  // the logout glyph turned around = "sign in"
  flip: { transform: [{ scaleX: -1 }] },
  outlineText: { fontFamily: montserrat.bold, fontSize: 17, color: BLUE },
  secure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: spacing.base },
  secureText: { fontFamily: montserrat.regular, fontSize: 13, color: '#7C869B' },
  legalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xl, marginTop: spacing.m },
  legalSep: { width: 1, height: 16, backgroundColor: '#C9D0DD' },
  legal: { fontFamily: montserrat.regular, fontSize: 13, color: '#7C869B' },
});
