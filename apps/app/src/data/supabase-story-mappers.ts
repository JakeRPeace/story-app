import type { BookshelfSummary, StorySummary } from './story-repository';
import { sanitizeStoryNote, sanitizeStoryTitle } from './local-manifest-core';
import {
  bookshelfName,
  displayStoryTitle,
  normalizeStoryFallbackTitle,
  PERSONAL_STORY_FALLBACK_TITLE,
  READER_FALLBACK_NAME,
} from './story-summary';

type SupabaseChildRecord = {
  id?: string;
  name: string | null;
  avatar_key?: string | null;
  photo_path?: string | null;
};

const CHILD_PHOTO_PATH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$/;

export type SupabaseBookshelfRecord = {
  id: string;
  child_name: string | null;
  owner_id?: string;
  child?: SupabaseChildRecord | SupabaseChildRecord[] | null;
};

export type SupabaseStoryRecord = {
  id: string;
  created_by?: string;
  story_type: 'book-reading' | 'personal';
  title: string | null;
  note?: string | null;
  book_title?: string | null;
  author: string | null;
  prompt: string | null;
  created_at: string;
  media_paths?: string[] | null;
  media_provider?: 'storage' | 'mux';
};

export type SupabaseStoryLinkRecord = {
  stories: SupabaseStoryRecord | SupabaseStoryRecord[] | null;
};

function nonBlank(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

export function mapBookshelfRecord(row: SupabaseBookshelfRecord): BookshelfSummary {
  const nestedChild = Array.isArray(row.child) ? row.child[0] : row.child;
  const childName = nonBlank(nestedChild?.name) ?? nonBlank(row.child_name);
  const avatarKey = nestedChild?.avatar_key;
  const photoPath = nestedChild?.photo_path ?? undefined;
  return {
    id: row.id,
    ...(row.owner_id ? { ownerId: row.owner_id } : {}),
    ...(nestedChild?.id ? { childId: nestedChild.id } : {}),
    ...(avatarKey === 'flower' || avatarKey === 'leaf' || avatarKey === 'bird' || avatarKey === 'book'
      ? { childAvatarKey: avatarKey }
      : {}),
    ...(photoPath && CHILD_PHOTO_PATH.test(photoPath) ? { childPhotoPath: photoPath } : {}),
    childName,
    name: bookshelfName(childName),
  };
}

export function mapStoryRecord(row: SupabaseStoryRecord): StorySummary {
  const storedTitle = sanitizeStoryTitle(row.title);
  const note = sanitizeStoryNote(row.note);
  const bookTitle = normalizeStoryFallbackTitle(row.book_title);
  const prompt = normalizeStoryFallbackTitle(row.prompt);
  const fallbackTitle = row.story_type === 'personal' ? prompt ?? PERSONAL_STORY_FALLBACK_TITLE : bookTitle;
  const title = displayStoryTitle(storedTitle, fallbackTitle);

  return {
    id: row.id,
    readerId: row.created_by ?? '',
    ...(storedTitle ? { customTitle: storedTitle } : {}),
    ...(note ? { note } : {}),
    titleEditable: !!row.created_by,
    noteEditable: !!row.created_by,
    type: row.story_type,
    title,
    ...(row.story_type === 'book-reading' && bookTitle ? { bookTitle } : {}),
    author: nonBlank(row.author),
    readerName: READER_FALLBACK_NAME,
    readerNameMissing: true,
    createdAt: row.created_at,
  };
}

export function mapStoryLinkRecord(row: SupabaseStoryLinkRecord): StorySummary | undefined {
  const story = Array.isArray(row.stories) ? row.stories[0] : row.stories;
  return story ? mapStoryRecord(story) : undefined;
}
