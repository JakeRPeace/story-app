import { Link, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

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
 * Minimum 48pt for primary/secondary surfaces and 44pt for compact/quiet actions; uses subtle
 * physical press-in (translateY: 1 + tightened shadow) instead of generic opacity fade.
 */
export function LinenButton({
  label,
  variant = 'secondary',
  pill = false,
  fullWidth = false,
  accessibilityLabel,
  disabled,
  style,
  ...pressableProps
}: LinenButtonProps) {
  const isQuiet = variant === 'quiet' || variant === 'destructiveQuiet';
  const isPrimary = variant === 'primary';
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
      style={({ pressed }) => [
        styles.button,
        !isQuiet && styles.solidHeight,
        face,
        pill && styles.pill,
        fullWidth && styles.fullWidth,
        pressed && !disabled && pressedFace,
        disabled && styles.disabled,
        style,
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
  button: {
    minHeight: SpacingScale.touchTarget,
    minWidth: SpacingScale.touchTarget,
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
    transform: [{ translateY: 1 }],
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
    transform: [{ translateY: 1 }],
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
    transform: [{ translateY: 1 }],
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
    transform: [{ translateY: 1 }],
    ...Shadows?.buttonPressed,
  },
  quiet: {
    paddingHorizontal: SpacingScale.sm,
  },
  destructiveQuiet: {
    alignSelf: 'flex-start',
    paddingHorizontal: 0,
    marginTop: SpacingScale.sm,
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
