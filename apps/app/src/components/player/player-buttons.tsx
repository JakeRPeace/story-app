import { Link, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableProps } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';

/**
 * Buttons for the Story Player. Every button is at least 44pt tall (Apple HIG,
 * WCAG 2.5.5). `themed` follows light/dark mode for use on the page; `onMedia`
 * variants sit on the dark scrim over the player.
 */
export type PlayerButtonVariant = 'themed' | 'onMediaPrimary' | 'onMediaSecondary';

type PlayerButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  label: string;
  variant?: PlayerButtonVariant;
};

export function PlayerButton({ label, variant = 'themed', ...pressableProps }: PlayerButtonProps) {
  const theme = useTheme();
  const face =
    variant === 'themed'
      ? { backgroundColor: theme.backgroundSelected }
      : variant === 'onMediaPrimary'
        ? styles.onMediaPrimary
        : styles.onMediaSecondary;
  const textColor =
    variant === 'themed' ? theme.text : variant === 'onMediaPrimary' ? Palette.ink : Palette.white;

  return (
    <Pressable
      accessibilityRole="button"
      {...pressableProps}
      style={({ pressed }) => [styles.button, face, pressed && styles.pressed]}>
      <Text style={[styles.label, { color: textColor }]}>{label}</Text>
    </Pressable>
  );
}

/** A PlayerButton that navigates; renders a real link on web. */
export function PlayerLinkButton({
  href,
  replace,
  dismissTo,
  onPress,
  ...buttonProps
}: Omit<PlayerButtonProps, 'accessibilityRole' | 'onPress'> & {
  href: Href;
  /**
   * Runs before navigating. Given to the child, not to Link: Link's own
   * `onPress` prop would replace its navigation handler on web and cause a full
   * page load; Slot composes a child handler with Link's instead.
   */
  onPress?: () => void;
  replace?: boolean;
  dismissTo?: boolean;
}) {
  return (
    <Link href={href} replace={replace} dismissTo={dismissTo} asChild>
      <PlayerButton accessibilityRole="link" {...buttonProps} onPress={onPress} />
    </Link>
  );
}

export function BackToBookshelf({ variant }: { variant?: PlayerButtonVariant }) {
  return <PlayerLinkButton href="/" dismissTo label="Back to Bookshelf" variant={variant} />;
}

/** Lays out a set of PlayerButtons, wrapping onto a new line when narrow. */
export function PlayerButtonRow({ children, center }: { children: ReactNode; center?: boolean }) {
  return <View style={[styles.row, center && styles.rowCenter]}>{children}</View>;
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radii.pill,
  },
  onMediaPrimary: {
    backgroundColor: Palette.white,
  },
  onMediaSecondary: {
    borderWidth: 1.5,
    borderColor: Palette.white,
  },
  label: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FontFamily.sansBold,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  rowCenter: {
    justifyContent: 'center',
  },
});
