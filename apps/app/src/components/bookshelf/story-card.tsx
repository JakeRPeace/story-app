import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { StoryDate } from '@/components/bookshelf/story-date';
import { GardenArtwork } from '@/components/garden/garden-artwork';
import { FamilyAvatarMark } from '@/components/parent-setup/family-avatar-choice';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontFamily, Palette, Radii, Shadows, SpacingScale } from '@/constants/theme';
import { type StorySummary } from '@/data/story-repository';
import { useStoryDate } from '@/hooks/use-story-date';

/** Warm fallback treatments for Stories without a book cover (PRD §9.4, §13; P-04 open). */
const FALLBACK = {
  'book-reading': { background: Palette.thumbBook, foreground: Palette.thumbBookInk, badge: 'Book' },
  personal: { background: Palette.thumbPersonal, foreground: Palette.thumbPersonalInk, badge: 'Personal Story' },
} as const;

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
/** Shown when a title has no letter or digit at all. */
const NEUTRAL_COVER_GLYPH = '📖';
/** Shown instead of an initial when the Reader's name is missing (not "S" from "someone special"). */
const NEUTRAL_AVATAR_GLYPH = '👤';

/**
 * Fallback cover initial (P-04 still open): the first letter or digit after a
 * leading "The ", "A " or "An ", so "The Velveteen Rabbit" gives V and "'Twas"
 * gives T. Falls back to the first letter or digit anywhere, then a neutral glyph.
 */
export function coverInitial(title: string): string {
  const trimmed = title.trim();
  const withoutArticle = trimmed.replace(/^(the|an|a)\s+/i, '');
  const match = withoutArticle.match(LETTER_OR_DIGIT) ?? trimmed.match(LETTER_OR_DIGIT);
  return match ? match[0].toUpperCase() : NEUTRAL_COVER_GLYPH;
}

export function StoryCover({ story }: { story: StorySummary }) {
  const fallback = FALLBACK[story.type];

  if (story.coverUrl) {
    return (
      <Image
        source={{ uri: story.coverUrl }}
        style={styles.cover}
        contentFit="cover"
        accessibilityRole="image"
        accessibilityLabel={`Cover art for ${story.title}`}
        accessibilityIgnoresInvertColors
      />
    );
  }

  return (
    <View style={[styles.cover, styles.fallback, { backgroundColor: fallback.background }]}>
      <GardenArtwork
        variant={story.type === 'personal' ? 'personal-cover' : 'book-cover'}
        style={styles.fallbackArt}
      />
      {story.type === 'book-reading' && (
        <ThemedText style={[styles.fallbackGlyph, { color: fallback.foreground }]}>
          {coverInitial(story.title)}
        </ThemedText>
      )}
      <View style={styles.fallbackBadgeBackground}>
        <ThemedText type="smallBold" style={[styles.fallbackBadge, { color: fallback.foreground }]} maxFontSizeMultiplier={1.1} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
          {fallback.badge}
        </ThemedText>
      </View>
    </View>
  );
}

/**
 * Reader initial for the avatar fallback: the first letter or digit of the name,
 * or undefined when the name is missing or has none.
 */
export function readerInitial(name: string, nameMissing: boolean): string | undefined {
  if (nameMissing) return undefined;
  return name.match(LETTER_OR_DIGIT)?.[0].toUpperCase();
}

/** Hides a decorative element from VoiceOver, TalkBack and web screen readers. */
const DECORATIVE = {
  accessible: false,
  'aria-hidden': true,
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/**
 * Decorative Reader avatar: it sits beside "Read by <name>", which already
 * names the Reader, so screen readers skip it in every case.
 */
export function ReaderAvatar({
  name,
  nameMissing,
  imageUrl,
  avatarKey,
}: {
  name: string;
  nameMissing: boolean;
  imageUrl?: string;
  avatarKey?: StorySummary['readerAvatarKey'];
}) {
  if (imageUrl) {
    return (
      <Image
        source={{ uri: imageUrl }}
        style={styles.avatar}
        accessibilityIgnoresInvertColors
        {...DECORATIVE}
      />
    );
  }
  if (avatarKey) return <FamilyAvatarMark avatarKey={avatarKey} fallbackLabel={name} size={24} />;
  const initial = readerInitial(name, nameMissing);
  return (
    <View style={[styles.avatar, styles.avatarFallback]} {...DECORATIVE}>
      <ThemedText type="smallBold" style={[styles.avatarLetter, !initial && styles.avatarGlyph]}>
        {initial ?? NEUTRAL_AVATAR_GLYPH}
      </ThemedText>
    </View>
  );
}

export function StoryCard({
  story,
  bookshelfId,
  showReaderAttribution = true,
}: {
  story: StorySummary;
  bookshelfId: string;
  /** Parents keep “Read by …”; Readers omit it because they are the signed-in Recorder. */
  showReaderAttribution?: boolean;
}) {
  const date = useStoryDate(story.createdAt);
  const recoveryNotice = story.recoveryIncomplete ? "Part of this Story couldn’t be recovered." : undefined;

  return (
    <Link href={{ pathname: '/story/[id]', params: { id: story.id, bookshelfId } }} asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={[
          story.title,
          showReaderAttribution ? `read by ${story.readerName}` : undefined,
          date,
          recoveryNotice,
        ]
          .filter(Boolean)
          .join(', ')}
        style={({ pressed }) => [styles.target, pressed && styles.pressed]}>
        <ThemedView type="backgroundElement" style={styles.container}>
          <StoryCover story={story} />
          <View style={styles.details}>
            <ThemedText type="default" style={styles.title}>
              {story.title}
            </ThemedText>
            {showReaderAttribution ? (
              <View style={styles.readerRow}>
                <ReaderAvatar
                  name={story.readerName}
                  nameMissing={story.readerNameMissing}
                  imageUrl={story.readerImageUrl}
                  avatarKey={story.readerAvatarKey}
                />
                <ThemedText type="small" style={styles.meta} maxFontSizeMultiplier={1.3}>{`Read by ${story.readerName}`}</ThemedText>
              </View>
            ) : null}
            <StoryDate isoDate={story.createdAt} type="small" />
            {recoveryNotice && <ThemedText type="small" style={styles.recoveryNotice}>{recoveryNotice}</ThemedText>}
          </View>
        </ThemedView>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  target: {
    minHeight: SpacingScale.touchTarget,
    minWidth: SpacingScale.touchTarget,
  },
  container: {
    backgroundColor: Palette.card,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    flexDirection: 'row',
    gap: SpacingScale.md,
    padding: SpacingScale.md,
    borderRadius: Radii.xl,
    ...Shadows.tab,
  },
  pressed: {
    opacity: 0.7,
  },
  cover: {
    width: 64,
    height: 84,
    borderRadius: Radii.md,
  },
  fallback: {
    position: 'relative',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SpacingScale.xs / 2,
    padding: SpacingScale.xs,
  },
  fallbackArt: {
    ...StyleSheet.absoluteFill,
  },
  fallbackGlyph: {
    zIndex: 1,
    fontSize: 28,
    lineHeight: 34,
    fontFamily: FontFamily.displaySemiBold,
  },
  fallbackBadge: {
    fontSize: 10,
    lineHeight: 13,
    flexShrink: 1,
    fontFamily: FontFamily.bodySemiBold,
    textAlign: 'center',
  },
  fallbackBadgeBackground: {
    zIndex: 1,
    position: 'absolute',
    left: 3,
    right: 3,
    bottom: 3,
    alignItems: 'center',
    overflow: 'hidden',
    paddingHorizontal: 2,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: Palette.card,
  },
  details: {
    flex: 1,
    justifyContent: 'center',
    gap: SpacingScale.xs,
  },
  meta: {
    fontSize: 13,
    lineHeight: 18,
    color: Palette.muted,
    flexShrink: 1,
  },
  recoveryNotice: {
    color: Palette.error,
  },
  title: {
    fontSize: 17,
    lineHeight: 23,
    color: Palette.leaf,
    fontFamily: FontFamily.displaySemiBold,
    flexShrink: 1,
  },
  readerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.sm,
  },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: Radii.md,
  },
  avatarFallback: {
    backgroundColor: Palette.thumbPersonal,
    borderWidth: 1,
    borderColor: Palette.thumbPersonalInk,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    color: Palette.thumbPersonalInk,
  },
  avatarGlyph: {
    fontSize: 12,
    lineHeight: 16,
  },
});
