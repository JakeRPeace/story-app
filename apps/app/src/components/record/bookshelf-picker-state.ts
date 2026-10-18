import type { BookshelfSummary } from '@/data/story-repository';

export type ReaderBookshelfMembership = {
  personId: string;
  bookshelfId: string;
  status: string;
  role: string;
};

export function isActiveReaderMember(
  readerId: string,
  bookshelfId: string,
  memberships: readonly ReaderBookshelfMembership[],
): boolean {
  return memberships.some((membership) => membership.personId === readerId
    && membership.bookshelfId === bookshelfId
    && membership.status === 'active'
    && membership.role === 'reader');
}

/** listBookshelves is already scoped to the current viewer; role summaries mark active membership. */
export function filterActiveReaderBookshelves(bookshelves: readonly BookshelfSummary[]): BookshelfSummary[] {
  return bookshelves.filter((bookshelf) => bookshelf.recordable !== false
    && (bookshelf.viewerRole === 'reader' || bookshelf.viewerRole === 'parent'));
}

export function shouldShowBookshelfPicker(bookshelves: readonly BookshelfSummary[]): boolean {
  return bookshelves.length > 0;
}

export function initialBookshelfSelection(
  bookshelves: readonly BookshelfSummary[],
  startedBookshelfId?: string,
): string[] {
  if (bookshelves.length === 0) return [];
  const availableIds = new Set(bookshelves.map((bookshelf) => bookshelf.id));
  const firstId = startedBookshelfId && availableIds.has(startedBookshelfId)
    ? startedBookshelfId
    : bookshelves.length === 1 ? bookshelves[0].id : undefined;
  return firstId ? [firstId] : [];
}

/** Restore only currently recordable Bookshelves; old or stale ids never stay selected. */
export function restoreBookshelfSelection(
  persistedBookshelfIds: readonly string[] | undefined,
  availableBookshelves: readonly BookshelfSummary[],
  startedBookshelfId?: string,
  reservedBookshelfId?: string,
): string[] {
  const availableIds = new Set(availableBookshelves.map((bookshelf) => bookshelf.id));
  const selected = [...new Set((persistedBookshelfIds ?? []).filter((id) => availableIds.has(id)))];
  if (reservedBookshelfId && availableIds.has(reservedBookshelfId) && !selected.includes(reservedBookshelfId)) {
    selected.unshift(reservedBookshelfId);
  }
  if (persistedBookshelfIds === undefined && selected.length === 0) selected.push(...initialBookshelfSelection(availableBookshelves, startedBookshelfId));
  return selected;
}

export function toggleBookshelfSelection(
  selectedBookshelfIds: readonly string[],
  bookshelfId: string,
  availableBookshelves: readonly BookshelfSummary[],
  reservedBookshelfId?: string,
): string[] {
  const availableIds = new Set(availableBookshelves.map((bookshelf) => bookshelf.id));
  const selected = [...new Set(selectedBookshelfIds)].filter((id) => availableIds.has(id));
  if (reservedBookshelfId && availableIds.has(reservedBookshelfId) && !selected.includes(reservedBookshelfId)) {
    selected.unshift(reservedBookshelfId);
  }
  if (!availableIds.has(bookshelfId)) return selected;
  if (selected.includes(bookshelfId)) {
    if (bookshelfId === reservedBookshelfId) return selected;
    return selected.filter((id) => id !== bookshelfId);
  }
  return [...selected, bookshelfId];
}

export function canPublishToBookshelves(
  selectedBookshelfIds: readonly string[],
  availableBookshelves: readonly BookshelfSummary[],
  reservedBookshelfId?: string,
): boolean {
  const availableIds = new Set(availableBookshelves.map((bookshelf) => bookshelf.id));
  const selected = [...new Set(selectedBookshelfIds)];
  return selected.length > 0
    && selected.every((id) => availableIds.has(id))
    && (!reservedBookshelfId || selected.includes(reservedBookshelfId));
}

/** Pick the reservation/media Bookshelf without changing the selection's display order. */
export function primaryBookshelfId(
  selectedBookshelfIds: readonly string[],
  startedBookshelfId: string,
  availableBookshelves: readonly Pick<BookshelfSummary, 'id'>[],
  reservedBookshelfId?: string,
): string | undefined {
  const selected = new Set(selectedBookshelfIds);
  if (reservedBookshelfId) {
    return selected.has(reservedBookshelfId)
      && availableBookshelves.some((bookshelf) => bookshelf.id === reservedBookshelfId)
      ? reservedBookshelfId
      : undefined;
  }
  if (selected.has(startedBookshelfId)
    && availableBookshelves.some((bookshelf) => bookshelf.id === startedBookshelfId)) {
    return startedBookshelfId;
  }
  return availableBookshelves.find((bookshelf) => selected.has(bookshelf.id))?.id;
}
