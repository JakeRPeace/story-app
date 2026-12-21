import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { StoryDate } from '@/components/bookshelf/story-date';
import { GardenArtwork } from '@/components/garden/garden-artwork';
import { FamilyAvatarMark } from '@/components/parent-setup/family-avatar-choice';
import { ThemedText } from '@/components/themed-text';
import { MotionView, usePressSpring } from '@/components/ui/motion';
import { StatusSeal } from '@/components/ui/status-seal';
import { FontFamily, Palette, Radii, Shadows, SpacingScale, Tactile } from '@/constants/theme';
import { type StorySummary } from '@/data/story-repository';
import { useStoryDate } from '@/hooks/use-story-date';

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/**
 * Fallback cover initial: the first letter or digit after a leading "The ", "A " or "An ",
 * so "The Velveteen Rabbit" gives V and "'Twas" gives T.
 */
export function coverInitial(title: string): string {
  const trimmed = title.trim();
  const withoutArticle = trimmed.replace(/^(the|an|a)\s+/i, '');
  const match = withoutArticle.match(LETTER_OR_DIGIT) ?? trimmed.match(LETTER_OR_DIGIT);
  return match ? match[0].toUpperCase() : '';
}

/**
 * Miniature clothbound hardcover book frame (72x96) with a subtle left spine crease
 * and grounded book shadow (docs/design/design-blueprint.md).
 */
export function StoryCover({ story, size = 'compact' }: { story: StorySummary; size?: 'compact' | 'large' }) {
  const initial = story.type === 'book-reading' ? coverInitial(story.title) : '';
  const large = size === 'large';

  return (
    <View style={[styles.bookShadowWrap, large && styles.bookShadowWrapLarge]}>
      <View style={[styles.bookFrame, large && styles.bookFrameLarge]}>
        {story.coverUrl ? (
          <Image
            source={{ uri: story.coverUrl }}
            style={styles.coverImage}
            contentFit="cover"
            accessibilityRole="image"
            accessibilityLabel={`Cover art for ${story.title}`}
            accessibilityIgnoresInvertColors
          />
        ) : (
          <View
            style={[
              styles.coverFallback,
              story.type === 'personal' ? styles.coverFallbackPersonal : styles.coverFallbackBook,
            ]}>
            <GardenArtwork
              variant={story.type === 'personal' ? 'personal-cover' : 'book-cover'}
              style={styles.fallbackArt}
            />
            {story.type === 'book-reading' && initial ? (
              <ThemedText style={[styles.fallbackInitial, large && styles.fallbackInitialLarge]}>{initial}</ThemedText>
            ) : null}
          </View>
        )}
        {/* Left clothbound spine crease & specular edge */}
        <View style={styles.spineGroove} pointerEvents="none" />
        <View style={styles.spineHighlight} pointerEvents="none" />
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
 * Decorative Reader medallion avatar beside "Read by <name>".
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
      {initial ? (
        <ThemedText type="smallBold" style={styles.avatarLetter}>
          {initial}
        </ThemedText>
      ) : (
        <View style={styles.avatarIconBox}>
          <GardenArtwork variant="icon-user" color={Palette.chestnut} />
        </View>
      )}
    </View>
  );
}

export function StoryCard({
  story,
  bookshelfId,
  showReaderAttribution = true,
  isNew = false,
}: {
  story: StorySummary;
  bookshelfId: string;
  /** Parents keep “Read by …”; Readers omit it because they are the signed-in Recorder. */
  showReaderAttribution?: boolean;
  /** Subtle brass dot shown when another Reader added a Story the viewer has not opened yet. */
  isNew?: boolean;
}) {
  const date = useStoryDate(story.createdAt);
  const recoveryNotice = story.recoveryIncomplete ? 'Part of this Story couldn’t be recovered.' : undefined;
  const spring = usePressSpring({ scaleTo: 0.985, translateY: 1.5 });

  return (
    <Link href={{ pathname: '/story/[id]', params: { id: story.id, bookshelfId } }} asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={[
          story.title,
          showReaderAttribution ? `read by ${story.readerName}` : undefined,
          date,
          isNew ? 'new' : undefined,
          recoveryNotice,
        ]
          .filter(Boolean)
          .join(', ')}
        onPressIn={spring.onPressIn}
        onPressOut={spring.onPressOut}
        style={({ pressed }) => [styles.target, pressed && styles.pressed]}>
        <MotionView style={[styles.container, spring.animatedStyle]}>
          <StoryCover story={story} />
          <View style={styles.details}>
            <View style={styles.titleRow}>
              <ThemedText type="cardTitle" style={styles.title}>
                {story.title}
              </ThemedText>
              {isNew ? (
                <View style={styles.newPill}>
                  <View style={styles.newDot} />
                  <ThemedText type="smallBold" style={styles.newPillText}>New</ThemedText>
                </View>
              ) : null}
            </View>
            {story.type === 'book-reading' && story.bookTitle && story.customTitle && story.customTitle !== story.bookTitle ? (
              <ThemedText type="small" themeColor="textSecondary" style={styles.bookSubtitle}>
                {story.bookTitle}
              </ThemedText>
            ) : null}
            {story.type === 'personal' ? (
              <StatusSeal label="Personal Story" tone="personal" style={styles.typeSeal} />
            ) : null}
            {showReaderAttribution ? (
              <View style={styles.readerRow}>
                <ReaderAvatar
                  name={story.readerName}
                  nameMissing={story.readerNameMissing}
                  imageUrl={story.readerImageUrl}
                  avatarKey={story.readerAvatarKey}
                />
                <ThemedText type="small" style={styles.meta} maxFontSizeMultiplier={1.3}>
                  {`Read by ${story.readerName}`}
                </ThemedText>
              </View>
            ) : null}
            <StoryDate isoDate={story.createdAt} type="small" />
            {recoveryNotice ? (
              <ThemedText type="small" style={styles.recoveryNotice}>
                {recoveryNotice}
              </ThemedText>
            ) : null}
          </View>
        </MotionView>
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
    ...Tactile?.bookplateCard,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.md + 2,
    padding: SpacingScale.md + 2,
  },
  pressed: {
    opacity: 0.96,
  },
  bookShadowWrap: {
    width: 72,
    height: 96,
    borderTopLeftRadius: Radii.xs,
    borderBottomLeftRadius: Radii.xs,
    borderTopRightRadius: Radii.bookEdge,
    borderBottomRightRadius: Radii.bookEdge,
    ...Shadows?.book,
  },
  bookFrame: {
    width: 72,
    height: 96,
    position: 'relative',
    overflow: 'hidden',
    borderTopLeftRadius: Radii.xs,
    borderBottomLeftRadius: Radii.xs,
    borderTopRightRadius: Radii.bookEdge,
    borderBottomRightRadius: Radii.bookEdge,
    borderWidth: 1,
    borderColor: 'rgba(47, 41, 34, 0.16)',
  },
  bookShadowWrapLarge: {
    width: 104,
    height: 138,
  },
  bookFrameLarge: {
    width: 104,
    height: 138,
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  coverFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  coverFallbackBook: {
    backgroundColor: Palette.thumbBook,
  },
  coverFallbackPersonal: {
    backgroundColor: Palette.thumbPersonal,
  },
  fallbackArt: {
    ...StyleSheet.absoluteFill,
  },
  fallbackInitial: {
    zIndex: 1,
    fontSize: 30,
    lineHeight: 36,
    color: Palette.vellum,
    fontFamily: FontFamily.displaySemiBold,
    marginBottom: 8,
  },
  fallbackInitialLarge: {
    fontSize: 42,
    lineHeight: 48,
    marginBottom: 12,
  },
  spineGroove: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 6,
    backgroundColor: 'rgba(47, 41, 34, 0.16)',
  },
  spineHighlight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 6,
    width: 1,
    backgroundColor: 'rgba(255, 253, 248, 0.34)',
  },
  details: {
    flex: 1,
    justifyContent: 'center',
    gap: SpacingScale.xs + 1,
  },
  typeSeal: {
    minHeight: 24,
    paddingHorizontal: SpacingScale.sm + 2,
    paddingVertical: 2,
  },
  meta: {
    color: Palette.muted,
    flexShrink: 1,
  },
  recoveryNotice: {
    color: Palette.errorInk,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SpacingScale.sm,
  },
  title: {
    color: Palette.leaf,
    flexShrink: 1,
  },
  newPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: SpacingScale.sm,
    paddingVertical: 2,
    borderRadius: Radii.pill,
    backgroundColor: Palette.biscuitTint,
    borderWidth: 1,
    borderColor: Palette.bevelEdge,
  },
  newDot: {
    width: 6,
    height: 6,
    borderRadius: Radii.pill,
    backgroundColor: Palette.brass,
  },
  newPillText: {
    color: Palette.chestnut,
    fontSize: 11,
    lineHeight: 14,
  },
  bookSubtitle: {
    fontFamily: FontFamily.bodyItalic,
    color: Palette.muted,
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
    borderRadius: 12,
  },
  avatarFallback: {
    backgroundColor: Palette.biscuitTint,
    borderWidth: 1,
    borderColor: Palette.bevelStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    color: Palette.chestnut,
    fontSize: 12,
    lineHeight: 15,
    fontFamily: FontFamily.displaySemiBold,
  },
  avatarIconBox: {
    width: 14,
    height: 14,
  },
});
