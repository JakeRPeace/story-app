import { canEditStoryDetails, canEditStoryTitle } from './story-title-permissions';
import type { StoryDetailsTarget, StoryRepository, StorySummary, StoryTitleTarget, BookshelfSummary, StoryViewer, DeletedStorySummary } from '@/data/story-repository';
import { isFamilyAvatarKey } from '@/domain/family-setup';
import { getSupabaseClient } from '@/data/supabase-client';
import {
  mapBookshelfRecord,
  mapStoryRecord,
  type SupabaseStoryLinkRecord,
  type SupabaseStoryRecord,
} from '@/data/supabase-story-mappers';
import { sanitizeStoryNote, sanitizeStoryTitle } from './local-manifest-core';
import { assertHostedMediaSource } from './hosted-preview';
import { reportClientFailure, safeOperationError, withFailurePhase } from './client-failure-reporting';
import { muxUploader } from './mux-upload';
import { MUX_PUBLICATION_TIMEOUT_CAMERA_MS, MUX_PUBLICATION_TIMEOUT_SAMPLE_MS, STORY_MEDIA_BUCKET, STORY_MEDIA_MAX_BYTES, STORY_MEDIA_MAX_SEGMENTS, STORY_MEDIA_URL_TTL_SECONDS, storyMediaPath, type StoryMediaUpload, type StoryPublishResult } from './story-media';
import { READER_FALLBACK_NAME } from './story-summary';

const STORY_COLUMNS = 'id, created_by, story_type, title, note, book_title, author, prompt, created_at, media_paths';
const BOOKSHELF_COLUMNS = 'id, child_name, owner_id, child:children!children_bookshelf_id_fkey(id, name, avatar_key, photo_path)';
const STORY_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SupabaseReaderProfile = { user_id: string; display_name: string; avatar_key: string | null };

/**
 * Book/Personal selection for the publish RPC (migration 0018). Omitted when the draft has none, so
 * the call keeps the older argument shape. Cover URLs and notes are never sent.
 */
function selectionRpcArguments(selection: StoryMediaUpload['storySelection']) {
  if (selection?.type === 'book-reading' && selection.book) {
    return {
      story_type: 'book-reading',
      story_book_title: selection.book.title,
      story_author: selection.book.author ?? null,
      story_prompt: null,
    };
  }
  if (selection?.type === 'personal') {
    return { story_type: 'personal', story_book_title: null, story_author: null, story_prompt: selection.prompt ?? null };
  }
  return {};
}

/** Same selection as selectionRpcArguments, in the mux-upload request shape (migration 0019). */
function muxSelectionArguments(selection: StoryMediaUpload['storySelection']) {
  if (selection?.type === 'book-reading' && selection.book) {
    return { storyType: 'book-reading' as const, bookTitle: selection.book.title, author: selection.book.author ?? null, prompt: null };
  }
  if (selection?.type === 'personal') {
    return { storyType: 'personal' as const, bookTitle: null, author: null, prompt: selection.prompt ?? null };
  }
  return {};
}

const MUX_STATUS_POLL_INTERVAL_MS = 2000;

/** Long camera videos take longer to process than the few-second sample. */
function muxPublicationTimeoutMs(upload: StoryMediaUpload): number {
  return typeof upload.mediaSource === 'object' ? MUX_PUBLICATION_TIMEOUT_CAMERA_MS : MUX_PUBLICATION_TIMEOUT_SAMPLE_MS;
}

/** Permanent mux-upload-status failures (auth/client/config) — do not keep polling. */
export function isPermanentMuxStatusInvokeError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const context = 'context' in error ? (error as { context: unknown }).context : undefined;
  if (!(context instanceof Response)) return false;
  const status = context.status;
  if (!Number.isFinite(status)) return false;
  // 4xx and 501 are permanent; other 5xx (502/503/504) stay transient.
  if (status === 501) return true;
  return status >= 400 && status < 500;
}

async function readerProfileMap(client: Awaited<ReturnType<typeof getSupabaseClient>>, rows: SupabaseStoryRecord[]) {
  const userIds = [...new Set(rows.map((row) => row.created_by).filter((id): id is string => !!id))];
  if (!userIds.length) return new Map<string, SupabaseReaderProfile>();
  try {
    const { data, error, status } = await client.from('profiles')
      .select('user_id, display_name, avatar_key')
      .in('user_id', userIds);
    if (error) { reportClientFailure({ source: 'library.remote', phase: 'readerProfiles', error, httpStatus: status }); return new Map<string, SupabaseReaderProfile>(); }
    return new Map((data ?? []).map((profile: SupabaseReaderProfile) => [profile.user_id, profile]));
  } catch (error) {
    reportClientFailure({ source: 'library.remote', phase: 'readerProfiles', error });
    return new Map<string, SupabaseReaderProfile>();
  }
}

function applyReaderProfile(summary: StorySummary, profile?: SupabaseReaderProfile): StorySummary {
  const readerName = profile?.display_name.trim();
  return {
    ...summary,
    readerName: readerName || READER_FALLBACK_NAME,
    readerNameMissing: !readerName,
    ...(isFamilyAvatarKey(profile?.avatar_key) ? { readerAvatarKey: profile.avatar_key } : {}),
  };
}

async function waitForMuxPublication(
  client: Awaited<ReturnType<typeof getSupabaseClient>>,
  storyId: string,
  requestedBookshelfIds: string[],
  timeoutMs: number,
): Promise<StoryPublishResult> {
  const userError = 'Your Story is still here. Please try again.';
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    let terminalFailure = false;
    try {
      const { data, error } = await client.functions.invoke('mux-upload-status', { body: { storyId } });
      if (error) {
        // Auth/client/config failures never become ready by waiting; network/5xx stay transient.
        if (isPermanentMuxStatusInvokeError(error)) terminalFailure = true;
      } else if (data?.status === 'errored') {
        terminalFailure = true;
      } else if (data?.status === 'ready') {
        if (data.storyId !== storyId || !Array.isArray(data.linkedBookshelfIds) || !data.linkedBookshelfIds.length ||
          data.linkedBookshelfIds.some((id: unknown) => typeof id !== 'string' || !requestedBookshelfIds.includes(id)) ||
          new Set(data.linkedBookshelfIds).size !== data.linkedBookshelfIds.length) {
          terminalFailure = true;
        } else {
          return { storyId, linkedBookshelfIds: data.linkedBookshelfIds as string[] };
        }
      }
      // waiting/processing, transient invoke errors, and missing/malformed payloads poll until the deadline.
    } catch (cause) {
      // Permanent errors thrown while reading the Response still fail fast; other throws stay transient.
      if (isPermanentMuxStatusInvokeError(cause)) terminalFailure = true;
      // Do not log URLs, tokens, or PII.
    }
    if (terminalFailure) throw new Error(userError);
    await new Promise((resolve) => setTimeout(resolve, MUX_STATUS_POLL_INTERVAL_MS));
  }
  throw new Error(userError);
}

async function uploadWithMux(
  client: Awaited<ReturnType<typeof getSupabaseClient>>,
  upload: StoryMediaUpload,
  storyId: string,
  bookshelfIds: string[],
  reservationBookshelfId: string,
): Promise<StoryPublishResult> {
  // One Mux asset per segment, uploaded one after another in play order. A single file keeps the
  // original request shape; several send segmentCount/segmentIndex (migration 0020).
  const segmented = upload.fileCount > 1;
  const sanitizedNote = sanitizeStoryNote(upload.note);
  for (let index = 0; index < upload.fileCount; index++) {
    upload.onProgress?.({
      stage: 'uploading',
      segmentIndex: index,
      segmentCount: upload.fileCount,
      fraction: index / upload.fileCount,
    });
    const directUpload = await muxUploader.createUpload({
      bookshelfId: reservationBookshelfId,
      bookshelfIds,
      storyId,
      storyTitle: sanitizeStoryTitle(upload.title),
      ...(sanitizedNote ? { storyNote: sanitizedNote } : {}),
      ...muxSelectionArguments(upload.storySelection),
      ...(segmented ? { segmentCount: upload.fileCount, segmentIndex: index } : {}),
    });
    // A retry gets alreadyUploaded for every segment Mux already has (after a processing timeout or a
    // failure on a later segment), so only the missing segments are sent again.
    if (directUpload.alreadyUploaded) {
      upload.onProgress?.({
        stage: 'uploading',
        segmentIndex: index,
        segmentCount: upload.fileCount,
        fraction: (index + 1) / upload.fileCount,
      });
      continue;
    }
    if (upload.uploadFile) {
      // Native camera file: streamed from disk, never held in memory, no 50 MiB cap.
      if (upload.onProgress) {
        await upload.uploadFile(index, directUpload.url, (segmentFraction) => {
          upload.onProgress?.({
            stage: 'uploading',
            segmentIndex: index,
            segmentCount: upload.fileCount,
            fraction: (index + segmentFraction) / upload.fileCount,
          });
        });
      } else {
        await upload.uploadFile(index, directUpload.url);
      }
    } else {
      const bytes = await upload.readFile(index);
      if (!bytes.byteLength || bytes.byteLength > STORY_MEDIA_MAX_BYTES) throw new Error();
      const response = await fetch(directUpload.url, {
        method: 'PUT',
        headers: { 'Content-Type': 'video/mp4' },
        body: bytes,
      });
      if (!response.ok) throw Object.assign(new Error('Upload request failed'), { status: response.status, phase: 'uploadMedia' });
    }
    upload.onProgress?.({
      stage: 'uploading',
      segmentIndex: index,
      segmentCount: upload.fileCount,
      fraction: (index + 1) / upload.fileCount,
    });
  }
  upload.onProgress?.({ stage: 'processing', segmentCount: upload.fileCount });
  return waitForMuxPublication(client, storyId, bookshelfIds, muxPublicationTimeoutMs(upload));
}

async function addMuxProviders(
  client: Awaited<ReturnType<typeof getSupabaseClient>>,
  rows: SupabaseStoryRecord[],
): Promise<SupabaseStoryRecord[]> {
  // Keep default Storage reads compatible until migration 0013 is deployed and
  // the Mux preview switch is intentionally enabled.
  if (process.env.EXPO_PUBLIC_MUX_UPLOAD !== 'on' || !rows.length) return rows;
  const ids = [...new Set(rows.map((row) => row.id))];
  const { data, error, status } = await client.from('stories').select('id, media_provider').in('id', ids);
  if (error) throw withFailurePhase('storyMediaProviders', error, status);
  const providers = new Map((data ?? []).map((row) => [row.id, row.media_provider]));
  return rows.map((row) => ({ ...row, media_provider: providers.get(row.id) }));
}

async function playableStory(row: SupabaseStoryRecord, profile?: SupabaseReaderProfile): Promise<StorySummary> {
  const summary = applyReaderProfile(mapStoryRecord(row), profile);
  if (row.media_provider === 'mux') {
    const refreshPlayback = async () => {
      try {
        const client = await getSupabaseClient();
        const { data, error } = await client.functions.invoke('mux-playback-token', { body: { storyId: row.id } });
        const expiresAt = data?.expiresAt;
        if (error || typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) throw new Error();
        // `sources` is the ordered list for a multi-segment Story; `source` is the single asset.
        const candidates: unknown = data.sources !== undefined ? data.sources : [data.source];
        if (!Array.isArray(candidates) || candidates.length < 1 || candidates.length > STORY_MEDIA_MAX_SEGMENTS) throw new Error();
        const sources = candidates.map((value) => {
          const source = typeof value === 'string' ? new URL(value) : undefined;
          if (!source || source.protocol !== 'https:' || source.hostname !== 'stream.mux.com' ||
            !source.pathname.endsWith('.m3u8') || !source.searchParams.has('token')) throw new Error();
          return source.toString();
        });
        return { source: sources.length === 1 ? sources[0] : sources, expiresAt };
      } catch {
        throw new Error('Could not open this Story media');
      }
    };
    const signed = await refreshPlayback();
    return { ...summary, playbackSource: signed.source, playbackExpiresAt: signed.expiresAt, refreshPlayback };
  }
  if (!row.media_paths?.length) return summary;
  const paths = row.media_paths;
  // Every refresh signs under the current session/RLS, never a service role.
  const refreshPlayback = async () => {
    try {
      const signedAt = Date.now();
      const client = await getSupabaseClient();
      const { data, error } = await client.storage.from(STORY_MEDIA_BUCKET)
        .createSignedUrls(paths, STORY_MEDIA_URL_TTL_SECONDS);
      if (error || !data || data.length !== paths.length || data.some((item) => item.error || !item.signedUrl)) throw new Error();
      const sources = data.map((item) => item.signedUrl!);
      return { source: sources.length === 1 ? sources[0] : sources, expiresAt: signedAt + STORY_MEDIA_URL_TTL_SECONDS * 1000 };
    } catch {
      throw new Error('Could not open this Story media');
    }
  };
  const signed = await refreshPlayback();
  return { ...summary, playbackSource: signed.source, playbackExpiresAt: signed.expiresAt, refreshPlayback };
}

export const supabaseStoryRepository: StoryRepository & { publishStory(upload: StoryMediaUpload): Promise<StoryPublishResult> } = {
  async getDefaultBookshelf(): Promise<BookshelfSummary | undefined> {
    const client = await getSupabaseClient();
    const { data, error } = await client
      .from('bookshelves')
      .select(BOOKSHELF_COLUMNS)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) throw new Error('Could not load your Bookshelf');
    return data ? mapBookshelfRecord(data) : undefined;
  },

  async getBookshelf(bookshelfId: string): Promise<BookshelfSummary | undefined> {
    const client = await getSupabaseClient();
    const { data, error } = await client
      .from('bookshelves')
      .select(BOOKSHELF_COLUMNS)
      .eq('id', bookshelfId)
      .maybeSingle();

    if (error) throw new Error('Could not load this Bookshelf');
    return data ? mapBookshelfRecord(data) : undefined;
  },

  async listBookshelves(viewer: StoryViewer): Promise<BookshelfSummary[]> {
    const client = await getSupabaseClient();
    const [shelvesResult, linksResult, membersResult] = await Promise.all([
      client.from('bookshelves').select(BOOKSHELF_COLUMNS).order('created_at', { ascending: true }).order('id', { ascending: true }),
      // Count visible Stories and include owning Parents who have recorded a Story in readerCount.
      client.from('story_bookshelves').select('bookshelf_id, stories(id, created_by)').is('removed_at', null),
      client.from('bookshelf_members').select('bookshelf_id, user_id, role, status'),
    ]);
    if (shelvesResult.error) throw withFailurePhase('bookshelves', shelvesResult.error, shelvesResult.status);
    if (linksResult.error) throw withFailurePhase('story_bookshelves', linksResult.error, linksResult.status);
    if (membersResult.error) throw withFailurePhase('bookshelf_members', membersResult.error, membersResult.status);

    const storyCounts = new Map<string, number>();
    const storyCreatorsByShelf = new Map<string, Set<string>>();
    for (const link of linksResult.data ?? []) {
      const storyValue = link.stories;
      const story = Array.isArray(storyValue) ? storyValue[0] : storyValue;
      if (!story) continue; // Hosted RLS applies each Bookshelf's contextual role.
      storyCounts.set(link.bookshelf_id, (storyCounts.get(link.bookshelf_id) ?? 0) + 1);
      if (typeof story.created_by === 'string' && story.created_by) {
        let creators = storyCreatorsByShelf.get(link.bookshelf_id);
        if (!creators) {
          creators = new Set<string>();
          storyCreatorsByShelf.set(link.bookshelf_id, creators);
        }
        creators.add(story.created_by);
      }
    }
    const activeReaderIdsByShelf = new Map<string, Set<string>>();
    for (const member of membersResult.data ?? []) {
      if (member.role === 'reader' && member.status === 'active') {
        let ids = activeReaderIdsByShelf.get(member.bookshelf_id);
        if (!ids) {
          ids = new Set<string>();
          activeReaderIdsByShelf.set(member.bookshelf_id, ids);
        }
        ids.add(member.user_id);
      }
    }

    return (shelvesResult.data ?? []).map((row) => {
      const viewerRole = row.owner_id === viewer.id ? 'parent'
        : membersResult.data?.find((member) => member.bookshelf_id === row.id && member.user_id === viewer.id && member.status === 'active')?.role;
      let readerCount: number | undefined;
      if (viewerRole === 'parent') {
        const readerIds = new Set(activeReaderIdsByShelf.get(row.id) ?? []);
        if (row.owner_id && storyCreatorsByShelf.get(row.id)?.has(row.owner_id)) {
          readerIds.add(row.owner_id);
        }
        readerCount = readerIds.size;
      }
      return {
        ...mapBookshelfRecord(row),
        recordable: row.owner_id === viewer.id || !!membersResult.data?.some((member) =>
          member.bookshelf_id === row.id && member.user_id === viewer.id && member.status === 'active' && member.role === 'reader'),
        viewerRole,
        storyCount: storyCounts.get(row.id) ?? 0,
        // Reader counts are per-shelf Parent affordances, not a collapsed global role.
        ...(readerCount !== undefined ? { readerCount } : {}),
      };
    });
  },

  // Visibility is enforced by hosted RLS; the viewer arg is reserved for parity with local/fixture.
  async listStories(bookshelfId: string, _viewer: StoryViewer): Promise<StorySummary[]> {
    const client = await getSupabaseClient();
    const { data, error, status } = await client
      .from('story_bookshelves')
      .select(`stories(${STORY_COLUMNS})`)
      .eq('bookshelf_id', bookshelfId)
      .is('removed_at', null);

    if (error) throw withFailurePhase('listStories', error, status);

    const rows = (data ?? []).map((link) => {
      const storyValue = (link as SupabaseStoryLinkRecord).stories;
      return Array.isArray(storyValue) ? storyValue[0] : storyValue;
    }).filter((row): row is SupabaseStoryRecord => !!row);
    const playableRows = await addMuxProviders(client, rows);
    const profiles = await readerProfileMap(client, playableRows);
    return playableRows
      .map((row) => applyReaderProfile(mapStoryRecord(row), profiles.get(row.created_by ?? '')))
      .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
  },

  async getStory(storyId: string, _viewer: StoryViewer, bookshelfId?: string): Promise<StorySummary | undefined> {
    if (!STORY_UUID.test(storyId)) return undefined;
    const client = await getSupabaseClient();
    if (bookshelfId) {
      const { data, error } = await client
        .from('story_bookshelves')
        .select(`stories(${STORY_COLUMNS})`)
        .eq('bookshelf_id', bookshelfId)
        .eq('story_id', storyId)
        .is('removed_at', null)
        .maybeSingle();
      if (error) throw new Error('Could not load this Story');
      const linked = data as SupabaseStoryLinkRecord | null;
      const row = Array.isArray(linked?.stories) ? linked.stories[0] : linked?.stories;
      if (!row) return undefined;
      const [playableRow] = await addMuxProviders(client, [row]);
      const profiles = await readerProfileMap(client, [playableRow]);
      return playableStory(playableRow, profiles.get(playableRow.created_by ?? ''));
    }
    const { data, error } = await client
      .from('stories')
      .select(STORY_COLUMNS)
      .eq('id', storyId)
      .maybeSingle();

    if (error) throw new Error('Could not load this Story');
    if (!data) return undefined;
    const [playableRow] = await addMuxProviders(client, [data]);
    const profiles = await readerProfileMap(client, [playableRow]);
    return playableStory(playableRow, profiles.get(playableRow.created_by ?? ''));
  },

  async publishStory(upload): Promise<StoryPublishResult> {
    // Reject before auth, reservations, byte reads, or uploads; keep the DEV explanation.
    // Only the bundled sample passes by default; camera segments need EXPO_PUBLIC_CAMERA_UPLOAD=on.
    assertHostedMediaSource(upload.mediaSource);
    // Keep vendor errors (which can contain URLs/tokens) out of UI and logs.
    try {
      if (!Number.isInteger(upload.fileCount) || upload.fileCount < 1 || upload.fileCount > STORY_MEDIA_MAX_SEGMENTS) throw new Error();
      if (typeof upload.mediaSource === 'object' && upload.mediaSource.relativePaths.length !== upload.fileCount) throw new Error();
      const bookshelfIds = [...new Set(upload.bookshelfIds ?? [upload.bookshelfId])];
      const reservationBookshelfId = upload.reservedBookshelfId ?? upload.bookshelfId;
      if (!bookshelfIds.length || !bookshelfIds.includes(reservationBookshelfId)) throw new Error();
      upload.onProgress?.({ stage: 'preparing' });
      const client = await getSupabaseClient();
      const { data: authData, error: authError } = await client.auth.getUser();
      if (authError || authData.user?.id !== upload.readerId) throw new Error();
      const { data: storyId, error: beginError } = await client.rpc('begin_story_upload', {
        target_bookshelf_id: reservationBookshelfId,
        target_submission_id: upload.submissionId,
      });
      if (beginError) throw withFailurePhase('beginStoryUpload', beginError);
      if (typeof storyId !== 'string') throw new Error();

      const finalize = async (paths: string[]): Promise<StoryPublishResult> => {
        upload.onProgress?.({ stage: 'finalizing' });
        const { data: linkedBookshelfIds, error } = await client.rpc('publish_story_upload_to_bookshelves', {
          target_upload_id: storyId,
          target_media_paths: paths,
          target_bookshelf_ids: bookshelfIds,
          story_title: sanitizeStoryTitle(upload.title) ?? null,
          story_note: sanitizeStoryNote(upload.note) ?? null,
          ...selectionRpcArguments(upload.storySelection),
        });
        if (error || !Array.isArray(linkedBookshelfIds) || linkedBookshelfIds.some((id: unknown) =>
          typeof id !== 'string' || !bookshelfIds.includes(id)) || new Set(linkedBookshelfIds).size !== linkedBookshelfIds.length) {
          throw new Error();
        }
        return { storyId, linkedBookshelfIds: linkedBookshelfIds as string[] };
      };

      const muxEnabled = process.env.EXPO_PUBLIC_MUX_UPLOAD === 'on';
      const existing = muxEnabled
        ? await client.from('stories').select('id, media_provider').eq('id', storyId).maybeSingle()
        : await client.from('stories').select('id').eq('id', storyId).maybeSingle();
      if (existing.error) throw withFailurePhase('lookupUpload', existing.error, existing.status);
      if ((existing.data as { media_provider?: string } | null)?.media_provider === 'mux') {
        upload.onProgress?.({ stage: 'processing', segmentCount: upload.fileCount });
        return await waitForMuxPublication(client, storyId, bookshelfIds, muxPublicationTimeoutMs(upload));
      }
      // A lost finalization response retries the locked RPC to get the active
      // links for these requested shelves; it never uploads over a finished Story.
      if (existing.data) {
        const paths = Array.from({ length: upload.fileCount }, (_, index) =>
          storyMediaPath(reservationBookshelfId, storyId, index));
        return await finalize(paths);
      }

      // With Mux on, every segment goes to Mux (one asset each); only Mux off uses Storage.
      if (muxEnabled) {
        return await uploadWithMux(client, upload, storyId, bookshelfIds, reservationBookshelfId);
      }

      const paths: string[] = [];
      for (let index = 0; index < upload.fileCount; index++) {
        upload.onProgress?.({
          stage: 'uploading',
          segmentIndex: index,
          segmentCount: upload.fileCount,
          fraction: index / upload.fileCount,
        });
        const bytes = await upload.readFile(index);
        if (!bytes.byteLength || bytes.byteLength > STORY_MEDIA_MAX_BYTES) throw new Error();
        const path = storyMediaPath(reservationBookshelfId, storyId, index);
        const bucket = client.storage.from(STORY_MEDIA_BUCKET);
        const { error } = await bucket.upload(path, bytes, {
          contentType: 'video/mp4', cacheControl: '0',
        });
        if (error) {
          // A retry can reuse an existing object, but must never overwrite it.
          // RLS also freezes the reservation if another caller publishes now.
          const { data: uploaded, error: lookupError } = await bucket.exists(path);
          if (lookupError || !uploaded) throw new Error();
        }
        paths.push(path);
        upload.onProgress?.({
          stage: 'uploading',
          segmentIndex: index,
          segmentCount: upload.fileCount,
          fraction: (index + 1) / upload.fileCount,
        });
      }
      return await finalize(paths);
    } catch (error) {
      throw safeOperationError('Your Story is still here. Please try again.', (error && typeof error === 'object' && 'phase' in error && typeof error.phase === 'string') ? error.phase : 'publishStory', error);
    }
  },

  async updateStoryTitle(story: StoryTitleTarget, title: string | undefined, viewer: StoryViewer): Promise<void> {
    if (!canEditStoryTitle(story, viewer)) throw new Error('Only the Reader who recorded this Story can change its title.');
    const client = await getSupabaseClient();
    const { data, error } = await client.from('stories').update({ title: sanitizeStoryTitle(title) ?? null })
      .eq('id', story.id)
      .eq('created_by', viewer.id)
      .select('id')
      .maybeSingle();
    if (error || !data) throw new Error('Could not save this Story title');
  },

  async updateStoryNote(story: StoryDetailsTarget, note: string | undefined, viewer: StoryViewer): Promise<void> {
    if (!canEditStoryDetails(story, viewer)) throw new Error('Only the Reader who recorded this Story can change its note.');
    const client = await getSupabaseClient();
    const { data, error } = await client.from('stories').update({ note: sanitizeStoryNote(note) ?? null })
      .eq('id', story.id)
      .eq('created_by', viewer.id)
      .select('id')
      .maybeSingle();
    if (error || !data) throw new Error('We couldn’t save this note. Try again.');
  },

  async deleteStory(storyId: string, viewer: StoryViewer, bookshelfId?: string, creator = false): Promise<void> {
    if (viewer?.role !== 'reader' && viewer?.role !== 'parent') throw new Error('Story unavailable');
    try {
      const client = await getSupabaseClient();
      if (viewer.role === 'reader' || creator) {
        const { data, error } = await client.functions.invoke('story-cleanup', {
          body: { action: 'delete', storyId },
        });
        if (error || (data?.status !== 'scheduled' && data?.status !== 'in_progress') ||
          typeof data?.purgeAfter !== 'string' || !Number.isFinite(Date.parse(data.purgeAfter))) throw new Error();
      } else {
        if (!bookshelfId) throw new Error();
        const { error } = await client.rpc('unlink_story_from_bookshelf', {
          target_story_id: storyId,
          target_bookshelf_id: bookshelfId,
        });
        if (error) throw withFailurePhase('unlinkStory', error);
      }
    } catch (error) {
      throw safeOperationError(viewer.role === 'reader' || creator
        ? 'Could not delete this Story. Please try again.'
        : 'Could not remove this Story from this Bookshelf. Please try again.', 'deleteStory', error);
    }
  },

  async restoreStory(storyId: string, viewer: StoryViewer, bookshelfId: string): Promise<void> {
    if (viewer?.role !== 'reader' && viewer?.role !== 'parent') throw new Error('Story unavailable');
    try {
      const client = await getSupabaseClient();
      const { error } = viewer.role === 'reader'
        ? await client.rpc('restore_story_deletion', { target_story_id: storyId })
        : await client.rpc('restore_story_bookshelf_link', {
          target_story_id: storyId,
          target_bookshelf_id: bookshelfId,
        });
      if (error) throw new Error();
    } catch {
      throw new Error('Story unavailable');
    }
  },

  async listDeletedStories(viewer: StoryViewer): Promise<DeletedStorySummary[]> {
    if (viewer?.role !== 'reader' && viewer?.role !== 'parent') return [];
    const client = await getSupabaseClient();
    const { data, error } = await client.rpc('list_my_story_deletions');
    if (error || !Array.isArray(data)) throw new Error('We couldn’t load Recently Deleted Stories.');
    return data.flatMap((row: unknown) => {
      if (!row || typeof row !== 'object') return [];
      const value = row as Record<string, unknown>;
      if (typeof value.story_id !== 'string' || !STORY_UUID.test(value.story_id) ||
          typeof value.title !== 'string' || typeof value.requested_at !== 'string' ||
          typeof value.restore_until !== 'string' || !Number.isFinite(Date.parse(value.restore_until))) return [];
      return [{ id: value.story_id, title: value.title, requestedAt: value.requested_at, restoreUntil: value.restore_until }];
    });
  },

  async restoreDeletedStory(storyId: string, viewer: StoryViewer): Promise<void> {
    if ((viewer?.role !== 'reader' && viewer?.role !== 'parent') || !STORY_UUID.test(storyId)) {
      throw new Error('This Story was already restored, or is no longer available.');
    }
    const client = await getSupabaseClient();
    const { error } = await client.rpc('restore_story_deletion', { target_story_id: storyId });
    if (error?.code === '42501') throw new Error('This Story was already restored, or is no longer available.');
    if (error) throw new Error('We couldn’t restore this Story. Try again.');
  },

  async listStoryIds(): Promise<string[]> {
    const client = await getSupabaseClient();
    const { data, error } = await client.from('stories').select('id');

    if (error) throw new Error('Could not load Stories');
    return (data ?? []).map((story) => story.id);
  },

  async getNextStory(
    bookshelfId: string,
    storyId: string,
    viewer: StoryViewer,
  ): Promise<StorySummary | undefined> {
    const stories = await supabaseStoryRepository.listStories(bookshelfId, viewer);
    const currentIndex = stories.findIndex((story) => story.id === storyId);
    return currentIndex < 0 ? undefined : stories[currentIndex + 1];
  },
};
