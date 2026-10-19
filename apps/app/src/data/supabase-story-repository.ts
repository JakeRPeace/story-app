import { canEditStoryTitle } from './story-title-permissions';
import type { StoryRepository, StorySummary, StoryTitleTarget, BookshelfSummary, StoryViewer } from '@/data/story-repository';
import { isFamilyAvatarKey } from '@/domain/family-setup';
import { getSupabaseClient } from '@/data/supabase-client';
import {
  mapBookshelfRecord,
  mapStoryRecord,
  type SupabaseStoryLinkRecord,
  type SupabaseStoryRecord,
} from '@/data/supabase-story-mappers';
import { sanitizeStoryTitle } from './local-manifest-core';
import { assertHostedSampleModule } from './hosted-preview';
import { STORY_MEDIA_BUCKET, STORY_MEDIA_MAX_BYTES, STORY_MEDIA_MAX_SEGMENTS, STORY_MEDIA_URL_TTL_SECONDS, storyMediaPath, type StoryMediaUpload, type StoryPublishResult } from './story-media';
import { READER_FALLBACK_NAME } from './story-summary';

const STORY_COLUMNS = 'id, created_by, story_type, title, book_title, author, prompt, created_at, media_paths';
const BOOKSHELF_COLUMNS = 'id, child_name, owner_id, child:children!children_bookshelf_id_fkey(id, name, avatar_key)';

type SupabaseReaderProfile = { user_id: string; display_name: string; avatar_key: string | null };

async function readerProfileMap(client: Awaited<ReturnType<typeof getSupabaseClient>>, rows: SupabaseStoryRecord[]) {
  const userIds = [...new Set(rows.map((row) => row.created_by).filter((id): id is string => !!id))];
  if (!userIds.length) return new Map<string, SupabaseReaderProfile>();
  try {
    const { data, error } = await client.from('profiles')
      .select('user_id, display_name, avatar_key')
      .in('user_id', userIds);
    if (error) return new Map<string, SupabaseReaderProfile>();
    return new Map((data ?? []).map((profile: SupabaseReaderProfile) => [profile.user_id, profile]));
  } catch {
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

async function playableStory(row: SupabaseStoryRecord, profile?: SupabaseReaderProfile): Promise<StorySummary> {
  const summary = applyReaderProfile(mapStoryRecord(row), profile);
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
      client.from('story_bookshelves').select('bookshelf_id, stories(id, created_by)').is('removed_at', null),
      client.from('bookshelf_members').select('bookshelf_id, user_id, role, status'),
    ]);
    if (shelvesResult.error || linksResult.error || membersResult.error) throw new Error('Could not load Your Library');

    const storyCounts = new Map<string, number>();
    for (const link of linksResult.data ?? []) {
      const storyValue = link.stories;
      const story = Array.isArray(storyValue) ? storyValue[0] : storyValue;
      if (!story) continue; // Hosted RLS applies each Bookshelf's contextual role.
      storyCounts.set(link.bookshelf_id, (storyCounts.get(link.bookshelf_id) ?? 0) + 1);
    }
    const readerCounts = new Map<string, number>();
    if (viewer.role === 'parent') {
      for (const member of membersResult.data ?? []) {
        if (member.role === 'reader' && member.status === 'active') {
          readerCounts.set(member.bookshelf_id, (readerCounts.get(member.bookshelf_id) ?? 0) + 1);
        }
      }
    }

    return (shelvesResult.data ?? []).map((row) => ({
      ...mapBookshelfRecord(row),
      recordable: row.owner_id === viewer.id || !!membersResult.data?.some((member) =>
        member.bookshelf_id === row.id && member.user_id === viewer.id && member.status === 'active' && member.role === 'reader'),
      viewerRole: row.owner_id === viewer.id ? 'parent'
        : membersResult.data?.find((member) => member.bookshelf_id === row.id && member.user_id === viewer.id && member.status === 'active')?.role,
      storyCount: storyCounts.get(row.id) ?? 0,
      ...(viewer.role === 'parent' ? { readerCount: readerCounts.get(row.id) ?? 0 } : {}),
    }));
  },

  // Visibility is enforced by hosted RLS; the viewer arg is reserved for parity with local/fixture.
  async listStories(bookshelfId: string, _viewer: StoryViewer): Promise<StorySummary[]> {
    const client = await getSupabaseClient();
    const { data, error } = await client
      .from('story_bookshelves')
      .select(`stories(${STORY_COLUMNS})`)
      .eq('bookshelf_id', bookshelfId)
      .is('removed_at', null);

    if (error) throw new Error('Could not load Stories for this Bookshelf');

    const rows = (data ?? []).map((link) => {
      const storyValue = (link as SupabaseStoryLinkRecord).stories;
      return Array.isArray(storyValue) ? storyValue[0] : storyValue;
    }).filter((row): row is SupabaseStoryRecord => !!row);
    const profiles = await readerProfileMap(client, rows);
    return rows
      .map((row) => applyReaderProfile(mapStoryRecord(row), profiles.get(row.created_by ?? '')))
      .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
  },

  async getStory(storyId: string, _viewer: StoryViewer, bookshelfId?: string): Promise<StorySummary | undefined> {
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
      const profiles = await readerProfileMap(client, [row]);
      return playableStory(row, profiles.get(row.created_by ?? ''));
    }
    const { data, error } = await client
      .from('stories')
      .select(STORY_COLUMNS)
      .eq('id', storyId)
      .maybeSingle();

    if (error) throw new Error('Could not load this Story');
    if (!data) return undefined;
    const profiles = await readerProfileMap(client, [data]);
    return playableStory(data, profiles.get(data.created_by ?? ''));
  },

  async publishStory(upload): Promise<StoryPublishResult> {
    // Reject before auth, reservations, byte reads, or uploads; keep the DEV explanation.
    assertHostedSampleModule(upload.mediaSource);
    // Keep vendor errors (which can contain URLs/tokens) out of UI and logs.
    try {
      if (!Number.isInteger(upload.fileCount) || upload.fileCount < 1 || upload.fileCount > STORY_MEDIA_MAX_SEGMENTS) throw new Error();
      const bookshelfIds = [...new Set(upload.bookshelfIds ?? [upload.bookshelfId])];
      const reservationBookshelfId = upload.reservedBookshelfId ?? upload.bookshelfId;
      if (!bookshelfIds.length || !bookshelfIds.includes(reservationBookshelfId)) throw new Error();
      const client = await getSupabaseClient();
      const { data: authData, error: authError } = await client.auth.getUser();
      if (authError || authData.user?.id !== upload.readerId) throw new Error();
      const { data: storyId, error: beginError } = await client.rpc('begin_story_upload', {
        target_bookshelf_id: reservationBookshelfId,
        target_submission_id: upload.submissionId,
      });
      if (beginError || typeof storyId !== 'string') throw new Error();

      const finalize = async (paths: string[]): Promise<StoryPublishResult> => {
        const { data: linkedBookshelfIds, error } = await client.rpc('publish_story_upload_to_bookshelves', {
          target_upload_id: storyId,
          target_media_paths: paths,
          target_bookshelf_ids: bookshelfIds,
          story_title: sanitizeStoryTitle(upload.title) ?? null,
          story_note: null,
        });
        if (error || !Array.isArray(linkedBookshelfIds) || linkedBookshelfIds.some((id: unknown) =>
          typeof id !== 'string' || !bookshelfIds.includes(id)) || new Set(linkedBookshelfIds).size !== linkedBookshelfIds.length) {
          throw new Error();
        }
        return { storyId, linkedBookshelfIds: linkedBookshelfIds as string[] };
      };

      const existing = await client.from('stories').select('id').eq('id', storyId).maybeSingle();
      if (existing.error) throw new Error();
      // A lost finalization response retries the locked RPC to get the active
      // links for these requested shelves; it never uploads over a finished Story.
      if (existing.data) {
        const paths = Array.from({ length: upload.fileCount }, (_, index) =>
          storyMediaPath(reservationBookshelfId, storyId, index));
        return await finalize(paths);
      }

      const paths: string[] = [];
      for (let index = 0; index < upload.fileCount; index++) {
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
      }
      return await finalize(paths);
    } catch {
      throw new Error('Your Story is still here. Please try again.');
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

  async deleteStory(storyId: string, viewer: StoryViewer, bookshelfId?: string): Promise<void> {
    if (viewer?.role !== 'reader' && viewer?.role !== 'parent') throw new Error('Story unavailable');
    try {
      const client = await getSupabaseClient();
      if (viewer.role === 'reader') {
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
        if (error) throw new Error();
      }
    } catch {
      throw new Error(viewer.role === 'reader'
        ? 'Could not delete this Story. Please try again.'
        : 'Could not remove this Story from this Bookshelf. Please try again.');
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
