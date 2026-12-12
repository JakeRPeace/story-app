import { canCleanUp, orphanClips } from './sweep-policy';

export type StoryMedia =
  | { kind: 'file'; relativePath: string }
  | { kind: 'segments'; relativePaths: string[] }
  | { kind: 'sample'; sampleKey: string }
  | null;

/** Curated or manual Book choice kept with the draft until publish metadata lands. */
export type DraftBookSelection = {
  title: string;
  author?: string;
  coverUrl?: string;
  source: 'curated' | 'manual';
  /** Curated fixture Book id when source is curated. */
  bookId?: string;
};

/** Book Reading / Personal Story choice made before recording. */
export type DraftStorySelection = {
  type: 'book-reading' | 'personal';
  book?: DraftBookSelection;
  prompt?: string;
};

export type ManifestRecord = {
  id: string;
  readerId: string;
  bookshelfId: string;
  /** Final Story links; drafts continue to use bookshelfId as their recording origin. */
  bookshelfIds?: string[];
  /** Reader's current review selection; older manifests default to bookshelfId. */
  selectedBookshelfIds?: string[];
  /** Primary Bookshelf pinned when hosted publication is first attempted. */
  reservedBookshelfId?: string;
  /** Re-recordings keep their local draft id but must never reuse an earlier upload. */
  submissionId?: string;
  previousSubmission?: { id: string; reservedBookshelfId?: string };
  state: 'draft' | 'finished';
  recovered?: boolean;
  /** Some saved media was lost; keep the warning after the storage check is repaired. */
  recoveryIncomplete?: boolean;
  restoredAt?: string;
  /** Soft deletion timestamp; media stays on device until the restore window closes. */
  removedAt?: string;
  createdAt: string;
  updatedAt: string;
  durationMs?: number;
  /** Private family content; never include in diagnostics. */
  note?: string;
  /** Optional Reader-supplied display title. */
  title?: string;
  /**
   * Book/Personal Story selection for this draft. Survives leave, reopen, and
   * primary-manifest recovery; stripped from recovery backups like titles/notes.
   */
  storySelection?: DraftStorySelection;
  /** The last saved take stays available while a replacement draft is reviewed. */
  previousMedia?: Exclude<StoryMedia, null>;
  previousDurationMs?: number;
  /** Preserve whether the earlier take was a finished Story or only a draft. */
  previousState?: 'draft' | 'finished';
  /** A finished Story's replacement expires from its start, not later edits. */
  replacementStartedAt?: string;
  /** Per-segment SHA-256; optional for old manifests, retained in recovery copies. */
  mediaChecksums?: Record<string, string>;
  media: StoryMedia;
};

export const MANIFEST_VERSION = 3;
export const STORY_NOTE_MAX_LENGTH = 280;
export const STORY_TITLE_MAX_LENGTH = 60;
export const DRAFT_BOOK_TITLE_MAX_LENGTH = 200;
export const DRAFT_BOOK_AUTHOR_MAX_LENGTH = 120;
export const DRAFT_PROMPT_MAX_LENGTH = 200;
export const RECENT_DRAFT_GUARD_MS = 10 * 60 * 1000;

/** Restore the upload identity together with the media when a replacement is rolled back. */
export function previousUpload(record: ManifestRecord) {
  const prior = record.previousSubmission;
  if (!prior) return {};
  return {
    submissionId: prior.id === record.id ? undefined : prior.id,
    reservedBookshelfId: prior.reservedBookshelfId,
    previousSubmission: undefined,
  };
}

/** Optional family content must never make an otherwise readable Story fail to load. */
export function sanitizeStoryNote(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  // Keep line breaks, normalize carriage returns, and remove controls, bidi
  // overrides, zero-width characters, and byte-order marks.
  const clean = value.replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, '')
    .trim();
  return Array.from(clean).slice(0, STORY_NOTE_MAX_LENGTH).join('').trimEnd() || undefined;
}

/** Keep optional Story titles short and on one line; blank means no title. */
export function sanitizeStoryTitle(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const clean = normalizeStoryTitleInput(value)
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(clean).slice(0, STORY_TITLE_MAX_LENGTH).join('').trimEnd() || undefined;
}

/** Keep title edits on one line as the Reader types, while preserving edge spaces during editing. */
export function normalizeStoryTitleInput(value: string): string {
  return value.replace(/[\t-\r\u0085\u2028\u2029]+/g, ' ')
    .replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u0084\u0086-\u009f\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, '');
}

function sanitizeDraftText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const clean = normalizeStoryTitleInput(value)
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(clean).slice(0, maxLength).join('').trimEnd() || undefined;
}

function sanitizeDraftBookSelection(value: unknown): DraftBookSelection | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const book = value as Record<string, unknown>;
  const title = sanitizeDraftText(book.title, DRAFT_BOOK_TITLE_MAX_LENGTH);
  if (!title) return undefined;
  const source = book.source === 'curated' || book.source === 'manual' ? book.source : undefined;
  if (!source) return undefined;
  const author = sanitizeDraftText(book.author, DRAFT_BOOK_AUTHOR_MAX_LENGTH);
  const coverUrl = typeof book.coverUrl === 'string' && /^https?:\/\//i.test(book.coverUrl.trim())
    ? book.coverUrl.trim()
    : undefined;
  const bookId = typeof book.bookId === 'string' && book.bookId.trim()
    ? book.bookId.trim()
    : undefined;
  return {
    title,
    source,
    ...(author ? { author } : {}),
    ...(coverUrl ? { coverUrl } : {}),
    ...(bookId ? { bookId } : {}),
  };
}

/** Normalize a draft Book/Personal Story choice; invalid shapes are dropped. */
export function sanitizeDraftStorySelection(value: unknown): DraftStorySelection | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const selection = value as Record<string, unknown>;
  const type = selection.type === 'book-reading' || selection.type === 'personal' ? selection.type : undefined;
  if (!type) return undefined;
  if (type === 'book-reading') {
    const book = sanitizeDraftBookSelection(selection.book);
    if (!book) return undefined;
    return { type, book };
  }
  const prompt = sanitizeDraftText(selection.prompt, DRAFT_PROMPT_MAX_LENGTH);
  return { type, ...(prompt ? { prompt } : {}) };
}

export function draftStorySelectionEqual(
  left: DraftStorySelection | undefined,
  right: DraftStorySelection | undefined,
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function sanitizeRecordNote(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  if (!validManifestRecord({
    ...record,
    selectedBookshelfIds: undefined,
    reservedBookshelfId: undefined,
    storySelection: undefined,
  })) return value;
  const sanitizedNote = sanitizeStoryNote(record.note);
  const sanitizedTitle = sanitizeStoryTitle(record.title);
  const sanitizedSelection = Object.hasOwn(record, 'storySelection')
    ? sanitizeDraftStorySelection(record.storySelection)
    : undefined;
  const hadSelection = Object.hasOwn(record, 'storySelection');
  const sanitizedBookshelfIds = Array.isArray(record.selectedBookshelfIds)
    ? [...new Set(record.selectedBookshelfIds.filter((id): id is string => typeof id === 'string'))]
    : undefined;
  const sanitizedReservedBookshelfId = typeof record.reservedBookshelfId === 'string' && record.reservedBookshelfId
    ? record.reservedBookshelfId
    : undefined;
  const selectionUnchanged = !hadSelection
    || draftStorySelectionEqual(sanitizedSelection, record.storySelection as DraftStorySelection | undefined);
  if (sanitizedNote === record.note && sanitizedTitle === record.title
    && selectionUnchanged
    && JSON.stringify(sanitizedBookshelfIds) === JSON.stringify(record.selectedBookshelfIds)
    && sanitizedReservedBookshelfId === record.reservedBookshelfId) return value;
  const {
    note: _note,
    title: _title,
    storySelection: _selection,
    selectedBookshelfIds: _selected,
    reservedBookshelfId: _reserved,
    ...rest
  } = record;
  return {
    ...rest,
    ...(sanitizedNote ? { note: sanitizedNote } : {}),
    ...(sanitizedTitle ? { title: sanitizedTitle } : {}),
    ...(sanitizedSelection ? { storySelection: sanitizedSelection } : {}),
    ...(sanitizedBookshelfIds ? { selectedBookshelfIds: sanitizedBookshelfIds } : {}),
    ...(sanitizedReservedBookshelfId ? { reservedBookshelfId: sanitizedReservedBookshelfId } : {}),
  };
}

export type StoryRemoval = {
  id: string;
  paths: string[];
  /** Release clips without tombstoning the still-live Story id. */
  mediaOnly?: boolean;
};
export type PendingStoryRemovalInspection = {
  present: boolean;
  validEntries: StoryRemoval[];
  unreadableCount: number;
  rawValue?: string;
};

function validStoryRemoval(entry: unknown): entry is StoryRemoval {
  return !!entry && typeof entry === 'object' && !Array.isArray(entry) &&
    typeof (entry as StoryRemoval).id === 'string' && Array.isArray((entry as StoryRemoval).paths) &&
    ((entry as StoryRemoval).mediaOnly === undefined || typeof (entry as StoryRemoval).mediaOnly === 'boolean') &&
    (entry as StoryRemoval).paths.every((path: unknown) => typeof path === 'string');
}

function jsonStringEnd(json: string, start: number): number {
  for (let index = start + 1; index < json.length; index++) {
    if (json[index] === '\\') index++;
    else if (json[index] === '"') return index + 1;
  }
  throw new Error('Invalid JSON string');
}

function jsonValueEnd(json: string, start: number): number {
  const first = json[start];
  if (first === '"') return jsonStringEnd(json, start);
  if (first !== '{' && first !== '[') {
    let index = start;
    while (index < json.length && json[index] !== ',' && json[index] !== '}' && json[index] !== ']') index++;
    while (index > start && /\s/.test(json[index - 1])) index--;
    return index;
  }
  const closes = first === '{' ? '}' : ']';
  let depth = 1;
  for (let index = start + 1; index < json.length; index++) {
    const char = json[index];
    if (char === '"') index = jsonStringEnd(json, index) - 1;
    else if (char === first) depth++;
    else if (char === closes && --depth === 0) return index + 1;
  }
  throw new Error('Invalid JSON value');
}

/** Return the exact JSON value bytes for a top-level field. */
function rawTopLevelFieldValue(json: string, wanted: string): string | undefined {
  let index = 0;
  while (/\s/.test(json[index] ?? '')) index++;
  if (json[index++] !== '{') return undefined;
  let found: string | undefined;
  while (index < json.length) {
    while (/\s/.test(json[index] ?? '')) index++;
    if (json[index] === '}') return found;
    if (json[index] !== '"') return undefined;
    const keyEnd = jsonStringEnd(json, index);
    const key = JSON.parse(json.slice(index, keyEnd));
    index = keyEnd;
    while (/\s/.test(json[index] ?? '')) index++;
    if (json[index++] !== ':') return undefined;
    while (/\s/.test(json[index] ?? '')) index++;
    const valueStart = index;
    const valueEnd = jsonValueEnd(json, valueStart);
    if (key === wanted) found = json.slice(valueStart, valueEnd);
    index = valueEnd;
    while (/\s/.test(json[index] ?? '')) index++;
    if (json[index] === ',') index++;
    else if (json[index] === '}') return found;
    else return undefined;
  }
  return undefined;
}

export function inspectPendingStoryRemovals(json: string): PendingStoryRemovalInspection {
  const manifest: unknown = JSON.parse(json);
  const value = manifest as { pendingStoryRemovals?: unknown } | null;
  const present = !!value && typeof value === 'object' && Object.hasOwn(value, 'pendingStoryRemovals');
  if (!present) return { present: false, validEntries: [], unreadableCount: 0 };
  const entries = value?.pendingStoryRemovals;
  const rawValue = rawTopLevelFieldValue(json, 'pendingStoryRemovals');
  if (!Array.isArray(entries)) return { present: true, validEntries: [], unreadableCount: 1, rawValue };
  const validEntries: StoryRemoval[] = [];
  let unreadableCount = 0;
  for (const entry of entries) {
    if (validStoryRemoval(entry)) validEntries.push(entry);
    else unreadableCount++;
  }
  return { present: true, validEntries, unreadableCount, rawValue };
}

function pendingStoryRemovals(value: unknown): StoryRemoval[] {
  const entries = (value as { pendingStoryRemovals?: unknown } | null)?.pendingStoryRemovals;
  if (!Array.isArray(entries) || !entries.every(validStoryRemoval)) return [];
  return entries;
}

/** Old manifests need no new fields. Preserve unknown records and all unrelated data. */
export function migrateManifest(value: unknown): { version: number; stories: unknown[] } {
  const manifest = value as { version?: unknown; stories?: unknown } | null;
  if (!manifest || ![1, 2, MANIFEST_VERSION].includes(manifest.version as number) || !Array.isArray(manifest.stories)) {
    throw new Error('Invalid manifest');
  }
  return { version: MANIFEST_VERSION, stories: manifest.stories.map(sanitizeRecordNote) };
}

/** Validate the envelope, retaining records owned by future schema versions. */
export function validateManifestJson(json: string): void {
  migrateManifest(JSON.parse(json));
}

export function backupRecords(json: string): unknown[] {
  const value = JSON.parse(json);
  const records = Array.isArray(value) ? value : value?.stories;
  if (!Array.isArray(records)) throw new Error('Invalid backup');
  return records;
}

export function validateBackupJson(json: string): void { backupRecords(json); }

export function validateStringListJson(json: string): void {
  const values: unknown = JSON.parse(json);
  if (!Array.isArray(values) || !values.every((value) => typeof value === 'string')) throw new Error('Invalid list');
}

function withoutRecordStoryContent(record: unknown): unknown {
  if (!record || typeof record !== 'object' || Array.isArray(record) ||
    (!Object.hasOwn(record, 'note') && !Object.hasOwn(record, 'title')
      && !Object.hasOwn(record, 'storySelection'))) return record;
  const { note: _note, title: _title, storySelection: _selection, ...rest } = record as Record<string, unknown>;
  return rest;
}

/** Recovery backups retain record metadata, but never notes or Story titles. */
export function backupWithoutStoryContent(json: string): string {
  const parsed = JSON.parse(json);
  const records: unknown[] = Array.isArray(parsed) ? parsed : parsed?.stories;
  if (!Array.isArray(records)) throw new Error('Invalid backup');
  const next = records.filter((record) => !record || typeof record !== 'object' || Array.isArray(record) ||
    typeof (record as { removedAt?: unknown }).removedAt !== 'string').map(withoutRecordStoryContent);
  return next.every((record, index) => record === records[index]) ? json :
    JSON.stringify(Array.isArray(parsed) ? next : { ...parsed, stories: next });
}

/** Family Story content does not belong to recovery copies. Live stages can require exact coverage. */
export function backupCovers(json: string, other: string, preserveStoryContent = false): boolean {
  const serialize = (record: unknown) => {
    const value = preserveStoryContent ? record : withoutRecordStoryContent(record);
    if (preserveStoryContent || !value || typeof value !== 'object' || Array.isArray(value)) return JSON.stringify(value);
    // Checksums are additive integrity metadata; a newly sealed live manifest
    // still covers an older backup record that predates the optional field.
    const { mediaChecksums: _checksums, ...content } = value as Record<string, unknown>;
    return JSON.stringify(content);
  };
  const live = (record: unknown) => !record || typeof record !== 'object' || Array.isArray(record) ||
    typeof (record as { removedAt?: unknown }).removedAt !== 'string';
  const records = new Set(backupRecords(json).filter(live).map(serialize));
  return backupRecords(other).filter(live).every((record) => records.has(serialize(record)));
}

export function validManifestRecord(value: unknown): value is ManifestRecord {
  const record = value as ManifestRecord;
  const validMedia = (media: StoryMedia) => media === null ||
    (media?.kind === 'sample' && media.sampleKey === 'sample-recording') ||
    (media?.kind === 'file' && typeof media.relativePath === 'string' &&
      /^stories\/[a-z0-9-]+-[a-z0-9]+\.mp4$/.test(media.relativePath) &&
      media.relativePath.startsWith(`stories/${record.id}-`)) ||
    (media?.kind === 'segments' && Array.isArray(media.relativePaths) && media.relativePaths.length > 0 &&
      media.relativePaths.every((path) => typeof path === 'string' &&
        /^stories\/[a-z0-9-]+-[a-z0-9]+\.mp4$/.test(path) && path.startsWith(`stories/${record.id}-`)));
  return (
    !!record &&
    typeof record.id === 'string' &&
    /^local-[a-z0-9-]+$/.test(record.id) &&
    typeof record.readerId === 'string' &&
    typeof record.bookshelfId === 'string' &&
    (record.bookshelfIds === undefined || (Array.isArray(record.bookshelfIds) && record.bookshelfIds.every((id) => typeof id === 'string'))) &&
    (record.selectedBookshelfIds === undefined || (Array.isArray(record.selectedBookshelfIds) && record.selectedBookshelfIds.every((id) => typeof id === 'string'))) &&
    (record.reservedBookshelfId === undefined || typeof record.reservedBookshelfId === 'string') &&
    (record.submissionId === undefined || (typeof record.submissionId === 'string' && /^local-[a-z0-9-]+$/.test(record.submissionId))) &&
    (record.previousSubmission === undefined || (typeof record.previousSubmission?.id === 'string' &&
      /^local-[a-z0-9-]+$/.test(record.previousSubmission.id) &&
      (record.previousSubmission.reservedBookshelfId === undefined || typeof record.previousSubmission.reservedBookshelfId === 'string'))) &&
    (record.storySelection === undefined
      || (typeof record.storySelection === 'object' && !Array.isArray(record.storySelection))) &&
    ['draft', 'finished'].includes(record.state) &&
    (record.recovered === undefined || typeof record.recovered === 'boolean') &&
    (record.recoveryIncomplete === undefined || typeof record.recoveryIncomplete === 'boolean') &&
    (record.restoredAt === undefined || (typeof record.restoredAt === 'string' && Number.isFinite(Date.parse(record.restoredAt)))) &&
    (record.removedAt === undefined || (typeof record.removedAt === 'string' && Number.isFinite(Date.parse(record.removedAt)))) &&
    (record.previousMedia === undefined || (record.previousMedia !== null && validMedia(record.previousMedia))) &&
    (record.previousDurationMs === undefined || (Number.isFinite(record.previousDurationMs) && record.previousDurationMs >= 0)) &&
    (record.previousState === undefined || ['draft', 'finished'].includes(record.previousState)) &&
    (record.replacementStartedAt === undefined || (typeof record.replacementStartedAt === 'string' && Number.isFinite(Date.parse(record.replacementStartedAt)))) &&
    typeof record.createdAt === 'string' && Number.isFinite(Date.parse(record.createdAt)) &&
    typeof record.updatedAt === 'string' && Number.isFinite(Date.parse(record.updatedAt)) &&
    validMedia(record.media)
  );
}

export const DRAFT_RETENTION_DAYS = 14;
export const PROTECTION_CHECK_MESSAGE = 'We need to check older recordings before deleting anything.';
export const PENDING_TAKE_CHECK_MESSAGE = 'A recording needs a check. Nothing was deleted.';
export const PENDING_TAKE_UNSAVED_MESSAGE = "This take isn’t saved yet. If you leave, it may be lost.";
export type ProtectionList = 'protected-clips' | 'tombstones' | 'story-removals';
export type StoryRemovalMarker = { id: string; removedAt: string };

function validStoryRemovalMarker(value: unknown): value is StoryRemovalMarker {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const marker = value as Record<string, unknown>;
  return Object.keys(marker).length === 2 && Object.hasOwn(marker, 'id') && Object.hasOwn(marker, 'removedAt') &&
    typeof marker.id === 'string' && marker.id.length > 0 &&
    typeof marker.removedAt === 'string' && Number.isFinite(Date.parse(marker.removedAt));
}

export function validateStoryRemovalMarkersJson(json: string): void {
  const values: unknown = JSON.parse(json);
  if (!Array.isArray(values) || !values.every(validStoryRemovalMarker)) throw new Error('Invalid Story removal markers');
}

function newestRemovalMarkers(markers: StoryRemovalMarker[]): StoryRemovalMarker[] {
  const newest = new Map<string, StoryRemovalMarker>();
  for (const marker of markers) {
    if (!validStoryRemovalMarker(marker)) throw new Error('Invalid Story removal marker');
    const prior = newest.get(marker.id);
    if (!prior || Date.parse(marker.removedAt) > Date.parse(prior.removedAt)) {
      newest.set(marker.id, { id: marker.id, removedAt: new Date(marker.removedAt).toISOString() });
    }
  }
  return [...newest.values()];
}

export class NeedsCheckError extends Error {
  constructor() {
    super(PROTECTION_CHECK_MESSAGE);
    this.name = 'NeedsCheckError';
  }
}

export type PendingTake = {
  draftId: string;
  readerId: string;
  bookshelfId: string;
  cacheFileName: string;
  importPath?: string;
  durationMs: number;
  createdAt: string;
  /** Replace the prior take after the first new segment becomes durable. */
  replaceExistingMedia?: boolean;
};

export function validCameraCacheFileName(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(mp4|mov)$/i.test(value);
}

export function validPendingTake(value: unknown): value is PendingTake {
  const take = value as PendingTake;
  return !!take && typeof take.draftId === 'string' && /^local-[a-z0-9-]+$/.test(take.draftId) &&
    typeof take.readerId === 'string' && typeof take.bookshelfId === 'string' &&
    validCameraCacheFileName(take.cacheFileName) &&
    (take.importPath === undefined || (typeof take.importPath === 'string' &&
      /^stories\/[a-z0-9-]+-[a-z0-9]+\.mp4$/.test(take.importPath) && take.importPath.startsWith(`stories/${take.draftId}-`))) &&
    (take.replaceExistingMedia === undefined || typeof take.replaceExistingMedia === 'boolean') &&
    Number.isFinite(take.durationMs) && take.durationMs > 0 && take.durationMs <= 1800000 &&
    typeof take.createdAt === 'string' && Number.isFinite(Date.parse(take.createdAt));
}

export interface ManifestStore {
  mergeBeforeWrite?: boolean;
  expectChecksums?(records: unknown[]): void;
  integrityFailedPaths?(): string[];
  readPendingTake(): PendingTake | null;
  clearPendingTake(): void;
  deletePendingTakeFiles(take: PendingTake): void;
  listCorruptBackups(includeResolved?: boolean): Promise<{ name: string; json: string }[]>;
  clearRecoveryFlags(names: string[], enableSweep: boolean): Promise<void>;
  protectedClipPaths(): string[];
  writeProtectedClips(paths: string[]): Promise<void>;
  tombstones(): string[];
  appendTombstones(values: string[], expectedManifest?: string | null): Promise<boolean>;
  removalMarkers(): StoryRemovalMarker[];
  writeRemovalMarkers(markers: StoryRemovalMarker[]): Promise<void>;
  addRemovalMarker(marker: StoryRemovalMarker): Promise<void>;
  clearRemovalMarker(id: string): Promise<void>;
  hasManifestWriteLock?(): boolean;
  withManifestWriteLock?<T>(operation: () => Promise<T>): Promise<T>;
  needsCheck(): boolean;
  unreadableProtectionLists?(): ProtectionList[];
  quarantineProtection(names: ProtectionList[]): Promise<void>;
  repairProtection(current: unknown[]): Promise<void>;
  readManifest(): Promise<string | null>;
  quarantineManifest(json: string): Promise<void>;
  writeManifest(json: string, expectedRevision?: number): Promise<void>;
  applyPendingStoryRemovals?(entries: StoryRemoval[], current: unknown[], originalManifest: string): Promise<void>;
  completePendingStoryRemovalRepair?(originalManifest: string, rawValue: string, nextManifest: string): Promise<void>;
  migrateBackups(repair?: boolean): Promise<void>;
  corruptBackupExists(includeResolved?: boolean): boolean;
  sweepDisabled(): boolean;
  disableSweep(fingerprint: string): Promise<void>;
  recoveryIncident(): Promise<string | null>;
  noticeDismissed(): Promise<string | null>;
  dismissRecoveryNotice(incident: string): Promise<void>;
  listClipPaths(): string[];
  clipModificationTime?(path: string): number | null | undefined;
  resolveClipUri(path: string): string | undefined;
  verifyClip?(path: string): Promise<string | undefined>;
  manifestReferences?(path: string): Promise<boolean>;
  deleteClip(path: string): void;
}

export type RestoreResult = { restored: number; carried: number; unresolvedClips: number; cleared: boolean };
const recordInfo = (record: unknown) => record as {
  id?: unknown;
  readerId?: unknown;
  state?: unknown;
  createdAt?: unknown;
  removedAt?: unknown;
  media?: { relativePath?: unknown; relativePaths?: unknown } | null;
  previousMedia?: { relativePath?: unknown; relativePaths?: unknown };
} | null;

function storyRemovalPurgeAt(record: unknown, removedAt: string): number {
  const removedPurgeAt = Date.parse(removedAt) + 30 * 86400000;
  const info = recordInfo(record);
  const draftPurgeAt = info?.state === 'draft' && typeof info.createdAt === 'string'
    ? Date.parse(info.createdAt) + DRAFT_RETENTION_DAYS * 86400000
    : Infinity;
  return Math.min(removedPurgeAt, draftPurgeAt);
}
export function fileReferences(records: unknown[]) {
  return new Set(records.flatMap((record) => {
    const info = recordInfo(record);
    const mediaPaths = (media: { relativePath?: unknown; relativePaths?: unknown } | null | undefined) => {
      if (typeof media?.relativePath === 'string') return [media.relativePath];
      return Array.isArray(media?.relativePaths) ? media.relativePaths.filter((path): path is string => typeof path === 'string') : [];
    };
    return [...mediaPaths(info?.media), ...mediaPaths(info?.previousMedia)];
  }));
}

/** Preserve every readable skip entry and keep absent backup records from returning. */
export function rebuildTombstones(current: unknown[], values: string[], quarantined: { json: string }[], backups: { json: string }[]) {
  const entries = new Set(values);
  for (const backup of quarantined) {
    try {
      const parsed: unknown = JSON.parse(backup.json);
      if (Array.isArray(parsed)) for (const value of parsed) if (typeof value === 'string') entries.add(value);
    } catch { /* Preserve the entries from the other readable lists. */ }
  }
  const currentIds = new Set(current.map((record) => recordInfo(record)?.id));
  for (const backup of backups) {
    try {
      const parsed = JSON.parse(backup.json);
      const records: unknown[] = Array.isArray(parsed) ? parsed : parsed?.stories;
      if (!Array.isArray(records)) continue;
      for (const record of records) {
        const id = recordInfo(record)?.id;
        if (typeof id === 'string' && !currentIds.has(id)) entries.add(id);
      }
    } catch { /* An unreadable backup cannot supply record ids. */ }
  }
  return [...entries];
}

function tombstoneKeepEntries(clipPaths: string[], current: unknown[], pending: PendingTake | null) {
  const keep = new Set([...clipPaths, ...fileReferences(current)]);
  for (const record of current) {
    const id = recordInfo(record)?.id;
    if (typeof id === 'string') keep.add(id);
  }
  if (pending) {
    keep.add(pending.draftId);
    if (pending.importPath) {
      keep.add(pending.importPath);
      keep.add(`${pending.importPath}.tmp`);
    }
  }
  for (const path of keep) {
    const id = /^stories\/(local-[a-z0-9-]+)-[a-z0-9]+\.mp4(?:\.tmp)?$/.exec(path)?.[1];
    if (id) keep.add(id);
  }
  return keep;
}

/** Retain recent deletion history plus every entry that still has an owner or file. */
export function capTombstones(values: string[], clipPaths: string[], current: unknown[], pending: PendingTake | null) {
  const entries = [...new Set(values)];
  const recent = new Set(entries.slice(-500));
  const keep = tombstoneKeepEntries(clipPaths, current, pending);
  return entries.filter((value) => recent.has(value) || keep.has(value));
}

/** Only forget deleted paths after every retained backup can be checked. */
export function pruneTombstones(values: string[], clipPaths: string[], backups: { json: string }[], current: unknown[] = [], pending: PendingTake | null = null) {
  const entries = new Set(values);
  const keep = tombstoneKeepEntries(clipPaths, current, pending);
  const backupPaths = new Set<string>();
  const backupIds = new Set<string>();
  for (const backup of backups) {
    try {
      const parsed = JSON.parse(backup.json);
      const records: unknown[] = Array.isArray(parsed) ? parsed : parsed?.stories;
      if (!Array.isArray(records)) return [...entries];
      for (const path of fileReferences(records)) backupPaths.add(path);
      for (const record of records) {
        const id = recordInfo(record)?.id;
        if (typeof id === 'string') backupIds.add(id);
      }
    } catch { return [...entries]; }
  }
  const removedPaths = new Set([...entries].filter((value) => value.startsWith('stories/') && !keep.has(value) && !backupPaths.has(value)));
  const pathsById = new Map<string, string[]>();
  for (const path of entries) {
    const id = /^stories\/(local-[a-z0-9-]+)-[a-z0-9]+\.mp4(?:\.tmp)?$/.exec(path)?.[1];
    if (id) pathsById.set(id, [...(pathsById.get(id) ?? []), path]);
  }
  return [...entries].filter((value) => {
    if (removedPaths.has(value)) return false;
    const paths = pathsById.get(value);
    return keep.has(value) || backupIds.has(value) || !paths?.length || paths.some((path) => !removedPaths.has(path));
  });
}

/** Take lifecycle: (A) an earlier take survives every failed or abandoned re-record
 * (crash, missing new clip, leave, cancel, countdown exit, permission/background loss)
 * through a live record's media/previousMedia references, never permanent protection.
 * (B) deliberate Story/draft discard or deletion releases every clip, earlier takes
 * included; successfully saving a newer take releases all superseded clips. At
 * expiry a finished Story reverts to its earlier take; a draft releases both.
 * Every release uses a durable removal intent and tombstone-first deletion.
 */
export class ManifestConflictError extends Error {
  constructor() { super('Story storage changed; please try again'); }
}

/** Schema version and write revision are independent; older manifests start at zero. */
export function manifestRevision(json: string | null): number {
  const revision = json === null ? 0 : JSON.parse(json).revision ?? 0;
  if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('Invalid manifest revision');
  return revision;
}

/** Apply only the caller's changed fields to the current records, including media. */
function rebaseRecords(before: unknown[], requested: unknown[], current: unknown[]): unknown[] {
  const known = new Map(before.map((record) => [recordInfo(record)?.id, record]));
  const fresh = new Map(current.map((record) => [recordInfo(record)?.id, record]));
  const requestedIds = new Set(requested.map((record) => recordInfo(record)?.id));
  const result = requested.flatMap((record) => {
    const id = recordInfo(record)?.id;
    // Unknown unkeyed entries belong to their owning schema. Carry the fresh
    // copies intact rather than trying to merge nulls, primitives, or arrays.
    if (typeof id !== 'string') return before.some((entry) => JSON.stringify(entry) === JSON.stringify(record)) ? [] : [record];
    if (!known.has(id)) return [record];
    if (!fresh.has(id)) return []; // Do not resurrect another tab's deletion.
    const previous = known.get(id) as Record<string, unknown>;
    const next = record as Record<string, unknown>;
    const changes = Object.fromEntries(Object.keys({ ...previous, ...next })
      .filter((field) => JSON.stringify(previous[field]) !== JSON.stringify(next[field]))
      .map((field) => [field, next[field]]));
    return [{ ...fresh.get(id) as object, ...changes }];
  });
  return [...result, ...current.filter((record) => typeof recordInfo(record)?.id !== 'string' ||
    (!known.has(recordInfo(record)?.id) && !requestedIds.has(recordInfo(record)?.id)))];
}

export async function persistManifest(store: ManifestStore, stories: unknown[], unknownRecords: unknown[] = [], restoreBackups?: string[], previousRecords?: unknown[], expectedManifest?: string | null): Promise<unknown[]> {
  const requested = [...stories, ...unknownRecords].map(sanitizeRecordNote);
  let baseline = previousRecords;
  for (let attempt = 0; attempt < 10; attempt++) {
    const previousJson = await store.readManifest();
    if (expectedManifest !== undefined && previousJson !== expectedManifest) throw new ManifestConflictError();
    let previous: unknown[] = [];
    let removals: StoryRemoval[] = [];
    let pendingRestoreBackups: string[] = [];
    if (previousJson !== null) {
      try {
        if (inspectPendingStoryRemovals(previousJson).unreadableCount > 0) throw new NeedsCheckError();
      } catch (error) {
        if (error instanceof NeedsCheckError) throw error;
        // The loader quarantines unreadable manifests before mutation.
      }
    }
    try {
      const parsed = previousJson === null ? null : JSON.parse(previousJson);
      if (Array.isArray(parsed?.stories)) previous = parsed.stories;
      removals = pendingStoryRemovals(parsed);
      if (Array.isArray(parsed?.pendingRestoreBackups)) pendingRestoreBackups = parsed.pendingRestoreBackups.filter((name: unknown): name is string => typeof name === 'string');
    } catch { /* The loader quarantines unreadable manifests before mutation. */ }
    baseline ??= previous;
    const next = store.mergeBeforeWrite ? rebaseRecords(baseline, requested, previous) : requested;
    const ids = new Set(next.map((record) => recordInfo(record)?.id));
    const removed = previous.filter((record): record is ManifestRecord => validManifestRecord(record) && !ids.has(record.id));
    const referenced = fileReferences(next);
    const knownPaths = new Map((store.mergeBeforeWrite ? previous : previousRecords ?? previous)
      .map((record) => [recordInfo(record)?.id, fileReferences([record])]));
    // Web edits have been rebased on the fresh record. Its superseded media must
    // be journaled too; unchanged concurrent media remains referenced in next.
    const releasablePaths = (record: ManifestRecord) => [...fileReferences([record])]
      .filter((path) => knownPaths.get(record.id)?.has(path) && !referenced.has(path));
    // Commit clip releases with the new references, including successful saves and
    // switch-backs, so a kill cannot strand a superseded take as an orphan.
    const released = previous.filter((record): record is ManifestRecord => validManifestRecord(record) && ids.has(record.id))
      .map((record) => ({ id: record.id, mediaOnly: true, paths: releasablePaths(record) }))
      .filter((entry) => entry.paths.length > 0);
    const protection = removed.length || released.length ? await checkProtection(store) : null;
    if (removed.length && protection?.needsCheck) throw new NeedsCheckError();
    // Record only paths whose deletion was authorized at commit time. Existing
    // keep-files protection survives expiry; Repair must not protect a pending deletion.
    removals = [...removals,
      ...removed.map((record) => ({ id: record.id, paths: releasablePaths(record).filter((path) => !protection?.paths.has(path)) })),
      ...released.map((entry) => ({ ...entry, paths: entry.paths.filter((path) => !protection?.paths.has(path)) }))];
    pendingRestoreBackups = [...new Set([...pendingRestoreBackups, ...(restoreBackups ?? [])])];
    try {
      await store.writeManifest(JSON.stringify({ version: MANIFEST_VERSION, stories: next, ...(removals.length ? { pendingStoryRemovals: removals } : {}), ...(pendingRestoreBackups.length ? { pendingRestoreBackups } : {}) }),
        store.mergeBeforeWrite ? manifestRevision(previousJson) : undefined);
    } catch (error) {
      if (error instanceof ManifestConflictError && expectedManifest === undefined) continue;
      throw error;
    }
    if (removals.length) await replayStoryRemovals(store);
    return next;
  }
  throw new ManifestConflictError();
}

export type PendingStoryRemovalRepairSummary = { validEntryIds: string[]; unreadableCount: number };

/** Apply readable removal intents, quarantine their malformed raw value, then clear the field. */
export async function repairPendingStoryRemovals(store: ManifestStore, current: unknown[]): Promise<void> {
  const original = await store.readManifest();
  if (original === null) return;
  const inspection = inspectPendingStoryRemovals(original);
  if (!inspection.present || inspection.unreadableCount === 0) return;
  if (inspection.rawValue === undefined || !store.applyPendingStoryRemovals || !store.completePendingStoryRemovalRepair) {
    throw new Error('Pending Story removals could not be repaired');
  }
  await store.applyPendingStoryRemovals(inspection.validEntries, current, original);
  const parsed = JSON.parse(original);
  const { pendingStoryRemovals: _pending, ...rest } = parsed;
  await store.completePendingStoryRemovalRepair(original, inspection.rawValue, JSON.stringify(rest));
}

/** Finish committed deletions after a kill between manifest, tombstones and media. */
async function replayStoryRemovals(store: ManifestStore): Promise<void> {
  try {
    const json = await store.readManifest();
    if (json === null) return;
    const manifest = JSON.parse(json);
    const removals = pendingStoryRemovals(manifest);
    if (!removals.length) return;
    let remainingRemovals = removals;
    if (removals.length) {
      const referenced = fileReferences(manifest.stories);
      const liveIds = new Set(manifest.stories.map((record: unknown) => recordInfo(record)?.id));
      const deleted = removals.filter((entry) => entry.mediaOnly || !liveIds.has(entry.id));
      const paths = [...new Set(deleted.flatMap((entry) => entry.paths))].filter((path) => !referenced.has(path));
      if (await store.appendTombstones([...deleted.filter((entry) => !entry.mediaOnly).map((entry) => entry.id), ...paths])) {
        // Replays are idempotent; no clip is deleted before durable tombstones.
        const protection = await checkProtection(store);
        if (!protection.needsCheck) {
          if (paths.some((path) => protection.paths.has(path))) await store.writeProtectedClips([...protection.paths].filter((path) => !paths.includes(path)));
          for (const path of paths) if (!await store.manifestReferences?.(path)) store.deleteClip(path);
          if (paths.every((path) => !store.resolveClipUri(path))) remainingRemovals = [];
        }
      }
    }
    if (remainingRemovals.length === removals.length) return;
    // Another browser tab may have committed Stories during deletion.
    // Leave its manifest and journal intact for the next load.
    const current = await store.readManifest();
    if (current !== json) return;
    const { pendingStoryRemovals: _removals, ...rest } = manifest;
    await store.writeManifest(JSON.stringify({ ...rest, ...(remainingRemovals.length ? { pendingStoryRemovals: remainingRemovals } : {}) }),
      store.mergeBeforeWrite ? manifestRevision(json) : undefined);
  } catch {
    // Durable removal intent survives failed IO without blocking startup.
  }
}

export async function checkProtection(store: ManifestStore) {
  let paths = new Set<string>(), tombstones = new Set<string>();
  let removalMarkers = new Map<string, StoryRemovalMarker>();
  const bad: ProtectionList[] = [];
  try { paths = new Set(store.protectedClipPaths()); } catch { bad.push('protected-clips'); }
  try { tombstones = new Set(store.tombstones()); } catch { bad.push('tombstones'); }
  try { removalMarkers = new Map(newestRemovalMarkers(store.removalMarkers()).map((marker) => [marker.id, marker])); }
  catch { bad.push('story-removals'); }
  for (const name of store.unreadableProtectionLists?.() ?? []) if (!bad.includes(name)) bad.push(name);
  if (bad.length) {
    // A failed quarantine still blocks this action; keep the original for a retry.
    try { await store.quarantineProtection(bad); } catch { /* Fail closed. */ }
  }
  let needsCheck = bad.length > 0;
  try { needsCheck ||= store.needsCheck(); } catch { needsCheck = true; }
  return { paths, tombstones, removalMarkers, needsCheck, unreadable: bad.length > 0 };
}

function reconcileRemovalMarkers(records: unknown[], protection: Awaited<ReturnType<typeof checkProtection>>, now: number): unknown[] {
  return records.map((record) => {
    const info = recordInfo(record);
    if (typeof info?.id !== 'string' || !validManifestRecord(record)) return record;
    const marker = protection.removalMarkers.get(info.id);
    // Tombstones for media paths retire those files, not the Story. During
    // replacement recovery an older take may still be referenced while its
    // switched-out media path is tombstoned; only the Story id is permanent.
    if (protection.tombstones.has(info.id)) {
      return { ...record, removedAt: new Date(now - 30 * 86400000 - 1).toISOString() };
    }
    if (!marker) return record;
    const currentAt = typeof info.removedAt === 'string' && Number.isFinite(Date.parse(info.removedAt))
      ? new Date(info.removedAt).toISOString()
      : undefined;
    const removedAt = currentAt && Date.parse(currentAt) > Date.parse(marker.removedAt) ? currentAt : marker.removedAt;
    return removedAt === info.removedAt ? record : { ...record, removedAt };
  });
}

export async function loadManifest(store: ManifestStore) {
  let storageNeedsCheck = false;
  let pendingRemovalRepair: PendingStoryRemovalRepairSummary | null = null;
  // Already migrated backups are read-only. Backup failures never block startup.
  try { await store.migrateBackups(); } catch { /* Keep the live manifest usable. */ }
  let json: string | null = null;
  try { json = await store.readManifest(); } catch { storageNeedsCheck = true; }
  let records: unknown[] = [];
  if (json !== null) {
    try {
      // Migrate in memory; the next normal atomic write commits the new version.
      // Loading must not write around unreadable protection or recovery safeguards.
      const parsed = JSON.parse(json);
      const removalLog = inspectPendingStoryRemovals(json);
      if (removalLog.unreadableCount > 0) {
        storageNeedsCheck = true;
        pendingRemovalRepair = {
          validEntryIds: removalLog.validEntries.map((entry) => entry.id),
          unreadableCount: removalLog.unreadableCount,
        };
      }
      const manifest = migrateManifest(parsed);
      records = manifest.stories;
      store.expectChecksums?.(records);
    } catch {
      // Quarantine must verify the copy before removing the original or allowing writes.
      try {
        await store.quarantineManifest(json);
        await persistManifest(store, []);
      } catch { storageNeedsCheck = true; }
    }
  } else if (!storageNeedsCheck) {
    try {
      const clips = store.listClipPaths();
      if (clips.length) await store.disableSweep(`missing-${clips.length}`);
      await persistManifest(store, []);
    } catch { storageNeedsCheck = true; }
  }
  await replayStoryRemovals(store);
  const protection = await checkProtection(store);
  if (!protection.needsCheck) {
    const reconciled = reconcileRemovalMarkers(records, protection, Date.now());
    if (reconciled.some((record, index) => record !== records[index])) {
      records = reconciled;
      try { records = await persistManifest(store, records); }
      catch { storageNeedsCheck = true; }
    }
  }
  const needsCheck = storageNeedsCheck || protection.needsCheck;
  const removalMarkersUnreadable = store.unreadableProtectionLists?.().includes('story-removals') ?? false;
  let recoveryPending = needsCheck, recoveryNotice = needsCheck;
  try {
    const incident = needsCheck ? 'storage needs check' : await store.recoveryIncident();
    recoveryPending ||= store.corruptBackupExists(true) || store.sweepDisabled() || protection.paths.size > 0;
    recoveryNotice ||= incident !== null && incident !== await store.noticeDismissed();
  } catch { storageNeedsCheck = recoveryPending = recoveryNotice = true; }
  return { records, storageNeedsCheck, needsCheck: storageNeedsCheck || needsCheck, protectionUnreadable: protection.needsCheck,
    removalMarkersUnreadable, pendingRemovalRepair, recoveryPending, recoveryNotice };
}

function isRestoredDraft(record: ManifestRecord): boolean {
  return record.state === 'draft' && (record.recovered === true || record.restoredAt !== undefined);
}

const mediaHasMissingFiles = (store: ManifestStore, media: StoryMedia) => media?.kind === 'file'
  ? !store.resolveClipUri(media.relativePath)
  : media?.kind === 'segments' && media.relativePaths.some((path) => !store.resolveClipUri(path));

/** Reconcile damaged takes before expiry, deduplication, or pending imports. */
export async function recoverMissingMedia(store: ManifestStore, stories: ManifestRecord[], unknownRecords: unknown[], now: number) {
  store.expectChecksums?.([...stories, ...unknownRecords]);
  const replacements: ManifestRecord[] = [];
  let needsMediaCheck = false;
  const next = stories.map((record) => {
    const previousMissing = !!record.previousMedia && mediaHasMissingFiles(store, record.previousMedia);
    if (!mediaHasMissingFiles(store, record.media)) {
      needsMediaCheck ||= previousMissing;
      return record;
    }
    if (record.previousMedia && !previousMissing) {
      replacements.push(record);
      return { ...record, ...previousUpload(record), state: record.previousState ?? record.state,
        media: record.previousMedia, durationMs: record.previousDurationMs,
        previousMedia: undefined, previousDurationMs: undefined, previousState: undefined,
        replacementStartedAt: undefined, updatedAt: new Date(now).toISOString() };
    }
    if (record.media?.kind === 'segments') {
      const surviving = record.media.relativePaths.filter((path) => store.resolveClipUri(path));
      needsMediaCheck = true;
      return { ...record, media: surviving.length ? { kind: 'segments' as const, relativePaths: surviving } : null,
        recoveryIncomplete: true, durationMs: undefined, updatedAt: new Date(now).toISOString() };
    }
    if (record.media?.kind === 'file' && store.integrityFailedPaths?.().includes(record.media.relativePath)) {
      needsMediaCheck = true;
      return { ...record, recoveryIncomplete: true };
    }
    // An incomplete earlier take still belongs to this live record. Repair must
    // keep its surviving files rather than dropping the record as missing-file.
    if (record.previousMedia) needsMediaCheck = true;
    return record;
  });
  if (!replacements.length && !needsMediaCheck) return stories;
  const protection = await checkProtection(store);
  if (protection.unreadable) return stories;
  // Check existing protection before writing: an unreadable list must remain
  // untouched. Failed segments stay protected when partial review drops them.
  const failed = store.integrityFailedPaths?.() ?? [];
  if (failed.length) {
    await store.writeProtectedClips([...new Set([...protection.paths, ...failed])]);
    for (const path of failed) protection.paths.add(path);
  }
  const pending = store.readPendingTake();
  if (pending && replacements.some((record) => record.id === pending.draftId)) {
    // Clear the broken attempt before committing the restored take, so a kill
    // cannot cause startup to append its pending segment to the earlier take.
    const referenced = fileReferences([...stories, ...unknownRecords]);
    const importPath = pending.importPath && !referenced.has(pending.importPath) ? pending.importPath : undefined;
    if (importPath && !await store.appendTombstones([importPath, `${importPath}.tmp`])) return stories;
    store.deletePendingTakeFiles({ ...pending, importPath });
    store.clearPendingTake();
  }
  const referenced = fileReferences([...next, ...unknownRecords]);
  const discarded = [...fileReferences(replacements.map((record) => ({ media: record.media })))].filter((path) =>
    !referenced.has(path) && !protection.paths.has(path));
  // Tombstone switched-out clips even when another record needs a check. The
  // manifest's media-only removal journal finishes deletion after Repair/restart.
  if (discarded.length && !await store.appendTombstones(discarded)) return stories;
  // The existing Repair flow clears this durable block. Write it before the
  // manifest so an interrupted repair cannot silently lose the needs-check flag.
  if (needsMediaCheck) await store.quarantineProtection([]);
  const committed = await persistManifest(store, next, unknownRecords, undefined, [...stories, ...unknownRecords]);
  return committed.filter(validManifestRecord);
}

export async function cleanupManifest(
  store: ManifestStore,
  stories: ManifestRecord[],
  unknownRecords: unknown[],
  now: number,
  sweep = true,
  onRemoval?: (record: ManifestRecord, reason: string) => void | Promise<void>,
): Promise<ManifestRecord[]> {
  for (let attempt = 0; attempt < 10; attempt++) {
    try { return await cleanupManifestSnapshot(store, stories, unknownRecords, now, sweep, onRemoval); }
    catch (error) { if (!(error instanceof ManifestConflictError)) throw error; }
  }
  throw new ManifestConflictError();
}

async function cleanupManifestSnapshot(
  store: ManifestStore,
  stories: ManifestRecord[],
  unknownRecords: unknown[],
  now: number,
  sweep = true,
  onRemoval?: (record: ManifestRecord, reason: string) => void | Promise<void>,
) {
  let snapshot: string | null | undefined;
  const refresh = async () => {
    if (!store.mergeBeforeWrite) return;
    snapshot = await store.readManifest();
    const records = snapshot === null ? [] : migrateManifest(JSON.parse(snapshot)).stories;
    stories = records.filter(validManifestRecord);
    unknownRecords = records.filter((record) => !validManifestRecord(record));
  };
  await refresh();
  stories = await recoverMissingMedia(store, stories, unknownRecords, now);
  await refresh();
  const protection = await checkProtection(store);
  // Unreadable protection must preserve loaded Stories as well as every clip.
  if (protection.needsCheck) return stories;
  const clipPaths = store.listClipPaths();
  const protectedPaths = protection.paths;
  const pending = store.readPendingTake();
  if (pending?.importPath) {
    protectedPaths.add(pending.importPath);
    protectedPaths.add(`${pending.importPath}.tmp`);
  }
  const allowed = sweep && canCleanUp({ manifest: 'ok', clipPaths, corruptBackupExists: store.corruptBackupExists(), sweepDisabled: store.sweepDisabled() });
  // Ordinary drafts expire from creation; finished replacements have their own clock.
  const cutoff = now - DRAFT_RETENTION_DAYS * 86400000;
  const removed: ManifestRecord[] = [];
  const reverted: ManifestRecord[] = [];
  const removedWithReasons: { record: ManifestRecord; reason: string }[] = [];
  const kept: ManifestRecord[] = [];
  for (const record of [...stories].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))) {
    const removedAt = record.removedAt ? Date.parse(record.removedAt) : undefined;
    const removedDraftExpired = record.state === 'draft' && Date.parse(record.createdAt) <= now - DRAFT_RETENTION_DAYS * 86400000;
    if (removedAt !== undefined && (removedAt <= now - 30 * 86400000 || removedDraftExpired)) {
      removed.push(record);
      removedWithReasons.push({ record, reason: 'deleted' });
      continue;
    }
    if (removedAt !== undefined) { kept.push(record); continue; }
    if (record.id === pending?.draftId) { kept.push(record); continue; }
    const finishedReplacement = !!record.previousMedia && (record.state === 'finished' || record.previousState === 'finished');
    const updatedAt = Date.parse(record.updatedAt);
    // Keep recently touched drafts for ten minutes, including empty drafts.
    if ((record.state === 'draft' || finishedReplacement) && updatedAt >= now - RECENT_DRAFT_GUARD_MS && updatedAt <= now) {
      kept.push(record);
      continue;
    }
    let reason: string | undefined;
    const restoredDraft = isRestoredDraft(record);
    // Older finished manifests have no replacement clock; use their last write
    // rather than the original Story's creation date.
    const expiryStart = finishedReplacement ? record.replacementStartedAt ?? record.updatedAt : record.createdAt;
    if (!restoredDraft && (record.state === 'draft' || finishedReplacement) && Date.parse(expiryStart) <= cutoff) {
      if (finishedReplacement && record.previousMedia) {
        reverted.push(record);
        kept.push({ ...record, ...previousUpload(record), state: 'finished', media: record.previousMedia, durationMs: record.previousDurationMs,
          previousMedia: undefined, previousDurationMs: undefined, previousState: undefined,
          replacementStartedAt: undefined, updatedAt: new Date(now).toISOString() });
        continue;
      }
      reason = 'expired';
    }
    // Before expiry, earlier takes retain their owner even during deduplication
    // or an incomplete recovery that cannot switch back to the earlier take.
    else if (record.previousMedia) { kept.push(record); continue; }
    else if (mediaHasMissingFiles(store, record.media) &&
      (record.state === 'finished' || (record.state === 'draft' && !restoredDraft))) reason = 'missing file';
    else if (record.state === 'draft' && !restoredDraft && kept.some((s) => s.state === 'draft' && !isRestoredDraft(s) &&
      s.readerId === record.readerId && s.bookshelfId === record.bookshelfId)) reason = 'duplicate draft';
    if (reason) {
      removed.push(record);
      removedWithReasons.push({ record, reason });
    } else kept.push(record);
  }
  // Unknown records may belong to a newer schema; retain their referenced files too.
  const referenced = fileReferences([...kept, ...unknownRecords]);
  const released = [...fileReferences(reverted)].filter((path) => !protectedPaths.has(path));
  const deleted = [...new Set([...fileReferences(removed), ...released, ...orphanClips(clipPaths, referenced, allowed, protectedPaths)])].filter((path) => !referenced.has(path));
  const tombstones = [...removed.map((record) => record.id), ...deleted];
  if (store.mergeBeforeWrite && store.hasManifestWriteLock?.() && store.withManifestWriteLock) {
    const committed = await store.withManifestWriteLock(async () => {
      if (!await store.appendTombstones(tombstones, snapshot)) return false;
      if (removed.length || reverted.length) {
        try { await persistManifest(store, kept, unknownRecords, undefined, [...stories, ...unknownRecords], snapshot); }
        catch (error) { if (error instanceof ManifestConflictError) return false; throw error; }
      }
      return true;
    });
    if (!committed) throw new ManifestConflictError();
  } else {
    // Commit deletion authority before the manifest drops its record. Web CAS
    // checks the snapshot before writing; a conflict retries against fresh data.
    if (!await store.appendTombstones(tombstones, store.mergeBeforeWrite ? snapshot : undefined)) {
      if (store.mergeBeforeWrite) throw new ManifestConflictError();
      return stories;
    }
    if (removed.length || reverted.length) await persistManifest(store, kept, unknownRecords, undefined, [...stories, ...unknownRecords], snapshot);
  }
  // Explicitly removed draft clips can be deleted during recovery; they were
  // tombstoned above and are not protected or merely unreferenced files.
  for (const path of deleted) if (!protectedPaths.has(path) && !await store.manifestReferences?.(path)) store.deleteClip(path);
  for (const record of removed) {
    const marker = protection.removalMarkers.get(record.id);
    if (marker && [...fileReferences([record])].every((path) => referenced.has(path) || protectedPaths.has(path) || !store.resolveClipUri(path))) {
      await store.clearRemovalMarker(record.id);
    }
  }
  for (const { record, reason } of removedWithReasons) await onRemoval?.(record, reason);
  return kept;
}

export async function restoreFromNewestBackup(store: ManifestStore, current: unknown[], now: number, bookshelfId: string): Promise<RestoreResult> {
  const previousProtection = await checkProtection(store);
  if (previousProtection.needsCheck) {
    const referenced = fileReferences(current);
    return { restored: 0, carried: 0, unresolvedClips: store.listClipPaths().filter((path) => !referenced.has(path)).length, cleared: false };
  }
  // A failed write or empty recovery must leave sweeping disabled across launches.
  await store.disableSweep('restore');
  const before = JSON.parse(await store.readManifest() ?? 'null');
  const pendingRestoreBackups: string[] = Array.isArray(before?.pendingRestoreBackups) ? before.pendingRestoreBackups.filter((name: unknown) => typeof name === 'string') : [];
  let merged = reconcileRemovalMarkers([...current], previousProtection, now);
  const reconciledCurrent = merged.some((record, index) => record !== current[index]);
  const ids = new Set(current.map((record) => recordInfo(record)?.id));
  const tombstones = previousProtection.tombstones;
  const usedNames: string[] = [];
  const backupReaderIds = new Map<string, string>();
  const expiredRemovalIds: string[] = [];
  const expiredRemovalPaths: string[] = [];
  const restoredAt = new Date(now).toISOString();
  let restored = 0, carried = 0, recoveredDeleted = 0, parseFailed = false;
  // Include handled but retained backups so Start fresh can be retried later.
  const backups = (await store.listCorruptBackups(true)).sort((a, b) => b.name.localeCompare(a.name));
  for (const backup of backups) {
    let records: unknown[];
    try {
      const parsed = JSON.parse(backupWithoutStoryContent(backup.json));
      records = (Array.isArray(parsed) ? parsed : parsed?.stories)?.map(sanitizeRecordNote);
      if (!Array.isArray(records)) throw new Error('Invalid backup');
      store.expectChecksums?.(records);
      // A kill before manifest promotion can leave the restore journal only in
      // an archived stage. Its records and completion intent travel together.
      if (Array.isArray(parsed?.pendingRestoreBackups)) for (const name of parsed.pendingRestoreBackups) {
        if (typeof name === 'string' && !pendingRestoreBackups.includes(name)) pendingRestoreBackups.push(name);
      }
    } catch { parseFailed = true; continue; }
    let used = 0;
    for (const record of records) {
      const info = recordInfo(record);
      // Retain the newest backup's Reader even if its referenced take is missing.
      if (typeof info?.id === 'string' && typeof info.readerId === 'string' && !backupReaderIds.has(info.id)) {
        backupReaderIds.set(info.id, info.readerId);
      }
      const id = typeof info?.id === 'string' ? info.id : undefined;
      if (id && ids.has(id)) continue;
      const recordRemovedAt = typeof info?.removedAt === 'string' && Number.isFinite(Date.parse(info.removedAt))
        ? new Date(info.removedAt).toISOString()
        : undefined;
      const markerAt = id ? previousProtection.removalMarkers.get(id)?.removedAt : undefined;
      const removalAt = recordRemovedAt && markerAt
        ? (Date.parse(recordRemovedAt) >= Date.parse(markerAt) ? recordRemovedAt : markerAt)
        : recordRemovedAt ?? markerAt;
      const paths = [...fileReferences([record])];
      // A tombstoned media path can be pruned during missing-media recovery;
      // only a Story-id tombstone means the Story itself is gone for good.
      const tombstoned = !!id && tombstones.has(id);
      if (tombstoned) {
        used++;
        if (id) expiredRemovalIds.push(id);
        expiredRemovalPaths.push(...paths);
        continue;
      }
      if (removalAt && id) {
        used++;
        if (storyRemovalPurgeAt(record, removalAt) <= now) {
          expiredRemovalIds.push(id);
          expiredRemovalPaths.push(...paths);
        } else if (validManifestRecord(record)) {
          if (store.verifyClip) for (const path of paths) await store.verifyClip(path);
          merged.push({ ...record, removedAt: removalAt });
          ids.add(id);
          recoveredDeleted++;
        }
        continue;
      }
      if (store.verifyClip) for (const path of fileReferences([record])) await store.verifyClip(path);
      if (typeof info?.id === 'string' && ids.has(info.id)) continue;
      if (typeof info?.id === 'string') ids.add(info.id);
      if (!validManifestRecord(record)) {
        merged.push(record); carried++; used++;
      } else if (!mediaHasMissingFiles(store, record.media) || record.media?.kind === 'segments' || record.previousMedia) {
        // Keep partial segmented takes and earlier takes owned until the shared
        // missing-media recovery below can reconcile every referenced segment.
        merged.push(record.state === 'draft' ? { ...record, recovered: true, restoredAt } : record); restored++; used++;
      }
    }
    if (used) usedNames.push(backup.name);
  }
  let referenced = fileReferences(merged);
  const mergedIds = new Set(merged.map((record) => recordInfo(record)?.id));
  const clips = store.listClipPaths().sort((a, b) => (store.clipModificationTime?.(b) ?? now) - (store.clipModificationTime?.(a) ?? now));
  const restoredTakeSegments = new Map<string, { paths: string[]; times: number[] }>();
  for (const path of clips) {
    const id = /^stories\/(local-[a-z0-9-]+)-[a-z0-9]+\.mp4$/.exec(path)?.[1];
    if (!id || tombstones.has(id) || tombstones.has(path) || expiredRemovalIds.includes(id) || expiredRemovalPaths.includes(path) || referenced.has(path) || mergedIds.has(id)) continue;
    const playable = store.verifyClip ? await store.verifyClip(path) : store.resolveClipUri(path);
    if (!playable) continue;
    const group = restoredTakeSegments.get(id) ?? { paths: [], times: [] };
    group.paths.push(path);
    group.times.push(store.clipModificationTime?.(path) ?? now);
    restoredTakeSegments.set(id, group);
  }
  for (const [id, group] of restoredTakeSegments) {
    const orderedPaths = group.paths
      .map((path, index) => ({ path, time: group.times[index] }))
      .sort((a, b) => a.time - b.time)
      .map(({ path }) => path);
    const timestamp = new Date(Math.min(...group.times)).toISOString();
    const media: Exclude<StoryMedia, null> = orderedPaths.length === 1
      ? { kind: 'file', relativePath: orderedPaths[0] }
      : { kind: 'segments', relativePaths: orderedPaths };
    merged.push({ id, readerId: backupReaderIds.get(id) ?? 'unknown-reader', bookshelfId, state: 'draft', recovered: true, restoredAt, createdAt: timestamp, updatedAt: timestamp, media });
    mergedIds.add(id);
    orderedPaths.forEach((path) => referenced.add(path));
    restored++;
  }
  const purgeIds = [...new Set(expiredRemovalIds)];
  const purgePaths = [...new Set(expiredRemovalPaths)].filter((path) => !fileReferences(merged).has(path));
  let purgeCommitted = false;
  if (purgeIds.length || purgePaths.length) {
    if (!await store.appendTombstones([...purgeIds, ...purgePaths])) {
      const referenced = fileReferences(merged);
      return { restored: 0, carried: 0, unresolvedClips: store.listClipPaths().filter((path) => !referenced.has(path)).length, cleared: false };
    }
    merged = merged.filter((record) => !purgeIds.includes(recordInfo(record)?.id as string));
    purgeCommitted = true;
  }
  if (restored || carried || recoveredDeleted || reconciledCurrent || purgeCommitted) {
    // Commit ownership and the restore journal before recovery can set a
    // needs-check block. Startup can then finish recovery after any interruption.
    await persistManifest(store, merged, [], [...pendingRestoreBackups, ...usedNames]);
    const unknown = merged.filter((record) => !validManifestRecord(record));
    merged = [...await recoverMissingMedia(store, merged.filter(validManifestRecord), unknown, now), ...unknown];
    referenced = fileReferences(merged);
  }
  if (purgeCommitted) {
    const protection = await checkProtection(store);
    if (!protection.needsCheck) for (const path of purgePaths) {
      if (!protection.paths.has(path) && !await store.manifestReferences?.(path)) store.deleteClip(path);
    }
    const currentIds = new Set(merged.map((record) => recordInfo(record)?.id));
    for (const id of purgeIds) {
      const paths = expiredRemovalPaths.filter((path) => !fileReferences(merged).has(path));
      if (!currentIds.has(id) && paths.every((path) => protection.paths.has(path) || !store.resolveClipUri(path))) {
        await store.clearRemovalMarker(id);
      }
    }
  }
  await store.writeProtectedClips([...previousProtection.paths].filter((path) => !referenced.has(path)));
  const unresolved = store.listClipPaths().filter((path) => !referenced.has(path));
  const protection = await checkProtection(store);
  if ((restored > 0 || recoveredDeleted > 0 || (usedNames.length > 0 && !carried) || pendingRestoreBackups.length > 0 || (!carried && !store.corruptBackupExists())) && !parseFailed && !protection.needsCheck && unresolved.every((path) => protection.paths.has(path))) {
    // A committed restore can be retried after a kill before flag removal.
    // Include stages archived during that attempt when every record is covered.
    const originalNames = new Set(backups.map((backup) => backup.name));
    const mergedIds = new Set(merged.map((record) => recordInfo(record)?.id).filter((id): id is string => typeof id === 'string'));
    const mergedPaths = fileReferences(merged);
    const completed = (await store.listCorruptBackups(true)).filter((backup) => {
      const records = backupRecords(backup.json);
      const superseded = records.length > 0 && records.every((record) => {
          const id = recordInfo(record)?.id;
          return typeof id === 'string' && mergedIds.has(id) && [...fileReferences([record])].every((path) => mergedPaths.has(path));
        }) && records.some((record) => {
          const id = recordInfo(record)?.id;
          const currentRecord = merged.find((item) => recordInfo(item)?.id === id);
          if (!currentRecord) return false;
          const stripDigest = (value: unknown) => {
            if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
            const { mediaChecksums: _checksums, ...rest } = value as Record<string, unknown>;
            return rest;
          };
          return JSON.stringify(stripDigest(withoutRecordStoryContent(record))) !== JSON.stringify(stripDigest(withoutRecordStoryContent(currentRecord)));
        });
      return superseded || ((!originalNames.has(backup.name) || pendingRestoreBackups.length > 0) && backupCovers(JSON.stringify({ stories: merged }), backup.json));
    }).map((backup) => backup.name);
    await store.clearRecoveryFlags([...new Set([...pendingRestoreBackups, ...usedNames, ...completed])], true);
    const committed = await store.readManifest();
    if (committed !== null && Object.hasOwn(JSON.parse(committed), 'pendingRestoreBackups')) {
      const { pendingRestoreBackups: _pending, ...manifest } = JSON.parse(committed);
      await store.writeManifest(JSON.stringify(manifest), store.mergeBeforeWrite ? manifestRevision(committed) : undefined);
    }
  }
  return { restored, carried, unresolvedClips: unresolved.length, cleared: !store.corruptBackupExists() && !store.sweepDisabled() };
}

export async function startFresh(store: ManifestStore, current: unknown[]) {
  const previousProtection = await checkProtection(store);
  if (previousProtection.needsCheck) return;
  const referenced = fileReferences(current);
  await store.writeProtectedClips([...new Set([...previousProtection.paths, ...store.listClipPaths().filter((path) => !referenced.has(path))])]);
  const names = (await store.listCorruptBackups(true)).map((backup) => backup.name);
  const protection = await checkProtection(store);
  const enableSweep = !protection.needsCheck && store.listClipPaths().every((path) => referenced.has(path) || protection.paths.has(path));
  await store.clearRecoveryFlags(names, enableSweep);
}
