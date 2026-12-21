import { router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ReaderAvatar } from '@/components/bookshelf/story-card';
import { StoryDate } from '@/components/bookshelf/story-date';
import { resolvePlayerBack, type PlayerBackAction, type PreviousRoute } from '@/components/player/player-back';
import { releasePlayerBackPrevention, setPlayerBackPreventionReleaser } from '@/components/player/player-back-prevention';
import { PlayerButton, PlayerLinkButton } from '@/components/player/player-buttons';
import { StoryPlayer } from '@/components/player/story-player';
import { StoryNote } from '@/components/story-note';
import { confirmStoryRemoval } from '@/components/confirm';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontFamily, Palette, MaxContentWidth, Radii, Shadows, SpacingScale, Tactile } from '@/constants/theme';
import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { STORY_NOTE_MAX_LENGTH, STORY_TITLE_MAX_LENGTH, useAppStories } from '@/data';
import { reportClientFailure } from '@/data/client-failure-reporting';
import { markStorySeen } from '@/data/story-seen-state';
import { canDeleteStory, canEditStoryDetails, canEditStoryTitle, canUnlinkStoryFromBookshelf, displayStoryTitle, type StorySummary } from '@/data/story-repository';
import { fixtureStoryRepository } from '@/data/story-repository';
import { addSafeAreaInset } from '@/lib/safe-area-content';

function performPlayerBackAction(action: PlayerBackAction): void {
  if (action.kind === 'back') router.back();
  else if (action.kind === 'replace') router.replace({ pathname: '/bookshelf/[id]', params: { id: action.bookshelfId } });
  else router.replace('/');
}

/** SDK 58 replaced beforeRemove with usePreventRemove for gesture/system back. */
function StoryPlayerBackGuard({
  storyId,
  bookshelfIdParam,
}: {
  storyId: string | undefined;
  bookshelfIdParam: unknown;
}) {
  const navigation = useNavigation();
  const { repository } = useAppStories();
  const { session } = useAuth();
  const viewer = resolveStoryViewer(session);
  const [released, setReleased] = useState(false);

  const resolveBackAction = useCallback(() => {
    const state = navigation.getState() as { routes: PreviousRoute[]; index: number };
    const previous = state.index > 0 ? state.routes[state.index - 1] : undefined;
    return resolvePlayerBack(previous, bookshelfIdParam, () => {
      if (!viewer || typeof storyId !== 'string') return undefined;
      return repository.listBookshelves(viewer).find((item) => repository.getStory(storyId, viewer, item.id))?.id;
    });
  }, [bookshelfIdParam, navigation, repository, storyId, viewer]);

  const shouldPrevent = !released && resolveBackAction().kind !== 'back';
  const disablePrevention = usePreventRemove(shouldPrevent, ({ data, repeat }) => {
    const type = String(data.action.type);
    if (!['GO_BACK', 'POP', 'POP_TO_TOP'].includes(type)) {
      setReleased(true);
      repeat();
      return;
    }
    const action = resolveBackAction();
    setReleased(true);
    if (action.kind === 'back') {
      repeat();
      return;
    }
    // Clears prevention via the effect-registered releaser before the custom replace.
    releasePlayerBackPrevention();
    performPlayerBackAction(action);
  });

  useEffect(() => {
    setPlayerBackPreventionReleaser(() => {
      setReleased(true);
      disablePrevention();
    });
    return () => setPlayerBackPreventionReleaser(null);
  }, [disablePrevention]);

  return null;
}

/**
 * Layout without window measurements, so web server render, hydration and native
 * all agree: the player and details share a wrapping row. When the content area
 * is at least PLAYER_BASIS + DETAILS_BASIS + gap (564px) wide, as in landscape
 * phones, tablets and desktop, they sit side by side and the 16:9 player stays
 * short enough to keep the details above the fold; narrower (portrait phones)
 * the row wraps and they stack.
 */
const PLAYER_BASIS = 320;
const DETAILS_BASIS = 220;

/** Pre-render each fixture Story for `web.output: "static"` exports. */
export async function generateStaticParams(): Promise<Record<string, string>[]> {
  return fixtureStoryRepository.listStoryIds().map((id) => ({ id }));
}

/**
 * Story Player (PRD §9.16). The originating Bookshelf scopes both access and
 * Up Next; old deep links without a shelf resolve only within accessible shelves.
 */
export default function StoryPlayerScreen() {
  const insets = useSafeAreaInsets();
  const { id, bookshelfId: requestedBookshelfId, storyTime } = useLocalSearchParams<{ id: string; bookshelfId?: string; storyTime?: string }>();
  const isStoryTime = storyTime === '1';
  const { repository, hydrated, loadError, retryLoad, hosted } = useAppStories(id);
  const [removedStory, setRemovedStory] = useState<StorySummary | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [storyRetryBusy, setStoryRetryBusy] = useState(false);
  const { session, provider: authProvider, status: authStatus, authLoadError, refresh } = useAuth();
  const libraryViewer = resolveStoryViewer(session);
  const bookshelves = libraryViewer ? repository.listBookshelves(libraryViewer) : [];
  const bookshelf = libraryViewer && id
    ? requestedBookshelfId
      ? bookshelves.find((item) => item.id === requestedBookshelfId)
      : bookshelves.find((item) => repository.getStory(id, libraryViewer, item.id))
    : undefined;
  const viewer = resolveStoryViewer(session, bookshelf?.id);
  const story = id && viewer && bookshelf ? repository.getStory(id, viewer, bookshelf.id) : undefined;
  const storyDisplayTitle = story ? displayStoryTitle(story.title) : '';
  const isStoryCreator = story && viewer ? canDeleteStory(story, viewer) : false;
  const nextStory =
    story && bookshelf && viewer
      ? repository.getNextStory(bookshelf.id, story.id, viewer)
      : undefined;
  const currentViewerId = viewer?.id;
  const storyRecordId = story?.id;
  const storyCreatorId = story?.readerId;
  useEffect(() => {
    if (!currentViewerId || !storyRecordId || !storyCreatorId || storyCreatorId === currentViewerId) return;
    void markStorySeen(currentViewerId, storyRecordId).catch(() => {});
  }, [currentViewerId, storyRecordId, storyCreatorId]);

  const showTitleEditor = !isStoryTime && Boolean(viewer && story?.titleEditable && canEditStoryTitle(story, viewer));
  const showNoteEditor = !isStoryTime && Boolean(viewer && story?.noteEditable && canEditStoryDetails(story, viewer));
  const showNoteReadonly = !isStoryTime && Boolean(viewer && story?.noteEditable && !canEditStoryDetails(story, viewer));
  const showRemoveAction = !isStoryTime && Boolean(viewer && bookshelf && story && (canDeleteStory(story, viewer) || canUnlinkStoryFromBookshelf(story, viewer, hosted)));
  const showOwnerControls = showTitleEditor || showNoteEditor || showNoteReadonly || showRemoveAction;

  const retryStoryLoad = async () => {
    if (storyRetryBusy) return;
    setStoryRetryBusy(true);
    try { await retryLoad(); }
    finally { setStoryRetryBusy(false); }
  };

  const removeStory = async () => {
    if (!story || !viewer || !bookshelf) return;
    const isCreator = canDeleteStory(story, viewer);
    if (!isCreator && !await confirmStoryRemoval(storyDisplayTitle, true, hosted)) return;
    setRemoveBusy(true);
    setRemoveError(false);
    try {
      await repository.deleteStory(story.id, viewer, bookshelf.id);
      if (isCreator) router.replace('/');
      else setRemovedStory(story);
    } catch (error) {
      reportClientFailure({ source: 'story.load', phase: 'deleteStory', error });
      setRemoveError(true);
    } finally {
      setRemoveBusy(false);
    }
  };
  const restoreRemovedStory = async () => {
    if (!removedStory || !viewer || !bookshelf) return;
    setRemoveBusy(true);
    setRemoveError(false);
    try {
      await repository.restoreStory(removedStory.id, viewer, bookshelf.id);
      setRemovedStory(null);
    } catch (error) {
      reportClientFailure({ source: 'story.load', phase: 'restoreStory', error });
      setRemoveError(true);
    } finally {
      setRemoveBusy(false);
    }
  };
  const hostedDeletion = hosted;

  return (
    <ThemedView style={styles.screen}>
      <StoryPlayerBackGuard storyId={id} bookshelfIdParam={requestedBookshelfId} />
      <SafeAreaView style={styles.screen} edges={['left', 'right']}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: addSafeAreaInset(SpacingScale.xxl, insets.bottom) },
          ]}>
          <View style={styles.content}>
            {removedStory ? (
              <View style={styles.meta}>
                <ThemedText type="subtitle" accessibilityRole="header">
                  {!(viewer && canDeleteStory(removedStory, viewer))
                    ? 'Removed from this Bookshelf'
                    : hostedDeletion ? 'Story scheduled for deletion' : 'Story deleted from this device'}
                </ThemedText>
                <ThemedText>
                  {!(viewer && canDeleteStory(removedStory, viewer))
                    ? hostedDeletion
                      ? 'Only you, the Parent, can restore this Story to this Bookshelf within 30 days.'
                      : 'This Story was removed from this Bookshelf.'
                    : hostedDeletion
                      ? 'This Story is hidden and can be restored for 30 days.'
                      : 'This Story was deleted from this device.'}
                </ThemedText>
                {hostedDeletion && <PlayerButton
                  label={removeBusy ? 'Restoring…' : 'Restore to Bookshelf'}
                  testID="restore-removed-story"
                  disabled={removeBusy || !bookshelf}
                  onPress={() => void restoreRemovedStory()}
                />}
                {removeError && <ThemedText>This Story is no longer available to restore.</ThemedText>}
                {bookshelf && <PlayerLinkButton href={{ pathname: '/bookshelf/[id]', params: { id: bookshelf.id } }} label="Back to Bookshelf" />}
              </View>
            ) : authLoadError ? (
              <View style={styles.meta}>
                <ThemedText>We couldn’t load your account.</ThemedText>
                <PlayerButton label="Try Again" testID="retry-account-access" onPress={() => { void refresh().catch(() => {}); }} />
              </View>
            ) : loadError ? (
              <View style={styles.meta}>
                <ThemedText>We couldn’t open your saved Stories.</ThemedText>
                <PlayerButton label={storyRetryBusy ? 'Trying Again…' : 'Try Again'} testID="retry-load" disabled={storyRetryBusy} onPress={() => void retryStoryLoad()} />
              </View>
            ) : null}
            {!removedStory && !authLoadError && !loadError && (!story && (!hydrated || (authProvider !== 'local' && authStatus === 'loading')) ? (
              <ThemedText>Opening your Story…</ThemedText>
            ) : story ? (
              <View style={styles.storyLayout}>
                <View style={styles.player}>
                  <StoryPlayer key={story.id} story={story} nextStory={nextStory} bookshelfId={bookshelf?.id} storyTime={isStoryTime} showNote={false} isReloading={storyRetryBusy} onRetryLoad={() => void retryStoryLoad()} />
                </View>
                <View style={styles.theatreDetails}>
                  <ThemedText type="subtitle" accessibilityRole="header" style={styles.theatreTitle}>
                    {story.title}
                  </ThemedText>
                  {story.type === 'book-reading' && story.bookTitle && story.customTitle && story.customTitle !== story.bookTitle ? (
                    <ThemedText type="small" style={styles.theatreBookSubtitle}>
                      {story.bookTitle}
                    </ThemedText>
                  ) : null}
                  <View style={styles.readerRow}>
                    <ReaderAvatar
                      name={story.readerName}
                      nameMissing={story.readerNameMissing}
                      imageUrl={story.readerImageUrl}
                      avatarKey={story.readerAvatarKey}
                    />
                    <ThemedText style={styles.theatreReadBy}>{`Read by ${story.readerName}`}</ThemedText>
                  </View>
                  <StoryDate isoDate={story.createdAt} tone="dark" />
                  <StoryNote story={story} />
                  {showOwnerControls && (
                    <View style={styles.meta}>
                      {showTitleEditor && viewer && (
                        <StoryTitleEditor
                          key={`${story.id}:${story.customTitle ?? ''}`}
                          currentTitle={story.customTitle ?? ''}
                          onSave={async (title) => {
                            await repository.updateStoryTitle(story, title || undefined, viewer);
                          }}
                        />
                      )}
                      {showNoteEditor && viewer && (
                        <StoryNoteEditor
                          key={story.id}
                          currentNote={story.note ?? ''}
                          onSave={async (note) => {
                            await repository.updateStoryNote(story, note, viewer);
                          }}
                        />
                      )}
                      {showNoteReadonly && (
                        <ThemedText testID="story-note-readonly-notice" type="small" themeColor="textSecondary">
                          Only the Reader who recorded this Story can change its note.
                        </ThemedText>
                      )}
                      {showRemoveAction && viewer && bookshelf && (
                        <>
                          <PlayerButton
                            label={removeBusy ? isStoryCreator ? 'Deleting…' : 'Removing…' : isStoryCreator ? 'Delete Story' : 'Remove from this Bookshelf'}
                            variant="destructiveQuiet"
                            testID="remove-story"
                            accessibilityLabel={isStoryCreator ? `Delete ${storyDisplayTitle}` : 'Remove from this Bookshelf'}
                            disabled={removeBusy}
                            onPress={() => {
                              if (canDeleteStory(story, viewer)) setConfirmingDelete(true);
                              else void removeStory();
                            }}
                          />
                          {confirmingDelete && canDeleteStory(story, viewer) && (
                            <View style={styles.deleteConfirmation}>
                              <ThemedText type="subtitle" accessibilityRole="header">{`Delete “${storyDisplayTitle}”?`}</ThemedText>
                              <ThemedText>It will be deleted from every Bookshelf, for everyone. You can restore it for 30 days.</ThemedText>
                              <PlayerButton
                                label="Delete Story"
                                variant="destructive"
                                testID="story-delete-confirm-delete"
                                disabled={removeBusy}
                                onPress={() => { setConfirmingDelete(false); void removeStory(); }}
                              />
                              <PlayerButton
                                label="Cancel"
                                testID="story-delete-confirm-cancel"
                                disabled={removeBusy}
                                onPress={() => setConfirmingDelete(false)}
                              />
                            </View>
                          )}
                          {removeError && <ThemedText>{isStoryCreator
                            ? 'We couldn’t delete this Story. Try again.'
                            : 'We couldn’t remove this Story. Try again.'}</ThemedText>}
                        </>
                      )}
                    </View>
                  )}
                </View>
              </View>
            ) : (
              <View style={styles.meta}>
                <ThemedText type="subtitle" accessibilityRole="header">
                  We couldn’t find this Story.
                </ThemedText>
                <ThemedText themeColor="textSecondary">
                  {viewer
                    ? 'It may have been removed from this Bookshelf.'
                    : authStatus === 'signed-out'
                      ? 'Sign in to see Stories on this Bookshelf.'
                      : 'This Story is not available to this account.'}
                </ThemedText>
                {bookshelf
                  ? <PlayerLinkButton href={{ pathname: '/bookshelf/[id]', params: { id: bookshelf.id } }} label="Back to Bookshelf" />
                  : <PlayerLinkButton href="/" label="Back to Your Library" />}
              </View>
            ))}
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function StoryTitleEditor({ currentTitle, onSave }: {
  currentTitle: string;
  onSave(title: string): Promise<void>;
}) {
  const [value, setValue] = useState(currentTitle);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const titleLength = Array.from(value).length;

  return (
    <View style={styles.titleEditor}>
      <ThemedText type="smallBold">Story title (optional)</ThemedText>
      <TextInput
        testID="story-title-edit-input"
        accessibilityLabel="Story title"
        placeholder="Give your Story a name"
        value={value}
        onChangeText={(next) => setValue(Array.from(next).slice(0, STORY_TITLE_MAX_LENGTH).join(''))}
        editable={!busy}
        maxLength={STORY_TITLE_MAX_LENGTH}
        style={styles.titleInput}
      />
      <ThemedText
        testID="story-title-edit-counter"
        type="small"
        themeColor="textSecondary"
        style={styles.titleCounter}
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${titleLength} of ${STORY_TITLE_MAX_LENGTH} characters used`}>
        {`${titleLength}/${STORY_TITLE_MAX_LENGTH}`}
      </ThemedText>
      <PlayerButton
        label={busy ? 'Saving…' : 'Save title'}
        testID="save-story-title"
        disabled={busy}
        onPress={() => {
          setBusy(true);
          setError(false);
          void onSave(value.trim()).catch((error) => { reportClientFailure({ source: 'story.load', phase: 'saveTitle', error }); setError(true); }).finally(() => setBusy(false));
        }}
      />
      {error && <ThemedText>We couldn’t save this Story title. Try again.</ThemedText>}
    </View>
  );
}

function StoryNoteEditor({ currentNote, onSave }: {
  currentNote: string;
  onSave(note: string): Promise<void>;
}) {
  const [value, setValue] = useState(currentNote);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(false);
  const noteLength = Array.from(value).length;

  return (
    <View style={styles.noteEditor}>
      <ThemedText type="smallBold">Note to your listener (optional)</ThemedText>
      <TextInput
        testID="story-note-edit-input"
        accessibilityLabel="Note to your listener (optional)"
        placeholder="Add a note for this Story"
        value={value}
        onChangeText={(next) => {
          setValue(Array.from(next).slice(0, STORY_NOTE_MAX_LENGTH).join(''));
          setSaved(false);
        }}
        editable={!busy}
        maxLength={STORY_NOTE_MAX_LENGTH}
        multiline
        textAlignVertical="top"
        style={styles.noteInput}
      />
      <ThemedText
        testID="story-note-edit-counter"
        type="small"
        themeColor="textSecondary"
        style={styles.titleCounter}
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${noteLength} of ${STORY_NOTE_MAX_LENGTH} characters used`}>
        {`${noteLength}/${STORY_NOTE_MAX_LENGTH}`}
      </ThemedText>
      <PlayerButton
        label={busy ? 'Saving…' : 'Save note'}
        testID="save-story-note"
        disabled={busy}
        onPress={() => {
          setBusy(true);
          setSaved(false);
          setError(false);
          void onSave(value).then(() => setSaved(true)).catch((error) => { reportClientFailure({ source: 'library.local', phase: 'saveNote', error }); setError(true); }).finally(() => setBusy(false));
        }}
      />
      {saved && <ThemedText accessibilityLiveRegion="polite">Note saved</ThemedText>}
      {error && <ThemedText>We couldn’t save this note. Try again.</ThemedText>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Palette.playerChrome,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: SpacingScale.gutter,
    paddingVertical: SpacingScale.xl,
  },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  storyLayout: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: SpacingScale.xl,
  },
  player: {
    flexGrow: 3,
    flexShrink: 1,
    flexBasis: PLAYER_BASIS,
  },
  theatreDetails: {
    flexGrow: 2,
    flexShrink: 1,
    flexBasis: DETAILS_BASIS,
    gap: SpacingScale.md,
  },
  theatreTitle: {
    color: Palette.playerInk,
    fontSize: 26,
    lineHeight: 32,
  },
  theatreBookSubtitle: {
    fontFamily: FontFamily.bodyItalic,
    color: Palette.playerMuted,
  },
  theatreReadBy: {
    fontFamily: FontFamily.body,
    color: Palette.playerMuted,
  },
  meta: {
    gap: SpacingScale.md,
    padding: SpacingScale.lg,
    borderRadius: Radii.xl,
    backgroundColor: Palette.vellum,
    borderWidth: 1,
    borderColor: Palette.bevelEdge,
    ...Shadows?.card,
  },
  deleteConfirmation: {
    gap: SpacingScale.sm,
    padding: SpacingScale.md,
    borderWidth: 1,
    borderColor: Palette.errorRule,
    borderRadius: Radii.lg,
    backgroundColor: Palette.errorTint,
  },
  readerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.sm,
  },
  titleEditor: {
    gap: SpacingScale.sm,
    padding: SpacingScale.md,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: Radii.lg,
    backgroundColor: Palette.card,
  },
  titleInput: {
    ...Tactile?.insetField,
    color: Palette.inkStrong,
    fontFamily: FontFamily.body,
    fontSize: 16,
  },
  noteEditor: {
    gap: SpacingScale.sm,
    padding: SpacingScale.md,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: Radii.lg,
    backgroundColor: Palette.card,
  },
  noteInput: {
    ...Tactile?.insetField,
    minHeight: 112,
    paddingTop: SpacingScale.md,
    color: Palette.inkStrong,
    fontFamily: FontFamily.body,
    fontSize: 16,
    lineHeight: 24,
    textAlignVertical: 'top',
  },
  titleCounter: {
    alignSelf: 'flex-end',
  },
});
