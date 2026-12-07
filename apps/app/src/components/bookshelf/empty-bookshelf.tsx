import { StyleSheet, View } from 'react-native';

import { GardenArtwork } from '@/components/garden/garden-artwork';
import { ThemedText } from '@/components/themed-text';
import { BookplateCard } from '@/components/ui/bookplate-card';
import { LinenButton } from '@/components/ui/linen-button';
import { GentleFloat, StoryReveal } from '@/components/ui/motion';
import { SpacingScale } from '@/constants/theme';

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
 * Empty Bookshelf state with the approved copy from PRD §9.4 on a framed letterpress bookplate.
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
      <StoryReveal distance={10} duration={340}>
        <BookplateCard framed style={styles.container}>
          <GentleFloat amplitude={3}>
            <GardenArtwork variant="storybook" style={styles.artwork} />
          </GentleFloat>
          <ThemedText type="subtitle" accessibilityRole="header" style={styles.heading}>
            A Story from you would make this Bookshelf even more special. ❤️
          </ThemedText>
          <View style={styles.actions}>
            <LinenButton
              label="Record a Story"
              variant="primary"
              pill
              fullWidth
              disabled={!onRecordStory}
              onPress={onRecordStory}
            />
          </View>
        </BookplateCard>
      </StoryReveal>
    );
  }

  const name = childName?.trim() || undefined;
  const readTo = name ?? 'your child';
  const inviteLabel = name
    ? `Invite Someone to Read to ${name}`
    : 'Invite Someone to Read to Your Child';

  return (
    <StoryReveal distance={10} duration={340}>
      <BookplateCard framed style={styles.container}>
        <GentleFloat amplitude={3}>
          <GardenArtwork variant="storybook" style={styles.artwork} />
        </GentleFloat>
        <ThemedText type="subtitle" accessibilityRole="header" style={styles.heading}>
          {`${bookshelfName} is waiting for its first Story. ❤️`}
        </ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.centered} maxFontSizeMultiplier={1.5}>
          {`Start with a Story of your own, or invite someone special to read to ${readTo}.`}
        </ThemedText>
        <View style={styles.actions}>
          <LinenButton
            label="Add Your First Story"
            variant="primary"
            fullWidth
            disabled={!onAddStory}
            onPress={onAddStory}
          />
          <LinenButton
            label={inviteLabel}
            variant="secondary"
            fullWidth
            disabled={!onInvite}
            onPress={onInvite}
          />
        </View>
      </BookplateCard>
    </StoryReveal>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: SpacingScale.lg,
    padding: SpacingScale.xl + 4,
  },
  heading: {
    textAlign: 'center',
  },
  centered: {
    fontSize: 15,
    lineHeight: 24,
    textAlign: 'center',
  },
  artwork: {
    width: 176,
    height: 98,
    marginBottom: -SpacingScale.xs,
  },
  actions: {
    width: '100%',
    gap: SpacingScale.sm + 2,
    marginTop: SpacingScale.xs,
  },
});
