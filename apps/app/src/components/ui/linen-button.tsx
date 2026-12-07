import { Link, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { MotionView, usePressSpring } from '@/components/ui/motion';
import { FontFamily, Palette, Radii, Shadows, SpacingScale, Tactile } from '@/constants/theme';

export type LinenButtonVariant =
  | 'primary'
  | 'secondary'
  | 'meadow'
  | 'quiet'
  | 'destructive'
  | 'destructiveQuiet';

export type LinenButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  label: string;
  variant?: LinenButtonVariant;
  pill?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Tactile stitched-linen / pressed-vellum button primitive (docs/design/design-blueprint.md).
 * Minimum 48pt for primary/secondary surfaces and 44pt for compact/quiet actions; uses spring-driven
 * physical press-in on the inner visual face while keeping the outer Pressable hit area stable.
 */
export function LinenButton({
  label,
  variant = 'secondary',
  pill = false,
  fullWidth = false,
  accessibilityLabel,
  disabled,
  style,
  onPressIn,
  onPressOut,
  ...pressableProps
}: LinenButtonProps) {
  const isQuiet = variant === 'quiet' || variant === 'destructiveQuiet';
  const isPrimary = variant === 'primary';
  const spring = usePressSpring({
    scaleTo: isQuiet ? 0.985 : 0.978,
    translateY: isQuiet ? 0.75 : 1.5,
    disabled: Boolean(disabled),
  });
  const face = isPrimary
    ? styles.primary
    : variant === 'secondary'
      ? styles.secondary
      : variant === 'meadow'
        ? styles.meadow
        : variant === 'destructive'
          ? styles.destructive
          : variant === 'destructiveQuiet'
            ? styles.destructiveQuiet
            : styles.quiet;
  const pressedFace = isPrimary
    ? styles.primaryPressed
    : variant === 'secondary'
      ? styles.secondaryPressed
      : variant === 'meadow'
        ? styles.meadowPressed
        : variant === 'destructive'
          ? styles.destructivePressed
          : styles.quietPressed;
  const textColor = isPrimary
    ? Palette.card
    : variant === 'secondary'
      ? Palette.leaf
      : variant === 'meadow'
        ? Palette.meadowInk
        : variant === 'destructive' || variant === 'destructiveQuiet'
          ? Palette.errorInk
          : Palette.muted;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={disabled ? { disabled: true } : undefined}
      disabled={disabled}
      {...pressableProps}
      onPressIn={(event) => {
        spring.onPressIn();
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        spring.onPressOut();
        onPressOut?.(event);
      }}
      style={[
        styles.target,
        !isQuiet && styles.solidHeight,
        variant === 'destructiveQuiet' && styles.destructiveQuietTarget,
        fullWidth && styles.fullWidth,
        style,
      ]}>
      {({ pressed }) => (
        <MotionView
          style={[
            styles.button,
            !isQuiet && styles.solidHeight,
            face,
            pill && styles.pill,
            fullWidth && styles.fullWidth,
            pressed && !disabled && pressedFace,
            disabled && styles.disabled,
            spring.animatedStyle,
          ]}>
          {isPrimary ? (
            <View
              pointerEvents="none"
              style={[styles.stitchRing, pill && styles.stitchRingPill]}
            />
          ) : null}
          <Text
            style={[
              styles.label,
              isQuiet && styles.quietLabel,
              { color: textColor },
            ]}>
            {label}
          </Text>
        </MotionView>
      )}
    </Pressable>
  );
}

/** A LinenButton that navigates; renders a real link on web. */
export function LinenLinkButton({
  href,
  replace,
  dismissTo,
  onPress,
  ...buttonProps
}: Omit<LinenButtonProps, 'accessibilityRole' | 'onPress'> & {
  href: Href;
  onPress?: () => void;
  replace?: boolean;
  dismissTo?: boolean;
}) {
  return (
    <Link href={href} replace={replace} dismissTo={dismissTo} asChild>
      <LinenButton accessibilityRole="link" {...buttonProps} onPress={onPress} />
    </Link>
  );
}

/** Wraps LinenButtons cleanly with calm spacing. */
export function LinenButtonRow({ children, center }: { children: ReactNode; center?: boolean }) {
  return <View style={[styles.row, center && styles.rowCenter]}>{children}</View>;
}

const styles = StyleSheet.create({
  target: {
    minHeight: SpacingScale.touchTarget,
    minWidth: SpacingScale.touchTarget,
  },
  button: {
    minHeight: SpacingScale.touchTarget,
    minWidth: SpacingScale.touchTarget,
    alignSelf: 'stretch',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: SpacingScale.md,
    paddingHorizontal: SpacingScale.xl - 4,
    borderRadius: Radii.lg,
    position: 'relative',
  },
  solidHeight: {
    minHeight: 48,
  },
  pill: {
    borderRadius: Radii.pill,
    paddingHorizontal: SpacingScale.xl + 4,
  },
  fullWidth: {
    width: '100%',
  },
  primary: {
    ...Tactile?.primaryButtonSurface,
  },
  primaryPressed: {
    backgroundColor: Palette.mossPressed,
    ...Shadows?.buttonPressed,
  },
  stitchRing: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: Radii.lg - 3,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 253, 248, 0.22)',
  },
  stitchRingPill: {
    borderRadius: Radii.pill,
  },
  secondary: {
    ...Tactile?.secondaryButtonSurface,
  },
  secondaryPressed: {
    backgroundColor: Palette.vellumButtonPressed,
    ...Shadows?.buttonPressed,
  },
  meadow: {
    backgroundColor: Palette.meadowTint,
    borderWidth: 1,
    borderColor: Palette.sageWash,
    borderBottomWidth: 1.5,
    borderBottomColor: Palette.sage,
    ...Shadows?.vellumButton,
  },
  meadowPressed: {
    backgroundColor: '#D6E2CB',
    ...Shadows?.buttonPressed,
  },
  destructive: {
    backgroundColor: Palette.errorTint,
    borderWidth: 1,
    borderColor: Palette.errorRule,
    borderBottomWidth: 1.5,
    borderBottomColor: '#9E6159',
    ...Shadows?.vellumButton,
  },
  destructivePressed: {
    backgroundColor: '#EAD2CA',
    ...Shadows?.buttonPressed,
  },
  quiet: {
    paddingHorizontal: SpacingScale.sm,
  },
  destructiveQuietTarget: {
    alignSelf: 'flex-start',
    marginTop: SpacingScale.sm,
  },
  destructiveQuiet: {
    paddingHorizontal: 0,
  },
  quietPressed: {
    opacity: 0.68,
  },
  disabled: {
    opacity: 0.48,
  },
  label: {
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: 0.2,
    fontFamily: FontFamily.bodySemiBold,
    textAlign: 'center',
  },
  quietLabel: {
    fontSize: 14,
    textDecorationLine: 'underline',
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SpacingScale.sm,
  },
  rowCenter: {
    justifyContent: 'center',
  },
});
