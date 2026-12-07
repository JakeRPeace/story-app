import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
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

/** `null` until a native read lands. Web can answer synchronously. */
let cachedReducedMotion: boolean | null = null;
let primingReducedMotion = false;

function readWebReducedMotion(): boolean | null {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return null;
}

function getInitialReducedMotion(): boolean | null {
  const web = readWebReducedMotion();
  if (web !== null) return web;
  return cachedReducedMotion;
}

function rememberReducedMotion(enabled: boolean) {
  cachedReducedMotion = enabled;
}

/**
 * Reads Reduce Motion as early as possible (app startup, under the splash) so the
 * first painted entrance can begin at its resting pose when the setting is on.
 */
export function primeReducedMotion(): void {
  if (primingReducedMotion || cachedReducedMotion !== null) return;
  if (!CAN_ANIMATE || Platform.OS === 'web' || typeof AccessibilityApi?.isReduceMotionEnabled !== 'function') return;
  primingReducedMotion = true;
  try {
    void AccessibilityApi.isReduceMotionEnabled()
      .then((enabled) => {
        rememberReducedMotion(Boolean(enabled));
      })
      .catch(() => {
        primingReducedMotion = false;
      });
  } catch {
    primingReducedMotion = false;
  }
}

primeReducedMotion();

/**
 * Respects OS-level Reduce Motion on iOS, Android, and Web (`prefers-reduced-motion`).
 * Until the preference is known, motion stays off so the first frame is the resting pose.
 * Safely defaults to static rendering under minimal Node test stubs.
 */
export function useReducedMotion(): boolean {
  const [preference, setPreference] = useState<boolean | null>(getInitialReducedMotion);

  useEffect(() => {
    if (!CAN_ANIMATE) return;

    const publish = (enabled: boolean) => {
      rememberReducedMotion(enabled);
      setPreference(enabled);
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const media = window.matchMedia('(prefers-reduced-motion: reduce)');
      publish(media.matches);
      const onChange = (event: MediaQueryListEvent) => publish(event.matches);
      media.addEventListener?.('change', onChange);
      return () => media.removeEventListener?.('change', onChange);
    }

    if (!AccessibilityApi?.isReduceMotionEnabled) return;
    let mounted = true;
    void AccessibilityApi.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) publish(Boolean(enabled));
      })
      .catch(() => {
        if (mounted) publish(false);
      });
    const subscription = AccessibilityApi.addEventListener?.('reduceMotionChanged', (enabled) => {
      if (mounted) publish(Boolean(enabled));
    });
    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  // Unknown stays reduced so a from-frame (opacity 0 / offset) never flashes first.
  return preference !== false;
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
  // Capture initial animation eligibility once so an animated node attached at 0 is
  // never detached later (RN 0.88 Fabric's AnimatedProps.__restoreDefaultValues()
  // reverts detached native-driven props back to their initial mount value).
  const [mountedAnimated] = useState(() => CAN_ANIMATE && !reduced);
  const [progress] = useState(() => (CAN_ANIMATE ? new AnimatedApi.Value(mountedAnimated ? 0 : 1) : null));
  const active = mountedAnimated && !reduced && !settled && progress != null;

  useEffect(() => {
    if (!progress) return;
    if (!active) {
      progress.setValue(1);
      return;
    }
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

  // Keep motionStyle stably attached at progress=1 after settling so RN Fabric never
  // calls restoreDefaultValues() back to the initial mount value. On native, keep
  // opacity untouched (always 1) and glide on transform so content can never hide.
  const motionStyle = mountedAnimated && progress
    ? {
        ...(Platform.OS === 'web' ? { opacity: progress } : {}),
        transform: [
          {
            translateY: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [distance, 0],
            }),
          },
          ...(scaleFrom === undefined
            ? []
            : [{
                scale: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [scaleFrom, 1],
                }),
              }]),
        ],
      }
    : null;

  // Always MotionView so settling does not remount focused inputs.
  return <MotionView style={motionStyle ? [style, motionStyle] : style}>{children}</MotionView>;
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
  const [drift] = useState(() => (CAN_ANIMATE ? new AnimatedApi.Value(0) : null));
  const active = CAN_ANIMATE && !reduced && drift != null;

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

  const floatStyle = active && drift
    ? {
        transform: [
          {
            translateY: drift.interpolate({
              inputRange: [0, 1],
              outputRange: [0, -amplitude],
            }),
          },
        ],
      }
    : null;

  return <MotionView style={floatStyle ? [style, floatStyle] : style}>{children}</MotionView>;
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
  // 0 is already the resting pose (scale 1, no offset).
  const [press] = useState(() => (CAN_ANIMATE ? new AnimatedApi.Value(0) : null));
  const running = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    if (!active) running.current?.stop();
    return () => {
      running.current?.stop();
      running.current = null;
    };
  }, [active]);

  const play = useCallback((toValue: number, tension: number, friction: number) => {
    if (!active || !press || typeof AnimatedApi?.spring !== 'function') return;
    running.current?.stop();
    const animation = AnimatedApi.spring(press, {
      toValue,
      tension,
      friction,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    running.current = animation;
    animation.start();
  }, [active, press]);

  const onPressIn = useCallback(() => {
    if (disabled) return;
    play(1, 340, 22);
  }, [disabled, play]);

  const onPressOut = useCallback(() => {
    play(0, 260, 18);
  }, [play]);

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
  const [pop] = useState(() => (CAN_ANIMATE ? new AnimatedApi.Value(reduced ? 1 : 0) : null));
  const active = CAN_ANIMATE && !reduced && pop != null;

  useEffect(() => {
    if (!pop) return;
    if (!active) {
      pop.setValue(1);
      return;
    }
    const animation = AnimatedApi.spring(pop, {
      toValue: 1,
      tension: 210,
      friction: 14,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    animation.start();
    return () => animation.stop();
  }, [active, pop]);

  const popStyle = active && pop
    ? {
        opacity: pop.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }),
        transform: [
          {
            scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.68, 1] }),
          },
        ],
      }
    : null;

  return <MotionView style={popStyle ? [style, popStyle] : style}>{children}</MotionView>;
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
