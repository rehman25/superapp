// components/CardArt.tsx — a Samilgo card drawn the old app's way: its card-BACK art with the number,
// the CVV box and the expiry written over it (old `item_all_list_card.xml` / `bottom_sheet_card_unmask.xml`,
// constraint biases: number at 0.5/0.67, CVV at 0.66/0.49, expiry bottom-right). The art is picked by BIN
// (`superapp.cardArt`): the black `bank_626309` back for the bank-card BINs, the white UnionPay back
// otherwise — black text on the white one, white on the black one, like the old adapter.
//
// Fabric: the image gets explicit pixel width/height (1013×638 source, 1.587:1).

import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { images } from '../assets';
import { cardArt, expiryMMYY, groups4 } from '../services/superapp';
import type { CardSummary } from '../api/types';

const RATIO = 638 / 1013;

interface Props {
  card: Pick<CardSummary, 'bin' | 'mask_card_num' | 'exp_date'>;
  /** full width in dp; height follows the art's ratio */
  width: number;
  /** the clear PAN once unmasked — otherwise the masked number is drawn */
  pan?: string | null;
  /** the CVV once unmasked — otherwise "***" */
  cvv?: string | null;
  /** dim the whole card (inactive) */
  dimmed?: boolean;
}

export default function CardArt({ card, width, pan, cvv, dimmed }: Props) {
  const height = Math.round(width * RATIO);
  const art = cardArt(card);
  const ink = art === 'bank' ? '#FFFFFF' : '#111111';
  const number = groups4(pan || card.mask_card_num || '');
  const fs = Math.max(12, Math.round(width * 0.046));

  return (
    <View style={{ width, height, opacity: dimmed ? 0.45 : 1 }}>
      <Image
        source={art === 'bank' ? images.cardBackBank : images.cardBackUnion}
        style={{ width, height, borderRadius: Math.round(width * 0.04) }}
        resizeMode="cover"
        resizeMethod="resize"
        fadeDuration={0}
      />
      {/* CVV — inside the signature strip's CVV box */}
      <Text style={[styles.overlay, { left: width * 0.595, top: height * 0.37, fontSize: fs * 0.9, color: '#111111' }]}>{cvv || '***'}</Text>
      {/* number — centred, two thirds down */}
      <Text style={[styles.overlay, styles.number, { top: height * 0.6, width, fontSize: fs, color: ink }]} numberOfLines={1}>
        {number}
      </Text>
      {/* expiry — over the art's "MM/YY" */}
      <Text style={[styles.overlay, { left: width * 0.595, top: height * 0.79, fontSize: fs, color: ink }]}>{expiryMMYY(card.exp_date) || 'MM/YY'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', fontWeight: '700', letterSpacing: 1 },
  number: { left: 0, textAlign: 'center', letterSpacing: 2, fontVariant: ['tabular-nums'] },
});
