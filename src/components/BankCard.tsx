// components/BankCard.tsx — a real-looking payment card: AppO Financial logo top-left,
// EMV chip + contactless mark, masked number, holder + expiry, and the network logo
// (Visa / UnionPay) bottom-right — or, for network "appo" (the AppO card), the AppO Pay robot
// emblem in the UnionPay spot and no UnionPay stripe. Used on Home, My Cards and card details.

import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import GradientBg from './GradientBg';
import { images } from '../assets';
import { brandLogos } from '../assets/home';
import { colors, radii, spacing } from '../theme';

export type CardNetwork = 'visa' | 'unionpay' | 'appo' | string;

interface Props {
  network: CardNetwork;
  holder?: string | null;
  last4?: string | null;
  /** full masked number (overrides last4) */
  number?: string | null;
  expiry?: string | null; // MM/YY
  cardType?: string | null; // virtual | physical
  status?: string | null; // active | frozen | blocked | pending
  balance?: string | null; // already formatted
  style?: ViewStyle;
  onPress?: () => void;
  compact?: boolean;
}

const PALETTE: Record<string, [string, string]> = {
  visa: ['#0A2A7A', '#0B1636'],
  unionpay: ['#1C2340', '#0D1020'],
  default: ['#0F1F3D', '#0B1636'],
};

function Chip() {
  return (
    <Svg width={38} height={28} viewBox="0 0 38 28">
      <Rect x={0.5} y={0.5} width={37} height={27} rx={5} fill="#E8C86A" stroke="#C9A64C" />
      <Path d="M0.5 10h13M0.5 18h13M24.5 10h13M24.5 18h13M13.5 0.5v27M24.5 0.5v27" stroke="#B8923A" strokeWidth={1} />
      <Rect x={13.5} y={8} width={11} height={12} rx={2} fill="none" stroke="#B8923A" />
    </Svg>
  );
}

function Contactless() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      <Path
        d="M6 8.5a6 6 0 0 1 0 7M9.5 6.5a9.5 9.5 0 0 1 0 11M13 4.5a13 13 0 0 1 0 15M16.5 2.5a16.5 16.5 0 0 1 0 19"
        stroke="rgba(255,255,255,0.85)"
        strokeWidth={1.8}
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}

export default function BankCard({
  network,
  holder,
  last4,
  number,
  expiry,
  cardType,
  status,
  balance,
  style,
  onPress,
  compact,
}: Props) {
  const net = String(network || '').toLowerCase();
  const isVisa = /visa/.test(net);
  const isAppo = net === 'appo';
  const isUnionPay = /union|upi|cup/.test(net);
  // the AppO card is the customer's UnionPay card shown under the AppO Pay brand
  const palette = PALETTE[isVisa ? 'visa' : isUnionPay || isAppo ? 'unionpay' : 'default'];
  const pan = number || `••••  ••••  ••••  ${last4 || '••••'}`;
  const st = (status || '').toLowerCase();
  const frozen = /frozen|block|suspend|inactive|pending/.test(st);

  const body = (
    <GradientBg colors={palette} direction="horizontal" radius={radii.card} style={StyleSheet.flatten([styles.card, compact ? styles.cardCompact : undefined, style]) as ViewStyle}>
      <View style={styles.glowA} />
      <View style={styles.glowB} />
      {isUnionPay ? (
        <View style={styles.upStripe}>
          <View style={[styles.upBand, { backgroundColor: '#E21836' }]} />
          <View style={[styles.upBand, { backgroundColor: '#00447C' }]} />
          <View style={[styles.upBand, { backgroundColor: '#007B84' }]} />
        </View>
      ) : null}

      {/* top: AppO Financial logo + type / status */}
      <View style={styles.row}>
        <Image source={images.logoWhite} style={styles.logo} resizeMode="contain" />
        <View style={styles.rowRight}>
          {cardType ? <Text style={styles.typeTag}>{String(cardType).toUpperCase()}</Text> : null}
          {frozen ? (
            <View style={styles.statusPill}>
              <Text style={styles.statusText}>{st === 'pending' ? 'PENDING' : st === 'inactive' ? 'INACTIVE' : 'FROZEN'}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* chip + contactless */}
      <View style={[styles.row, styles.chipRow]}>
        <Chip />
        <Contactless />
      </View>

      <Text style={styles.pan} numberOfLines={1}>
        {pan}
      </Text>

      {/* bottom: holder + expiry, network logo */}
      <View style={[styles.row, styles.bottomRow]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.small}>CARD HOLDER</Text>
          <Text style={styles.holder} numberOfLines={1}>
            {(holder || 'APPO CUSTOMER').toUpperCase()}
          </Text>
        </View>
        <View style={styles.expiryBox}>
          <Text style={styles.small}>EXPIRES</Text>
          <Text style={styles.holder}>{expiry || '--/--'}</Text>
        </View>
        {isVisa ? (
          <Image source={brandLogos.visaWhite} style={styles.networkLogo} resizeMode="contain" />
        ) : isAppo ? (
          <View style={styles.appoBadge}>
            <Image source={images.appoEmblem} style={styles.appoEmblem} resizeMode="contain" />
          </View>
        ) : isUnionPay ? (
          <Image source={brandLogos.unionClean} style={styles.networkLogoUp} resizeMode="contain" />
        ) : (
          <Text style={styles.networkText}>{(network || 'CARD').toUpperCase()}</Text>
        )}
      </View>
      {balance ? (
        <View style={styles.balanceTag}>
          <Text style={styles.balanceText}>{balance}</Text>
        </View>
      ) : null}
    </GradientBg>
  );

  return onPress ? (
    <TouchableOpacity activeOpacity={0.9} onPress={onPress}>
      {body}
    </TouchableOpacity>
  ) : (
    body
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.card,
    padding: spacing.xl,
    aspectRatio: 1.586,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  cardCompact: { aspectRatio: 1.75, padding: spacing.base },
  glowA: { position: 'absolute', right: -70, top: -90, width: 240, height: 240, borderRadius: 120, backgroundColor: 'rgba(255,255,255,0.08)' },
  glowB: { position: 'absolute', left: -60, bottom: -110, width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(0,98,255,0.28)' },
  upStripe: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 6, flexDirection: 'column' },
  upBand: { flex: 1 },

  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  logo: { width: 124, height: 50 },
  typeTag: { color: 'rgba(255,255,255,0.75)', fontSize: 10, letterSpacing: 2, fontWeight: '700' },
  statusPill: { backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: radii.chip, paddingHorizontal: 8, paddingVertical: 3 },
  statusText: { color: colors.onPrimary, fontSize: 9, fontWeight: '800', letterSpacing: 1.5 },

  chipRow: { justifyContent: 'flex-start', gap: spacing.m, marginTop: spacing.s },
  pan: { color: colors.onPrimary, fontSize: 19, letterSpacing: 2, fontWeight: '600', marginTop: spacing.xs },

  bottomRow: { alignItems: 'flex-end', gap: spacing.m },
  small: { color: 'rgba(255,255,255,0.6)', fontSize: 8, letterSpacing: 1.5 },
  holder: { color: colors.onPrimary, fontSize: 12, fontWeight: '700', letterSpacing: 1, marginTop: 2 },
  expiryBox: { alignItems: 'flex-start' },
  networkLogo: { width: 64, height: 22 },
  networkLogoUp: { width: 60, height: 38 },
  appoBadge: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  appoEmblem: { width: 42, height: 42 },
  networkText: { color: colors.onPrimary, fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  balanceTag: { position: 'absolute', right: spacing.xl, top: spacing.xl + 36, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: radii.chip, paddingHorizontal: 10, paddingVertical: 4 },
  balanceText: { color: colors.onPrimary, fontSize: 12, fontWeight: '700' },
});
