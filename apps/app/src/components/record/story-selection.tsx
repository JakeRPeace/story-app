import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { GardenArtwork } from '@/components/garden/garden-artwork';
import { PlayerButton } from '@/components/player/player-buttons';
import { StoryPromptSpark } from '@/components/record/story-prompt-spark';
import { ThemedText } from '@/components/themed-text';
import { MotionView, StoryReveal, usePressSpring } from '@/components/ui/motion';
import { FontFamily, Palette, Radii, SpacingScale, Tactile } from '@/constants/theme';
import {
  containsDisallowedStoryPromptText,
  isStoryPromptsEnabled,
  sanitizeStoryPromptLine,
  STORY_PROMPT_LINE_MAX_LENGTH,
  type StoryPromptIdea,
} from '@/data/story-prompts';
import { books as curatedBooks } from '@/fixtures/family';
import type { Book, StoryType } from '@/domain/types';

const PERSONAL_STORY_PROMPTS = [
  'Something that made you smile today',
  'A story about when you were little',
  'A message for a hard day',
] as const;

export type RecordingSelection = {
  type: StoryType;
  book?: {
    title: string;
    author?: string;
    coverUrl?: string;
    source: 'curated' | 'manual';
    bookId?: string;
  };
  prompt?: string;
  /** Session-only cues from StoryPromptSpark; kept in memory and never persisted. */
  talkingPoints?: string[];
};

type SelectionStep = 'type' | 'book' | 'manual-book' | 'personal';

export function StorySelection({
  initialType,
  childName,
  storyPromptsEnabled = isStoryPromptsEnabled(),
  onContinue,
}: {
  initialType?: StoryType;
  childName?: string;
  storyPromptsEnabled?: boolean;
  onContinue: (selection: RecordingSelection) => void;
}) {
  const [step, setStep] = useState<SelectionStep>(initialType === 'book-reading'
    ? 'book'
    : initialType === 'personal' ? 'personal' : 'type');
  const [search, setSearch] = useState('');
  const [selectedBookId, setSelectedBookId] = useState<string>();
  const [manualTitle, setManualTitle] = useState('');
  const [manualAuthor, setManualAuthor] = useState('');
  const [manualPublicDomainConfirmed, setManualPublicDomainConfirmed] = useState(false);
  const [selectedPrompt, setSelectedPrompt] = useState<string>();
  const [selectedTalkingPoints, setSelectedTalkingPoints] = useState<string[]>();
  const [pendingIdea, setPendingIdea] = useState<StoryPromptIdea>();
  const [confirmDraft, setConfirmDraft] = useState('');
  const [confirmError, setConfirmError] = useState<string>();

  const normalizedSearch = search.trim().toLocaleLowerCase();
  const matchingBooks = curatedBooks.filter((book) => book.publicDomain === true
    && (!normalizedSearch || `${book.title} ${book.author ?? ''}`.toLocaleLowerCase().includes(normalizedSearch)));
  const selectedBook = curatedBooks.find((book) => book.id === selectedBookId && book.publicDomain === true);
  const normalizedManualTitle = manualTitle.trim();
  const canContinueManualBook = normalizedManualTitle.length > 0 && manualPublicDomainConfirmed;

  function chooseType(type: StoryType) {
    if (type === 'book-reading') {
      setSelectedBookId(undefined);
      setSearch('');
      setStep('book');
    } else {
      setSelectedPrompt(undefined);
      setSelectedTalkingPoints(undefined);
      setPendingIdea(undefined);
      setConfirmDraft('');
      setConfirmError(undefined);
      setStep('personal');
    }
  }

  function continueWithManualBook() {
    if (!canContinueManualBook) return;
    onContinue({
      type: 'book-reading',
      book: {
        title: normalizedManualTitle,
        ...(manualAuthor.trim() ? { author: manualAuthor.trim() } : {}),
        source: 'manual',
      },
    });
  }

  function continueWithSelectedBook() {
    if (!selectedBook) return;
    onContinue({
      type: 'book-reading',
      book: {
        title: selectedBook.title,
        ...(selectedBook.author ? { author: selectedBook.author } : {}),
        ...(selectedBook.coverUrl ? { coverUrl: selectedBook.coverUrl } : {}),
        source: 'curated',
        bookId: selectedBook.id,
      },
    });
  }

  function clearPendingIdea() {
    setPendingIdea(undefined);
    setConfirmDraft('');
    setConfirmError(undefined);
  }

  function beginConfirm(idea: StoryPromptIdea) {
    setPendingIdea(idea);
    setConfirmDraft(idea.prompt);
    setConfirmError(undefined);
  }

  function commitConfirm() {
    if (!pendingIdea) return;
    const cleaned = sanitizeStoryPromptLine(confirmDraft, STORY_PROMPT_LINE_MAX_LENGTH);
    if (!cleaned || containsDisallowedStoryPromptText(cleaned)) {
      setConfirmError('Use wording without contact details or links.');
      return;
    }
    setSelectedPrompt(cleaned);
    setSelectedTalkingPoints(pendingIdea.talkingPoints);
    clearPendingIdea();
  }

  return (
    <View style={styles.container} testID="record-story-selection">
      {step === 'type' && (
        <StoryReveal key="step-type" distance={8} duration={260} style={styles.container}>
          <ThemedText type="title" accessibilityRole="header" {...({ 'aria-level': 1 } as const)}>
            What would you like to share?
          </ThemedText>
          <ThemedText>Choose the kind of Story you would like to make.</ThemedText>
          <View style={styles.choices}>
            <StoryTypeChoice
              testID="choose-book-reading"
              artwork="choice-book"
              tone="cream"
              heading="Read a Book"
              description="Record yourself reading a public-domain book."
              onPress={() => chooseType('book-reading')}
            />
            <StoryTypeChoice
              testID="choose-personal-story"
              artwork="choice-lantern"
              tone="sage"
              heading="Tell a Story"
              description="Share a personal memory, family story, or message for the child."
              onPress={() => chooseType('personal')}
            />
          </View>
          <PlayerButton
            label="Tell a Story without a prompt"
            testID="tell-personal-story-without-prompt"
            variant="tertiary"
            onPress={() => onContinue({ type: 'personal' })}
          />
        </StoryReveal>
      )}

      {step === 'book' && (
        <StoryReveal key="step-book" distance={8} duration={260} style={styles.container}>
          <ThemedText type="title" accessibilityRole="header" {...({ 'aria-level': 1 } as const)}>
            Find your book
          </ThemedText>
          <ThemedText>Search the public-domain books available in this app.</ThemedText>
          <TextInput
            testID="public-domain-book-search"
            accessibilityLabel="Search public-domain books by title or author"
            accessibilityRole="search"
            value={search}
            onChangeText={(value) => {
              setSearch(value);
              setSelectedBookId(undefined);
            }}
            placeholder="Search by title or author"
            placeholderTextColor={Palette.muted}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            enterKeyHint="search"
            style={styles.input}
          />
          <View style={styles.bookList} accessibilityRole="radiogroup" accessibilityLabel="Available public-domain books">
            {matchingBooks.length > 0 ? matchingBooks.map((book) => (
              <BookResult
                key={book.id}
                book={book}
                selected={book.id === selectedBookId}
                onPress={() => setSelectedBookId(book.id)}
              />
            )) : (
              <ThemedText testID="book-search-empty">
                No matching books in the public-domain collection.
              </ThemedText>
            )}
          </View>
          <View style={styles.manualPrompt}>
            <ThemedText type="smallBold">Can’t find your public-domain book?</ThemedText>
            <PlayerButton
              label="Enter it manually"
              testID="open-manual-book-entry"
              variant="tertiary"
              onPress={() => setStep('manual-book')}
            />
          </View>
          <View style={styles.actions}>
            <PlayerButton label="Back" variant="tertiary" onPress={() => setStep('type')} />
            <PlayerButton
              label="Continue"
              testID="continue-book-selection"
              variant="onMediaPrimary"
              disabled={!selectedBook}
              onPress={continueWithSelectedBook}
            />
          </View>
          <SelectionDataNotice />
        </StoryReveal>
      )}

      {step === 'manual-book' && (
        <StoryReveal key="step-manual-book" distance={8} duration={260} style={styles.container}>
          <ThemedText type="title" accessibilityRole="header" {...({ 'aria-level': 1 } as const)}>
            What book are you reading?
          </ThemedText>
          <TextInput
            testID="manual-book-title"
            accessibilityLabel="Book title (required)"
            value={manualTitle}
            onChangeText={setManualTitle}
            placeholder="Book title"
            placeholderTextColor={Palette.muted}
            autoCapitalize="words"
            returnKeyType="next"
            style={styles.input}
          />
          <TextInput
            testID="manual-book-author"
            accessibilityLabel="Author (optional)"
            value={manualAuthor}
            onChangeText={setManualAuthor}
            placeholder="Author (optional)"
            placeholderTextColor={Palette.muted}
            autoCapitalize="words"
            returnKeyType="done"
            style={styles.input}
          />
          {!normalizedManualTitle && <ThemedText type="small" themeColor="textSecondary">A book title is required.</ThemedText>}
          <Pressable
            testID="manual-book-public-domain-confirmation"
            accessibilityRole="checkbox"
            accessibilityLabel="I believe this book is in the public domain"
            accessibilityHint="Required to continue with a manually entered book."
            accessibilityState={{ checked: manualPublicDomainConfirmed }}
            onPress={() => setManualPublicDomainConfirmed((confirmed) => !confirmed)}
            style={({ pressed }) => [styles.confirmation, pressed && styles.pressed]}>
            <View style={[styles.checkbox, manualPublicDomainConfirmed && styles.checkboxChecked]}>
              {manualPublicDomainConfirmed && <ThemedText style={styles.checkmark}>✓</ThemedText>}
            </View>
            <ThemedText style={styles.confirmationText}>I believe this book is in the public domain</ThemedText>
          </Pressable>
          {!manualPublicDomainConfirmed && (
            <ThemedText type="small" themeColor="textSecondary">Please confirm before continuing.</ThemedText>
          )}
          <View style={styles.actions}>
            <PlayerButton label="Back to book search" variant="tertiary" onPress={() => setStep('book')} />
            <PlayerButton
              label="Continue"
              testID="continue-manual-book"
              variant="onMediaPrimary"
              disabled={!canContinueManualBook}
              onPress={continueWithManualBook}
            />
          </View>
          <SelectionDataNotice />
        </StoryReveal>
      )}

      {step === 'personal' && (
        <StoryReveal key="step-personal" distance={8} duration={260} style={styles.container}>
          <ThemedText type="title" accessibilityRole="header" {...({ 'aria-level': 1 } as const)}>
            What story would you like to tell?
          </ThemedText>
          <ThemedText>Choose an optional prompt, or continue with your own story.</ThemedText>
          <View style={styles.promptList} accessibilityRole="radiogroup" accessibilityLabel="Optional personal story prompt">
            <PromptChoice
              prompt="No prompt — I’ll tell my own story."
              tone="cream"
              selected={selectedPrompt === undefined}
              onPress={() => {
                setSelectedPrompt(undefined);
                setSelectedTalkingPoints(undefined);
                clearPendingIdea();
              }}
            />
            {[childName ? `A favorite memory with ${childName}` : 'A favorite memory together', ...PERSONAL_STORY_PROMPTS].map((prompt, index) => (
              <PromptChoice
                key={prompt}
                prompt={prompt}
                tone={index % 3 === 0 ? 'blush' : index % 3 === 1 ? 'sage' : 'cream'}
                selected={selectedPrompt === prompt}
                onPress={() => {
                  setSelectedPrompt(prompt);
                  setSelectedTalkingPoints(undefined);
                  clearPendingIdea();
                }}
              />
            ))}
          </View>
          {storyPromptsEnabled && (
            <StoryPromptSpark
              selectedPrompt={selectedPrompt}
              onSelectIdea={beginConfirm}
            />
          )}
          {pendingIdea && (
            <StoryReveal distance={8} duration={240}>
              <View style={styles.confirmIdeaCard}>
                <ThemedText type="subtitle" accessibilityRole="header">Edit this idea</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Change the wording if you want. It becomes your story prompt only after you use it.
                </ThemedText>
                <TextInput
                  testID="story-prompt-confirm-input"
                  accessibilityLabel="Edit the story idea before using it"
                  value={confirmDraft}
                  onChangeText={(value) => {
                    setConfirmDraft(Array.from(value).slice(0, STORY_PROMPT_LINE_MAX_LENGTH).join(''));
                    setConfirmError(undefined);
                  }}
                  multiline
                  maxLength={STORY_PROMPT_LINE_MAX_LENGTH}
                  textAlignVertical="top"
                  selectionColor={Palette.moss}
                  style={styles.confirmIdeaInput}
                />
                <View style={styles.talkingPoints}>
                  {pendingIdea.talkingPoints.map((point, pointIndex) => (
                    <ThemedText key={`confirm-point-${pointIndex}`} type="small" style={styles.talkingPointText}>
                      {`• ${point}`}
                    </ThemedText>
                  ))}
                </View>
                {confirmError && (
                  <ThemedText type="small" style={styles.errorText} testID="story-prompt-confirm-error">
                    {confirmError}
                  </ThemedText>
                )}
                <View style={styles.confirmActions}>
                  <PlayerButton
                    label="Cancel"
                    testID="story-prompt-confirm-cancel"
                    variant="tertiary"
                    onPress={clearPendingIdea}
                  />
                  <PlayerButton
                    label="Use this idea"
                    testID="story-prompt-confirm-use"
                    variant="onMediaPrimary"
                    onPress={commitConfirm}
                  />
                </View>
              </View>
            </StoryReveal>
          )}
          <ThemedText type="small" themeColor="textSecondary">A Story title is optional and can be added after recording.</ThemedText>
          <View style={styles.actions}>
            <PlayerButton label="Back" variant="tertiary" onPress={() => setStep('type')} />
            <PlayerButton
              label="Continue"
              testID="continue-personal-selection"
              variant="onMediaPrimary"
              onPress={() => onContinue({
                type: 'personal',
                ...(selectedPrompt ? { prompt: selectedPrompt } : {}),
                ...(selectedTalkingPoints?.length ? { talkingPoints: selectedTalkingPoints } : {}),
              })}
            />
          </View>
          <SelectionDataNotice />
        </StoryReveal>
      )}

    </View>
  );
}

function StoryTypeChoice({
  testID,
  artwork,
  tone = 'cream',
  heading,
  description,
  onPress,
}: {
  testID: string;
  artwork: 'choice-book' | 'choice-lantern';
  tone?: 'cream' | 'sage';
  heading: string;
  description: string;
  onPress: () => void;
}) {
  const spring = usePressSpring({ scaleTo: 0.985, translateY: 1.25 });
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${heading}. ${description}`}
      onPress={onPress}
      onPressIn={spring.onPressIn}
      onPressOut={spring.onPressOut}>
      {({ pressed }) => (
        <MotionView style={[styles.typeChoice, tone === 'sage' ? styles.typeChoiceSage : styles.typeChoiceCream, pressed && styles.pressed, spring.animatedStyle]}>
          <GardenArtwork variant={artwork} style={styles.choiceArt} />
          <View style={styles.choiceText}>
            <ThemedText type="cardTitle" accessibilityRole="header" style={styles.choiceHeading}>{heading}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.choiceCopy}>{description}</ThemedText>
          </View>
        </MotionView>
      )}
    </Pressable>
  );
}

function SelectionDataNotice() {
  return (
    <ThemedText type="small" themeColor="textSecondary" testID="selection-data-notice">
      Your Story type, book, and prompt are saved with this draft on this phone.
    </ThemedText>
  );
}

function BookResult({ book, selected, onPress }: { book: Book; selected: boolean; onPress: () => void }) {
  const author = book.author?.trim() || 'Author not listed';
  const spring = usePressSpring({ scaleTo: 0.985, translateY: 1.5 });
  return (
    <Pressable
      testID={`book-result-${book.id.replace(/[^A-Za-z0-9_-]/g, '-')}`}
      accessibilityRole="radio"
      accessibilityLabel={`${book.title}, ${author}`}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      onPressIn={spring.onPressIn}
      onPressOut={spring.onPressOut}>
      {({ pressed }) => (
        <MotionView style={[styles.bookResult, selected && styles.selectedOption, pressed && styles.pressed, spring.animatedStyle]}>
          <BookCover title={book.title} coverUrl={book.coverUrl} />
          <View style={styles.bookMetadata}>
            <ThemedText type="subtitle">{book.title}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{author}</ThemedText>
          </View>
          <View style={[styles.radio, selected && styles.radioSelected]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {selected && <View style={styles.radioDot} />}
          </View>
        </MotionView>
      )}
    </Pressable>
  );
}

function PromptChoice({ prompt, tone = 'cream', selected, onPress }: { prompt: string; tone?: 'cream' | 'blush' | 'sage'; selected: boolean; onPress: () => void }) {
  const spring = usePressSpring({ scaleTo: 0.985, translateY: 1.25 });
  const toneStyle = tone === 'blush' ? styles.promptBlush : tone === 'sage' ? styles.promptSage : styles.promptCream;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={prompt}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      onPressIn={spring.onPressIn}
      onPressOut={spring.onPressOut}>
      {({ pressed }) => (
        <MotionView style={[styles.promptChoice, toneStyle, selected && styles.selectedOption, pressed && styles.pressed, spring.animatedStyle]}>
          <ThemedText style={styles.promptText}>{prompt}</ThemedText>
          <View style={[styles.radio, selected && styles.radioSelected]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {selected && <View style={styles.radioDot} />}
          </View>
        </MotionView>
      )}
    </Pressable>
  );
}

function BookCover({ title, coverUrl }: { title: string; coverUrl?: string }) {
  if (coverUrl) {
    return (
      <Image
        source={{ uri: coverUrl }}
        style={styles.bookCover}
        contentFit="cover"
        accessibilityIgnoresInvertColors
        accessible={false}
      />
    );
  }

  return (
    <View style={[styles.bookCover, styles.bookCoverFallback]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <GardenArtwork variant="book-cover" style={styles.bookCoverArt} />
      <ThemedText style={styles.bookInitial}>{coverInitial(title)}</ThemedText>
      <View style={styles.bookBadge}>
        <ThemedText type="smallBold" style={styles.bookBadgeText}>Book</ThemedText>
      </View>
    </View>
  );
}

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const NEUTRAL_COVER_GLYPH = '📖';

function coverInitial(title: string): string {
  const trimmed = title.trim();
  const withoutArticle = trimmed.replace(/^(the|an|a)\s+/i, '');
  const match = withoutArticle.match(LETTER_OR_DIGIT) ?? trimmed.match(LETTER_OR_DIGIT);
  return match ? match[0].toUpperCase() : NEUTRAL_COVER_GLYPH;
}

const styles = StyleSheet.create({
  container: {
    gap: SpacingScale.lg,
  },
  choices: {
    gap: SpacingScale.md + 2,
  },
  typeChoice: {
    ...Tactile?.bookplateCard,
    minHeight: 88,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderRadius: 15,
  },
  typeChoiceCream: {
    backgroundColor: Palette.vellum,
    borderColor: Palette.bevelEdge,
  },
  typeChoiceSage: {
    backgroundColor: Palette.sageSoft,
    borderColor: Palette.sageWash,
  },
  choiceArt: {
    width: 52,
    height: 52,
    flexShrink: 0,
  },
  choiceText: {
    flex: 1,
    gap: 3,
  },
  choiceHeading: {
    textAlign: 'left',
  },
  choiceCopy: {
    textAlign: 'left',
  },
  bookList: {
    gap: SpacingScale.sm + 2,
  },
  bookResult: {
    ...Tactile?.bookplateCard,
    minHeight: 88,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.md,
    padding: SpacingScale.md,
  },
  selectedOption: {
    borderColor: Palette.moss,
    borderBottomColor: Palette.moss,
    borderWidth: 2,
    backgroundColor: Palette.meadowTint,
  },
  bookMetadata: {
    flex: 1,
    gap: SpacingScale.xs,
  },
  bookCover: {
    width: 54,
    height: 70,
    borderRadius: Radii.sm,
    overflow: 'hidden',
    backgroundColor: Palette.thumbBook,
  },
  bookCoverFallback: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bookCoverArt: {
    ...StyleSheet.absoluteFill,
    opacity: 0.25,
  },
  bookInitial: {
    color: Palette.thumbBookInk,
    fontFamily: FontFamily.displaySemiBold,
    fontSize: 24,
    lineHeight: 30,
  },
  bookBadge: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: Radii.xs,
    backgroundColor: Palette.vellum,
  },
  bookBadgeText: {
    color: Palette.meadowInk,
    fontSize: 10,
    lineHeight: 12,
  },
  manualPrompt: {
    ...Tactile?.bookplateCard,
    backgroundColor: Palette.vellum,
    alignItems: 'flex-start',
    gap: SpacingScale.xs,
    padding: SpacingScale.md + 2,
  },
  confirmIdeaCard: {
    ...Tactile?.bookplateCard,
    backgroundColor: Palette.card,
    borderColor: Palette.mossBorder,
    gap: SpacingScale.md,
    padding: SpacingScale.lg,
  },
  confirmIdeaInput: {
    ...Tactile?.insetField,
    width: '100%',
    minHeight: 84,
    paddingTop: SpacingScale.md,
    color: Palette.inkStrong,
    fontFamily: FontFamily.body,
    fontSize: 16,
    lineHeight: 24,
  },
  confirmActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: SpacingScale.sm,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SpacingScale.sm,
  },
  promptList: {
    gap: SpacingScale.sm + 2,
  },
  talkingPoints: {
    gap: SpacingScale.xs,
    paddingLeft: SpacingScale.md,
    borderLeftWidth: 2.5,
    borderLeftColor: Palette.chestnut,
  },
  talkingPointText: {
    color: Palette.muted,
    fontFamily: FontFamily.bodyItalic,
  },
  errorText: {
    color: Palette.errorInk,
    fontFamily: FontFamily.bodyMedium,
  },
  promptChoice: {
    ...Tactile?.bookplateCard,
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SpacingScale.md,
    paddingHorizontal: SpacingScale.lg,
    paddingVertical: SpacingScale.md,
    borderRadius: 14,
  },
  promptCream: {
    backgroundColor: Palette.vellum,
    borderColor: Palette.bevelEdge,
  },
  promptBlush: {
    backgroundColor: Palette.blushSoft,
    borderColor: Palette.blushBorder,
  },
  promptSage: {
    backgroundColor: Palette.sageSoft,
    borderColor: Palette.sageWash,
  },
  promptText: {
    flex: 1,
    fontWeight: '500',
    color: Palette.inkStrong,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: Palette.bevelStrong,
    backgroundColor: Palette.card,
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioSelected: {
    borderColor: Palette.moss,
  },
  radioDot: {
    width: 11,
    height: 11,
    borderRadius: Radii.pill,
    backgroundColor: Palette.moss,
  },
  input: {
    ...Tactile?.insetField,
    color: Palette.inkStrong,
    fontFamily: FontFamily.body,
    fontSize: 16,
    lineHeight: 24,
  },
  confirmation: {
    ...Tactile?.bookplateCard,
    minHeight: SpacingScale.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.md,
    padding: SpacingScale.md,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderWidth: 1.5,
    borderColor: Palette.bevelStrong,
    borderRadius: Radii.pill,
    backgroundColor: Palette.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    borderColor: Palette.moss,
    backgroundColor: Palette.moss,
  },
  checkmark: {
    color: Palette.card,
    fontFamily: FontFamily.bodyBold,
  },
  confirmationText: {
    flex: 1,
  },
  pressed: {
    opacity: 0.96,
  },
});
