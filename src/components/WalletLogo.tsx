// components/WalletLogo.tsx — brand mark for a supported wallet (Huawei Pay, AliPay, WeChat
// Pay, AliExpress, PayPal, Uber, Google Pay, Apple Pay …) on a white tile; falls back to the
// generic wallet icon for codes we have no mark for.

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import Icon from './Icon';
import { walletLogos } from '../assets/wallets';
import { colors } from '../theme';

interface Props {
  code: string;
  size?: number;
}

export default function WalletLogo({ code, size = 40 }: Props) {
  const xml = walletLogos[code];
  const inner = Math.round(size * 0.55);
  return (
    <View style={[styles.tile, { width: size, height: size, borderRadius: size * 0.28 }]}>
      {xml ? <SvgXml xml={xml} width={inner} height={inner} /> : <Icon name="wallet" size={inner} color={colors.primary} />}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
});
