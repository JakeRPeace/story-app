import { useCallback, useEffect, useState, type ReactNode } from 'react';
import * as ReactNative from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

const { Platform, StyleSheet, View } = ReactNative;

const AnimatedApi = ReactNative.Animated;
const EasingApi = ReactNative.Easing;
const AccessibilityApi = ReactNative.AccessibilityInfo;

const CAN_ANIMATE = Boolean(
  typeof AnimatedApi?.Value === 'function' &&
    Boolean(AnimatedApi?.View) &&
    typeof AnimatedApi?.timing === 'function' &&
    typeof AnimatedApi?.spring === 'function' &&
    (Platform.OS !== 'web' || typeof window !== 'undefined'),
);

const USE_NATIVE_DRIVER = Platform.OS !== 'web';
export const MotionView = (CAN_ANIMATE ? AnimatedApi.View : View) as typeof ReactNative.Animated.View;

function getInitialReducedMotion(): boolean {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

/**
 * Respects OS-level Reduce Motion on iOS, Android, and Web (`prefers-reduced-motion`).
 * Safely defaults to static rendering under minimal Node test stubs.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(getInitialReducedMotion);

  useEffect(() => {
    if (!CAN_ANIMATE) return;

    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const media = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
      media.addEventListener?.('change', onChange);
      return () => media.removeEventListener?.('change', onChange);
    }

    if (!AccessibilityApi?.isReduceMotionEnabled) return;
    let mounted = true;
    void AccessibilityApi.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduced(Boolean(enabled));
      })
      .catch(() => {});
    const subscription = AccessibilityApi.addEventListener?.('reduceMotionChanged', (enabled) => {
      if (mounted) setReduced(Boolean(enabled));
    });
    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  return reduced;
}

/**
 * Calm storybook entrance: glides gently into place like laying a bookplate card onto rag paper.
 * Resolves immediately with zero motion when Reduce Motion is enabled or during SSR/tests.
 */
export function StoryReveal({
  children,
  delay = 0,
  duration = 320,
  distance = 10,
  scaleFrom,
  style,
}: {
  children: ReactNode;
  delay?: number;
  duration?: number;
  distance?: number;
  scaleFrom?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const [settled, setSettled] = useState(false);
  const active = CAN_ANIMATE && !reduced && !settled;
  const [progress] = useState(() => (CAN_ANIMATE && !reduced ? new AnimatedApi.Value(0) : null));

  useEffect(() => {
    if (!active || !progress) return;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      progress.setValue(1);
      setSettled(true);
    };
    const easing = EasingApi?.out ? EasingApi.out(EasingApi.cubic) : undefined;
    const animation = AnimatedApi.timing(progress, {
      toValue: 1,
      duration,
      delay,
      ...(easing ? { easing } : {}),
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    const fallbackTimer = setTimeout(finish, delay + duration + 250);
    animation.start(finish);
    return () => {
      done = true;
      clearTimeout(fallbackTimer);
      animation.stop();
    };
  }, [active, progress, delay, duration]);

  if (!active || !progress) {
    return <View style={style}>{children}</View>;
  }

  const transforms: ({ translateY: ReactNative.Animated.AnimatedInterpolation<number> } | { scale: ReactNative.Animated.AnimatedInterpolation<number> })[] = [
    {
      translateY: progress.interpolate({
        inputRange: [0, 1],
        outputRange: [distance, 0],
      }),
    },
  ];
  if (scaleFrom !== undefined) {
    transforms.push({
      scale: progress.interpolate({
        inputRange: [0, 1],
        outputRange: [scaleFrom, 1],
      }),
    });
  }

  return (
    <MotionView
      style={[
        style,
        {
          opacity: progress,
          transform: transforms,
        },
      ]}>
      {children}
    </MotionView>
  );
}

/**
 * Whisper-gentle vertical float (3px over 4.6s) for decorative storybook illustrations.
 * Pauses completely when Reduce Motion is enabled.
 */
export function GentleFloat({
  children,
  amplitude = 3,
  duration = 4600,
  style,
}: {
  children: ReactNode;
  amplitude?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const active = CAN_ANIMATE && !reduced;
  const [drift] = useState(() => (active ? new AnimatedApi.Value(0) : null));

  useEffect(() => {
    if (!active || !drift || !AnimatedApi?.loop || !AnimatedApi?.sequence) return;
    const half = Math.max(800, Math.round(duration / 2));
    const easing = EasingApi?.inOut ? EasingApi.inOut(EasingApi.sin) : undefined;
    const loop = AnimatedApi.loop(
      AnimatedApi.sequence([
        AnimatedApi.timing(drift, {
          toValue: 1,
          duration: half,
          ...(easing ? { easing } : {}),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        AnimatedApi.timing(drift, {
          toValue: 0,
          duration: half,
          ...(easing ? { easing } : {}),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, drift, duration]);

  if (!active || !drift) {
    return <View style={style}>{children}</View>;
  }

  return (
    <MotionView
      style={[
        style,
        {
          transform: [
            {
              translateY: drift.interpolate({
                inputRange: [0, 1],
                outputRange: [0, -amplitude],
              }),
            },
          ],
        },
      ]}>
      {children}
    </MotionView>
  );
}

/**
 * Tactile spring press physics for stitched-linen buttons and bookplate cards.
 * Keeps the outer Pressable bounding box stable (preserving 44pt/48dp tap targets & `<Link asChild>`)
 * while smoothly depressing the inner visual face (`MotionView`) on press.
 */
export function usePressSpring({
  scaleTo = 0.98,
  translateY = 1.5,
  disabled = false,
}: {
  scaleTo?: number;
  translateY?: number;
  disabled?: boolean;
} = {}) {
  const reduced = useReducedMotion();
  const active = CAN_ANIMATE && !reduced;
  const [press] = useState(() => (active ? new AnimatedApi.Value(0) : null));

  const onPressIn = useCallback(() => {
    if (!active || !press || disabled) return;
    AnimatedApi.spring(press, {
      toValue: 1,
      tension: 340,
      friction: 22,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [active, press, disabled]);

  const onPressOut = useCallback(() => {
    if (!active || !press) return;
    AnimatedApi.spring(press, {
      toValue: 0,
      tension: 260,
      friction: 18,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [active, press]);

  const animatedStyle = active && press
    ? {
        transform: [
          {
            scale: press.interpolate({
              inputRange: [0, 1],
              outputRange: [1, scaleTo],
            }),
          },
          {
            translateY: press.interpolate({
              inputRange: [0, 1],
              outputRange: [0, translateY],
            }),
          },
        ],
      }
    : undefined;

  return {
    onPressIn,
    onPressOut,
    animatedStyle,
  };
}

/**
 * Crisp spring pop for momentary beats like the 3-2-1 recording countdown.
 * Key by the changing value (`key={countdown}`) to replay on each beat.
 */
export function CountdownPop({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const active = CAN_ANIMATE && !reduced;
  const [pop] = useState(() => (active ? new AnimatedApi.Value(0) : null));

  useEffect(() => {
    if (!active || !pop) return;
    const animation = AnimatedApi.spring(pop, {
      toValue: 1,
      tension: 210,
      friction: 14,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    animation.start();
    return () => animation.stop();
  }, [active, pop]);

  if (!active || !pop) {
    return <View style={style}>{children}</View>;
  }

  return (
    <MotionView
      style={[
        style,
        {
          opacity: pop.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }),
          transform: [
            {
              scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.68, 1] }),
            },
          ],
        },
      ]}>
      {children}
    </MotionView>
  );
}

/**
 * Soft breathing halo pulse for live recording status or inviting Story Player controls.
 */
export function BreathingHalo({
  active: pulsing = true,
  color,
  size = 14,
  style,
}: {
  active?: boolean;
  color: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const shouldPulse = CAN_ANIMATE && !reduced && pulsing;
  const [pulse] = useState(() => (CAN_ANIMATE ? new AnimatedApi.Value(0) : null));

  useEffect(() => {
    if (!shouldPulse || !pulse || !AnimatedApi?.loop || !AnimatedApi?.sequence) {
      pulse?.setValue(0);
      return;
    }
    const easing = EasingApi?.inOut ? EasingApi.inOut(EasingApi.ease) : undefined;
    const loop = AnimatedApi.loop(
      AnimatedApi.sequence([
        AnimatedApi.timing(pulse, {
          toValue: 1,
          duration: 900,
          ...(easing ? { easing } : {}),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        AnimatedApi.timing(pulse, {
          toValue: 0,
          duration: 900,
          ...(easing ? { easing } : {}),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [shouldPulse, pulse]);

  const radius = size / 2;

  return (
    <View style={[styles.haloWrap, { width: size, height: size }, style]} pointerEvents="none">
      {shouldPulse && pulse ? (
        <MotionView
          style={[
            styles.haloRing,
            {
              width: size,
              height: size,
              borderRadius: radius,
              backgroundColor: color,
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.36, 0.04] }),
              transform: [
                {
                  scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.85] }),
                },
              ],
            },
          ]}
        />
      ) : null}
      <View
        style={{
          width: Math.round(size * 0.72),
          height: Math.round(size * 0.72),
          borderRadius: radius,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  haloWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  haloRing: {
    position: 'absolute',
  },
});
