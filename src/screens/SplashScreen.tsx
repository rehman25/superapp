// screens/SplashScreen.tsx — the launch screen, with the two-robot entrance the client's own app has.
//
// Sequence and timings are the old Kotlin app's `SplashActivity1.startRobotAnimation()` (user
// 2026-10-05: "old app main jis traha splash screen per robots arahay hain waisy karo"):
//   robot1 fades/scales/slides in (800 ms) → holds (800 ms) → fades out while drifting up (400 ms)
//   → robot2 comes in from slightly below (750 ms) → holds (900 ms) → the app continues.
// The robots are the client's own `robot1` / `robot2` drawables (converted to webp), and the sparkle
// corner marks are its `right_top` drawable, top-right and rotated 180° bottom-left, like its layout.
// Colours are the app's own tokens rather than the old app's blue: the screen background and the
// primary blue for the dots — the golden rule in CLAUDE.md (structure from the reference, not a replica).
//
// RootNavigator shows this until BOTH the session restore has finished AND `onDone` has fired, so a
// fast restore never cuts the entrance short and a slow one simply holds on the second robot.

import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import { images } from '../assets';
import { colors } from '../theme';

/** old app: 800 in · 800 hold · 400 out · 750 in · 900 hold  ≈ 3.65 s */
const T = { in1: 800, hold1: 800, out: 400, in2: 750, hold2: 900 } as const;

interface Props {
  /** fired once the second robot has settled (after `hold2`) */
  onDone?: () => void;
}

export default function SplashScreen({ onDone }: Props) {
  const { width, height } = useWindowDimensions();
  // Fabric: images need explicit pixel sizes. Both robots are 3:2 landscape; fit the screen width.
  const imgW = Math.round(width);
  const imgH = Math.round((imgW * 2) / 3);
  const corner = Math.round(Math.min(120, width * 0.3));

  const a1 = useRef(new Animated.Value(0)).current; // robot1 opacity
  const s1 = useRef(new Animated.Value(0.96)).current; // robot1 scale
  const y1 = useRef(new Animated.Value(30)).current; // robot1 translateY
  const a2 = useRef(new Animated.Value(0)).current;
  const s2 = useRef(new Animated.Value(0.96)).current;
  const y2 = useRef(new Animated.Value(30)).current;
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const ease = Easing.out(Easing.cubic);
    const enter = (a: Animated.Value, s: Animated.Value, y: Animated.Value, ms: number) =>
      Animated.parallel([
        Animated.timing(a, { toValue: 1, duration: ms, easing: ease, useNativeDriver: true }),
        Animated.timing(s, { toValue: 1, duration: ms, easing: ease, useNativeDriver: true }),
        Animated.timing(y, { toValue: 0, duration: ms, easing: ease, useNativeDriver: true }),
      ]);
    const seq = Animated.sequence([
      enter(a1, s1, y1, T.in1),
      Animated.delay(T.hold1),
      // the old app's exit: alpha → 0, scale → 1.03, translationY → -25
      Animated.parallel([
        Animated.timing(a1, { toValue: 0, duration: T.out, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.timing(s1, { toValue: 1.03, duration: T.out, useNativeDriver: true }),
        Animated.timing(y1, { toValue: -25, duration: T.out, useNativeDriver: true }),
      ]),
      enter(a2, s2, y2, T.in2),
      Animated.delay(T.hold2),
    ]);
    seq.start(({ finished }) => {
      if (finished) done.current?.();
    });
    return () => seq.stop();
  }, [a1, s1, y1, a2, s2, y2]);

  return (
    <View style={styles.root}>
      {/* the client's sparkle marks: top-right as drawn, bottom-left rotated 180° */}
      <Image
        source={images.splashCorner}
        style={[styles.corner, { width: corner, height: corner, top: 0, right: 0 }]}
        resizeMode="contain"
        fadeDuration={0}
      />
      <Image
        source={images.splashCorner}
        style={[styles.corner, { width: corner, height: corner, bottom: 0, left: 0, transform: [{ rotate: '180deg' }] }]}
        resizeMode="contain"
        fadeDuration={0}
      />

      <View style={[styles.stage, { width, height }]}>
        <Animated.Image
          source={images.robotPng}
          style={[styles.robot, { width: imgW, height: imgH, opacity: a1, transform: [{ scale: s1 }, { translateY: y1 }] }]}
          resizeMode="contain"
          fadeDuration={0}
        />
        <Animated.Image
          source={images.robot2}
          style={[styles.robot, { width: imgW, height: imgH, opacity: a2, transform: [{ scale: s2 }, { translateY: y2 }] }]}
          resizeMode="contain"
          fadeDuration={0}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  corner: { position: 'absolute', opacity: 0.9 },
  stage: { alignItems: 'center', justifyContent: 'center' },
  robot: { position: 'absolute' },
});
