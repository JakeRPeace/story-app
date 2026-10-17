import type { BookshelfSummary, StorySummary } from './story-repository';
import { sanitizeStoryNote, sanitizeStoryTitle } from './local-manifest-core';
import { bookshelfName, displayStoryTitle, PERSONAL_STORY_FALLBACK_TITLE, READER_FALLBACK_NAME } from './story-summary';

export type SupabaseBookshelfRecord = {
  id: string;
  child_name: string | null;
};

export type SupabaseStoryRecord = {
  id: string;
  created_by?: string;
  story_type: 'book-reading' | 'personal';
  title: string | null;
  book_title?: string | null;
  author: string | null;
  prompt: string | null;
  created_at: string;
  note?: string | null;
  media_paths?: string[] | null;
};

export type SupabaseStoryLinkRecord = {
  stories: SupabaseStoryRecord | SupabaseStoryRecord[] | null;
};

function nonBlank(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

export function mapBookshelfRecord(row: SupabaseBookshelfRecord): BookshelfSummary {
  const childName = nonBlank(row.child_name);
  return {
    id: row.id,
    childName,
    name: bookshelfName(childName),
  };
}

export function mapStoryRecord(row: SupabaseStoryRecord): StorySummary {
  const storedTitle = sanitizeStoryTitle(row.title);
  const bookTitle = nonBlank(row.book_title);
  const prompt = nonBlank(row.prompt);
  const fallbackTitle = row.story_type === 'personal' ? prompt ?? PERSONAL_STORY_FALLBACK_TITLE : bookTitle;
  const title = displayStoryTitle(storedTitle, fallbackTitle);

  return {
    id: row.id,
    readerId: row.created_by ?? '',
    ...(storedTitle ? { customTitle: storedTitle } : {}),
    titleEditable: !!row.created_by,
    type: row.story_type,
    title,
    author: nonBlank(row.author),
    readerName: READER_FALLBACK_NAME,
    readerNameMissing: true,
    createdAt: row.created_at,
    ...(sanitizeStoryNote(row.note) ? { note: sanitizeStoryNote(row.note) } : {}),
  };
}

export function mapStoryLinkRecord(row: SupabaseStoryLinkRecord): StorySummary | undefined {
  const story = Array.isArray(row.stories) ? row.stories[0] : row.stories;
  return story ? mapStoryRecord(story) : undefined;
}
