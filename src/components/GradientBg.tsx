// components/GradientBg.tsx — absolute-fill linear gradient (react-native-svg, so no extra
// native dependency). Used for the blue home header (reference bg_home_header:
// #4F8FEF → #0062FF, angle 270 = top to bottom).

import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

interface Props {
  colors: [string, string];
  /** 'vertical' (default) or 'horizontal' */
  direction?: 'vertical' | 'horizontal';
  style?: ViewStyle;
  radius?: number;
  children?: React.ReactNode;
}

/**
 * react-native-svg's <Stop> takes the colour and its alpha separately: an "rgba(...)" or
 * "#RRGGBBAA" string passed as stopColor loses its alpha and paints fully opaque (which turned
 * the translucent home action tiles into solid white boxes). Split it here.
 */
function splitColor(c: string): { color: string; opacity: number } {
  const rgba = c.match(/^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/i);
  if (rgba) return { color: `rgb(${rgba[1]},${rgba[2]},${rgba[3]})`, opacity: parseFloat(rgba[4]) };
  const hex8 = c.match(/^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})$/);
  if (hex8) return { color: `#${hex8[1]}`, opacity: parseInt(hex8[2], 16) / 255 };
  return { color: c, opacity: 1 };
}

let uid = 0;

export default function GradientBg({ colors, direction = 'vertical', style, radius, children }: Props) {
  const id = React.useMemo(() => `grad${++uid}`, []);
  const horizontal = direction === 'horizontal';
  const from = splitColor(colors[0]);
  const to = splitColor(colors[1]);
  // Percentage width/height on <Svg> did not track the container (the home balance card
  // rendered a short, narrow gradient), so the container is measured and the SVG gets pixels.
  const [size, setSize] = React.useState({ w: 0, h: 0 });
  return (
    <View
      style={[
        style,
        radius ? { borderRadius: radius, overflow: 'hidden' } : null,
        from.opacity === 1 ? { backgroundColor: from.color } : null,
      ]}
      onLayout={e => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== size.w || height !== size.h) setSize({ w: width, h: height });
      }}>
      {size.w > 0 && size.h > 0 ? (
        <Svg style={StyleSheet.absoluteFill} width={size.w} height={size.h}>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2={horizontal ? '1' : '0'} y2={horizontal ? '0' : '1'}>
              <Stop offset="0" stopColor={from.color} stopOpacity={from.opacity} />
              <Stop offset="1" stopColor={to.color} stopOpacity={to.opacity} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width={size.w} height={size.h} fill={`url(#${id})`} />
        </Svg>
      ) : null}
      {children}
    </View>
  );
}
