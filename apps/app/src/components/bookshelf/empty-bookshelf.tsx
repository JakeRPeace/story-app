import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

type EmptyBookshelfProps = {
  /** e.g. "Bitsy's Bookshelf" or "Your Bookshelf". */
  bookshelfName: string;
  /** Undefined when the child's name is missing; copy then says "your child". */
  childName?: string;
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
  onAddStory,
  onInvite,
}: EmptyBookshelfProps) {
  // One name check for both fallbacks, so an empty or blank name can't produce "read to ."
  const name = childName?.trim() || undefined;
  const readTo = name ?? 'your child';
  const inviteLabel = name
    ? `Invite Someone to Read to ${name}`
    : 'Invite Someone to Read to Your Child';

  return (
    <ThemedView type="backgroundElement" style={styles.container}>
      <ThemedText type="default" style={styles.heading}>
        {`${bookshelfName} is waiting for its first Story. ❤️`}
      </ThemedText>
      <ThemedText themeColor="textSecondary" style={styles.centered}>
        {`Start with a Story of your own, or invite someone special to read to ${readTo}.`}
      </ThemedText>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !onAddStory }}
        disabled={!onAddStory}
        onPress={onAddStory}
        style={({ pressed }) => [pressed && styles.pressed, !onAddStory && styles.disabled]}>
        <ThemedView type="backgroundSelected" style={styles.button}>
          <ThemedText type="smallBold">Add Your First Story</ThemedText>
        </ThemedView>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !onInvite }}
        disabled={!onInvite}
        onPress={onInvite}
        style={({ pressed }) => [pressed && styles.pressed, !onInvite && styles.disabled]}>
        <ThemedText type="small" style={styles.secondary}>
          {inviteLabel}
        </ThemedText>
      </Pressable>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
    borderRadius: Spacing.three,
  },
  heading: {
    fontWeight: 700,
    textAlign: 'center',
  },
  centered: {
    textAlign: 'center',
  },
  button: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.four,
  },
  secondary: {
    textDecorationLine: 'underline',
  },
  pressed: {
    opacity: 0.7,
  },
  disabled: {
    opacity: 0.5,
  },
});
