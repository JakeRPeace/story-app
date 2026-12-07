import type { Href } from 'expo-router';
import type { ReactNode } from 'react';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';

import {
  LinenButton,
  LinenButtonRow,
  LinenLinkButton,
  type LinenButtonVariant,
} from '@/components/ui/linen-button';

/**
 * Shared tactile buttons (delegating to LinenButton from docs/design/design-blueprint.md).
 * Preserves the PlayerButton API across all existing screens and tests.
 */
export type PlayerButtonVariant =
  | 'onMediaPrimary'
  | 'onMediaSecondary'
  | 'tertiary'
  | 'destructive'
  | 'destructiveQuiet';

const VARIANT_MAP: Record<PlayerButtonVariant, LinenButtonVariant> = {
  onMediaPrimary: 'primary',
  onMediaSecondary: 'secondary',
  tertiary: 'quiet',
  destructive: 'destructive',
  destructiveQuiet: 'destructiveQuiet',
};

type PlayerButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  label: string;
  variant?: PlayerButtonVariant;
  pill?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function PlayerButton({
  variant = 'onMediaSecondary',
  ...props
}: PlayerButtonProps) {
  return <LinenButton variant={VARIANT_MAP[variant]} {...props} />;
}

/** A PlayerButton that navigates; renders a real link on web. */
export function PlayerLinkButton({
  href,
  replace,
  dismissTo,
  onPress,
  variant = 'onMediaSecondary',
  ...buttonProps
}: Omit<PlayerButtonProps, 'accessibilityRole' | 'onPress'> & {
  href: Href;
  onPress?: () => void;
  replace?: boolean;
  dismissTo?: boolean;
}) {
  return (
    <LinenLinkButton
      href={href}
      replace={replace}
      dismissTo={dismissTo}
      onPress={onPress}
      variant={VARIANT_MAP[variant]}
      {...buttonProps}
    />
  );
}

/** Lays out a set of buttons, wrapping cleanly when narrow. */
export function PlayerButtonRow({ children, center }: { children: ReactNode; center?: boolean }) {
  return <LinenButtonRow center={center}>{children}</LinenButtonRow>;
}
