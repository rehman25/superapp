// components/AmountInput.tsx — ATM-style amount field (Add Money 37/38, Transfer Money 47).
// Port of the reference ATMEditText: typed digits are cents ("1","0","0" → $1.00), the caret is
// pinned to the end (ATMEditText.onSelectionChanged / onTouchEvent do the same), the text is not
// selectable and the field can only be edited from the end — otherwise a digit typed before the
// leading "$0.00" is swallowed and the amount looks stuck.

import React from 'react';
import { StyleProp, TextInput, TextStyle } from 'react-native';
import { colors } from '../theme';

/** cents digits → "1,234.56" (empty → "0.00") */
export function formatAmount(digits: string): string {
  const d = (digits || '').replace(/\D/g, '');
  const n = d ? parseInt(d, 10) / 100 : 0;
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** cents digits → major units */
export function amountValue(digits: string): number {
  const d = (digits || '').replace(/\D/g, '');
  return d ? parseInt(d, 10) / 100 : 0;
}

interface Props {
  digits: string;
  onChange: (digits: string) => void;
  style?: StyleProp<TextStyle>;
  autoFocus?: boolean;
  maxDigits?: number;
}

export default function AmountInput({ digits, onChange, style, autoFocus, maxDigits = 9 }: Props) {
  const text = formatAmount(digits);
  return (
    <TextInput
      value={text}
      selection={{ start: text.length, end: text.length }}
      onChangeText={t => onChange(t.replace(/\D/g, '').slice(0, maxDigits))}
      keyboardType="number-pad"
      autoFocus={autoFocus}
      contextMenuHidden
      selectTextOnFocus={false}
      caretHidden={false}
      cursorColor={colors.primary}
      style={style}
    />
  );
}
