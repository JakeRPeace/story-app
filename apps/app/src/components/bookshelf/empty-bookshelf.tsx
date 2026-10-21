import { Pressable, StyleSheet } from 'react-native';

import { GardenArtwork } from '@/components/garden/garden-artwork';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontFamily, Palette, Radii, Shadows, SpacingScale } from '@/constants/theme';

type EmptyBookshelfProps = {
  /** e.g. "Bitsy's Bookshelf" or "Your Bookshelf". */
  bookshelfName: string;
  /** Undefined when the child's name is missing; copy then says "your child". */
  childName?: string;
  isReader?: boolean;
  onRecordStory?: () => void;
  onAddStory?: () => void;
  onInvite?: () => void;
};

/**
 * Empty Bookshelf state with the approved copy from PRD §9.4, plus a fallback
 * for a missing child name. Actions stay disabled until the recording and
 * invitation flows exist.
 */
export function EmptyBookshelf({
  bookshelfName,
  childName,
  isReader = false,
  onRecordStory,
  onAddStory,
  onInvite,
}: EmptyBookshelfProps) {
  if (isReader) {
    return (
      <ThemedView type="backgroundElement" style={styles.container}>
        <GardenArtwork variant="storybook" style={styles.artwork} />
        <ThemedText type="default" accessibilityRole="header" style={[styles.heading, styles.centered]}>
          A Story from you would make this Bookshelf even more special. ❤️
        </ThemedText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Record a Story"
          accessibilityState={{ disabled: !onRecordStory }}
          disabled={!onRecordStory}
          onPress={onRecordStory}
          style={({ pressed }) => [styles.target, pressed && styles.pressed, !onRecordStory && styles.disabled]}>
          <ThemedView type="backgroundSelected" style={styles.button}>
            <ThemedText type="smallBold" style={styles.buttonLabel}>Record a Story</ThemedText>
          </ThemedView>
        </Pressable>
      </ThemedView>
    );
  }

  // One name check for both fallbacks, so an empty or blank name can't produce "read to ."
  const name = childName?.trim() || undefined;
  const readTo = name ?? 'your child';
  const inviteLabel = name
    ? `Invite Someone to Read to ${name}`
    : 'Invite Someone to Read to Your Child';

  return (
    <ThemedView type="backgroundElement" style={styles.container}>
      <GardenArtwork variant="storybook" style={styles.artwork} />
      <ThemedText type="default" style={styles.heading}>
        {`${bookshelfName} is waiting for its first Story. ❤️`}
      </ThemedText>
      <ThemedText themeColor="textSecondary" style={styles.centered} maxFontSizeMultiplier={1.5}>
        {`Start with a Story of your own, or invite someone special to read to ${readTo}.`}
      </ThemedText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add Your First Story"
        accessibilityState={{ disabled: !onAddStory }}
        disabled={!onAddStory}
        onPress={onAddStory}
        style={({ pressed }) => [styles.target, pressed && styles.pressed, !onAddStory && styles.disabled]}>
        <ThemedView type="backgroundSelected" style={styles.button}>
          <ThemedText type="smallBold" style={styles.buttonLabel}>Add Your First Story</ThemedText>
        </ThemedView>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={inviteLabel}
        accessibilityState={{ disabled: !onInvite }}
        disabled={!onInvite}
        onPress={onInvite}
        style={({ pressed }) => [styles.textButton, pressed && styles.pressed, !onInvite && styles.disabled]}>
        <ThemedText type="small" style={styles.secondary}>
          {inviteLabel}
        </ThemedText>
      </Pressable>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  target: {
    width: '100%',
    minHeight: SpacingScale.touchTarget,
    minWidth: SpacingScale.touchTarget,
  },
  textButton: {
    width: '100%',
    backgroundColor: Palette.green,
    borderRadius: Radii.md,
    paddingVertical: SpacingScale.md,
    alignItems: 'center',
    minHeight: SpacingScale.touchTarget,
    minWidth: SpacingScale.touchTarget,
    justifyContent: 'center',
  },
  container: {
    backgroundColor: Palette.card,
    borderColor: Palette.cardBorder,
    borderWidth: 1,
    alignItems: 'center',
    gap: SpacingScale.lg,
    padding: SpacingScale.xl,
    borderRadius: Radii.xl,
    ...Shadows.tab,
  },
  heading: {
    fontFamily: FontFamily.displaySemiBold,
    textAlign: 'center',
  },
  centered: {
    fontSize: 15,
    lineHeight: 15 * 1.65,
    textAlign: 'center',
  },
  artwork: {
    width: 164,
    height: 92,
    marginBottom: -SpacingScale.xs,
  },
  button: {
    paddingVertical: 15,
    paddingHorizontal: SpacingScale.xl,
    borderRadius: Radii.md,
    minHeight: SpacingScale.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.sageButton,
    ...Shadows.button,
  },
  buttonLabel: {
    color: Palette.white,
    fontSize: 14,
    fontFamily: FontFamily.bodySemiBold,
  },
  secondary: {
    color: Palette.greenText,
    fontFamily: FontFamily.bodySemiBold,
    fontSize: 14,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
  disabled: {
    opacity: 0.5,
  },
});
