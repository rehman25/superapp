// components/OtpBoxes.tsx — 6 single-digit boxes (OTP / Mobile PIN). Reference
// CommonOtpFragment / CustomPinFragment: active box = blue stroke, filled = blue stroke,
// empty = grey stroke; backspace on an empty box moves back.

import React, { useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { colors, radii } from '../theme';

interface Props {
  value: string;
  onChange: (v: string) => void;
  length?: number;
  secure?: boolean;
  autoFocus?: boolean;
  size?: number; // box width
  error?: boolean;
}

export default function OtpBoxes({
  value, onChange, length = 6, secure = false, autoFocus = false, size = 46, error = false,
}: Props) {
  const refs = useRef<Array<any>>([]);
  const [focused, setFocused] = useState<number>(-1);

  const setDigit = (index: number, digit: string) => {
    let clean = digit.replace(/\D/g, '');
    if (clean.length >= length) {
      // SMS autofill / paste of the whole code: spread across the boxes
      const next = clean.slice(0, length);
      onChange(next);
      refs.current[length - 1]?.focus();
      return;
    }
    // Android may append instead of replacing the selected digit — keep the newest one.
    clean = clean.slice(-1);
    const chars = value.padEnd(length, ' ').split('');
    chars[index] = clean || ' ';
    const next = chars.join('').replace(/\s+$/, '').replace(/ /g, '');
    onChange(next);
    if (clean && index < length - 1) refs.current[index + 1]?.focus();
  };

  const onKey = (index: number, key: string) => {
    if (key === 'Backspace' && !value[index] && index > 0) {
      onChange(value.slice(0, index - 1));
      refs.current[index - 1]?.focus();
    }
  };

  return (
    <View style={styles.row}>
      {Array.from({ length }).map((_, i) => {
        const filled = !!value[i];
        const active = focused === i || (focused === -1 && i === value.length);
        return (
          <TextInput
            key={i}
            ref={r => {
              refs.current[i] = r;
            }}
            value={value[i] || ''}
            onChangeText={t => setDigit(i, t)}
            onKeyPress={e => onKey(i, e.nativeEvent.key)}
            onFocus={() => setFocused(i)}
            onBlur={() => setFocused(f => (f === i ? -1 : f))}
            keyboardType="number-pad"
            maxLength={length}
            secureTextEntry={secure}
            autoFocus={autoFocus && i === 0}
            selectTextOnFocus
            style={[
              styles.box,
              { width: size, height: size + 8 },
              {
                borderColor: error
                  ? colors.error
                  : active || filled
                  ? colors.primaryStrong
                  : colors.borderInactive,
                borderWidth: active || filled ? 1.5 : 1,
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  box: {
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '700',
    color: colors.textPrimary,
    padding: 0,
  },
});
