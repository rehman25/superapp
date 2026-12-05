// components/motion.tsx — small, native-driver motion pieces for the welcome screens (2026-11-14, user: "in dono screen ko
// advance and acha bana k dikhao"): FadeUp (staggered entrance), Float (gentle hover loop), PulseRing (a ping on a map
// pin), Twinkle (a star that breathes). All honour the phone's "Remove animations" setting: with reduce-motion on,
// FadeUp just shows its child and the loops do not run.

import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleProp, ViewStyle } from 'react-native';

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(v => live && setReduce(!!v))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', v => setReduce(!!v));
    return () => {
      live = false;
      sub?.remove?.();
    };
  }, []);
  return reduce;
}

/** fades in while sliding up `distance` dp, after `delay` ms */
export function FadeUp({
  delay = 0,
  distance = 18,
  duration = 520,
  style,
  children,
}: {
  delay?: number;
  distance?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const v = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) {
      v.setValue(1);
      return;
    }
    Animated.timing(v, { toValue: 1, duration, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, delay, duration, reduce]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] });
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

/** hovers up and down by `amplitude` dp, forever */
export function Float({
  amplitude = 6,
  period = 3200,
  style,
  children,
}: {
  amplitude?: number;
  period?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const v = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: period / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: period / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v, period, reduce]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [0, -amplitude] });
  return <Animated.View style={[style, { transform: [{ translateY }] }]}>{children}</Animated.View>;
}

/** an expanding, fading ring centred on (x, y) — a "live" map pin */
export function PulseRing({
  x,
  y,
  size = 16,
  color = '#2F7BFF',
  delay = 0,
  period = 2200,
}: {
  x: number;
  y: number;
  size?: number;
  color?: string;
  delay?: number;
  period?: number;
}) {
  const v = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration: period, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v, delay, period, reduce]);
  if (reduce) return null;
  const scale = v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 2.6] });
  const opacity = v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.75, 0] });
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x - size / 2,
        top: y - size / 2,
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 2,
        borderColor: color,
        opacity,
        transform: [{ scale }],
      }}
    />
  );
}

/** a small glowing dot that breathes in and out */
export function Twinkle({
  x,
  y,
  size = 6,
  delay = 0,
  period = 2600,
  color = '#FFFFFF',
}: {
  x: number;
  y: number;
  size?: number;
  delay?: number;
  period?: number;
  color?: string;
}) {
  const v = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration: period / 2, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: period / 2, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v, delay, period, reduce]);
  if (reduce) return null;
  const scale = v.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.3] });
  const opacity = v.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] });
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x - size / 2,
        top: y - size / 2,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        shadowColor: color,
        shadowOpacity: 0.9,
        shadowRadius: 6,
        elevation: 0,
        opacity,
        transform: [{ scale }],
      }}
    />
  );
}
