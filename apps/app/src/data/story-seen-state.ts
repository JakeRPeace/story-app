import AsyncStorage from '@react-native-async-storage/async-storage';

import type { StorySummary } from './story-repository';

type SeenStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

const MAX_SEEN_STORY_IDS = 500;
const KEY_PREFIX = 'storytime.seenStories.v1.';

/** Shared frozen empty record for initial component state. */
export const EMPTY_SEEN_STORIES: Readonly<Record<string, true>> = Object.freeze({});

// Keep an in-memory mirror so returning from a Story clears "New" immediately on focus.
const memorySeenByViewer = new Map<string, string[]>();

function storageKey(viewerId: string): string {
  return `${KEY_PREFIX}${viewerId.replace(/[^A-Za-z0-9_-]/g, '_')}`;
}

function toRecord(ids: readonly string[]): Record<string, true> {
  const map: Record<string, true> = {};
  for (const id of ids) {
    if (typeof id === 'string' && id.length > 0) map[id] = true;
  }
  return map;
}

function normalizeIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const value of raw) {
    if (typeof value !== 'string' || value.length === 0 || seen.has(value)) continue;
    seen.add(value);
    ordered.push(value);
  }
  return ordered.length > MAX_SEEN_STORY_IDS ? ordered.slice(-MAX_SEEN_STORY_IDS) : ordered;
}

/** Return the in-memory seen Story IDs for immediate badge updates on focus. */
export function getCachedSeenStoryIds(viewerId?: string): Readonly<Record<string, true>> {
  if (!viewerId) return EMPTY_SEEN_STORIES;
  const cached = memorySeenByViewer.get(viewerId);
  return cached ? toRecord(cached) : EMPTY_SEEN_STORIES;
}

/** Stories recorded by someone else stay "New" until this viewer opens them once. */
export function isStoryNewForViewer(
  story: Pick<StorySummary, 'id' | 'readerId'>,
  viewerId: string | undefined,
  seenIds: Readonly<Record<string, true>>,
): boolean {
  return Boolean(viewerId && story.id && story.readerId !== viewerId && !Object.hasOwn(seenIds, story.id));
}

/** Count Stories recorded by other Readers that this viewer has not opened yet. */
export function countNewStoriesForViewer(
  stories: readonly Pick<StorySummary, 'id' | 'readerId'>[],
  viewerId: string | undefined,
  seenIds: Readonly<Record<string, true>>,
): number {
  let count = 0;
  for (const story of stories) {
    if (isStoryNewForViewer(story, viewerId, seenIds)) count += 1;
  }
  return count;
}

/** Load seen Story IDs (IDs only; never titles, names, or notes) for this viewer. */
export async function loadSeenStoryIds(
  viewerId: string,
  storage: Partial<SeenStorage> = AsyncStorage,
): Promise<Record<string, true>> {
  if (!viewerId) return {};
  const cached = memorySeenByViewer.get(viewerId) ?? [];
  if (typeof storage?.getItem !== 'function') return toRecord(cached);
  try {
    const raw = await storage.getItem(storageKey(viewerId));
    const parsed = raw ? normalizeIds(JSON.parse(raw)) : [];
    const merged = normalizeIds([...parsed, ...cached]);
    memorySeenByViewer.set(viewerId, merged);
    return toRecord(merged);
  } catch {
    return toRecord(cached);
  }
}

/** Mark one Story as seen for this viewer and persist the capped ID list. */
export async function markStorySeen(
  viewerId: string,
  storyId: string,
  storage: Partial<SeenStorage> = AsyncStorage,
): Promise<Record<string, true>> {
  if (!viewerId || !storyId) return {};
  let existing = memorySeenByViewer.get(viewerId);
  if (!existing) {
    if (typeof storage?.getItem === 'function') {
      try {
        const raw = await storage.getItem(storageKey(viewerId));
        existing = raw ? normalizeIds(JSON.parse(raw)) : [];
      } catch {
        existing = [];
      }
    } else {
      existing = [];
    }
  }
  const next = normalizeIds([...existing.filter((id) => id !== storyId), storyId]);
  memorySeenByViewer.set(viewerId, next);
  if (typeof storage?.setItem === 'function') {
    try {
      await storage.setItem(storageKey(viewerId), JSON.stringify(next));
    } catch {
      // Keep the in-memory state if device storage is temporarily unavailable.
    }
  }
  return toRecord(next);
}
