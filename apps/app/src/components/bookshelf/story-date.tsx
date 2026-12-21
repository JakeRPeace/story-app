import { StyleSheet } from 'react-native';

import { ThemedText, type ThemedTextProps } from '@/components/themed-text';
import { Palette } from '@/constants/theme';
import { formatStoryDate } from '@/data/story-repository';
import { useStoryDate } from '@/hooks/use-story-date';

type StoryDateProps = {
  isoDate: string;
  type?: ThemedTextProps['type'];
  tone?: 'light' | 'dark';
};

/**
 * A Story date in the viewer's local time zone. Until web hydration completes,
 * it renders an invisible, screen-reader-hidden placeholder of the same text
 * style (the UTC date), so the line keeps its height and nothing shifts, and
 * a wrong date is never shown.
 */
export function StoryDate({ isoDate, type = 'default', tone = 'light' }: StoryDateProps) {
  const date = useStoryDate(isoDate);

  if (date === undefined) {
    return (
      <ThemedText
        type={type}
        themeColor="textSecondary"
        style={[type === 'small' && styles.small, tone === 'dark' && styles.dark, styles.placeholder]}
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        {formatStoryDate(isoDate, 'UTC')}
      </ThemedText>
    );
  }

  return (
    <ThemedText
      type={type}
      themeColor="textSecondary"
      style={[type === 'small' && styles.small, tone === 'dark' && styles.dark]}
      maxFontSizeMultiplier={type === 'small' ? 1.3 : undefined}>
      {date}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  small: {
    fontSize: 13,
    lineHeight: 18,
    color: Palette.muted,
  },
  dark: {
    color: Palette.playerMuted,
  },
  placeholder: {
    opacity: 0,
  },
});
