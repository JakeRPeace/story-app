import type { BookshelfSummary } from '@/data/story-repository';

export type ReaderBookshelfMembership = {
  personId: string;
  bookshelfId: string;
  status: string;
  role?: string;
};

export function isActiveReaderMember(
  readerId: string,
  bookshelfId: string,
  memberships: readonly ReaderBookshelfMembership[],
): boolean {
  return memberships.some((membership) => membership.personId === readerId
    && membership.bookshelfId === bookshelfId
    && membership.status === 'active'
    && (membership.role === undefined || membership.role === 'reader'));
}

/** listBookshelves is already scoped to the current viewer; role summaries mark active membership. */
export function filterActiveReaderBookshelves(bookshelves: readonly BookshelfSummary[]): BookshelfSummary[] {
  return bookshelves.filter((bookshelf) => bookshelf.viewerRole === 'reader');
}

export function shouldShowBookshelfPicker(bookshelves: readonly BookshelfSummary[]): boolean {
  return bookshelves.length > 1;
}

export function initialBookshelfSelection(
  bookshelves: readonly BookshelfSummary[],
  startedBookshelfId?: string,
): string[] {
  if (bookshelves.length === 0) return [];
  const availableIds = new Set(bookshelves.map((bookshelf) => bookshelf.id));
  const firstId = startedBookshelfId && availableIds.has(startedBookshelfId)
    ? startedBookshelfId
    : bookshelves[0].id;
  return firstId ? [firstId] : [];
}

export function toggleBookshelfSelection(
  selectedBookshelfIds: readonly string[],
  bookshelfId: string,
  availableBookshelves: readonly BookshelfSummary[],
): string[] {
  const availableIds = new Set(availableBookshelves.map((bookshelf) => bookshelf.id));
  const selected = [...new Set(selectedBookshelfIds)].filter((id) => availableIds.has(id));
  if (!availableIds.has(bookshelfId)) return selected;
  if (selected.includes(bookshelfId)) {
    return selected.length <= 1 ? selected : selected.filter((id) => id !== bookshelfId);
  }
  return [...selected, bookshelfId];
}

export function canPublishToBookshelves(
  selectedBookshelfIds: readonly string[],
  availableBookshelves: readonly BookshelfSummary[],
): boolean {
  const availableIds = new Set(availableBookshelves.map((bookshelf) => bookshelf.id));
  const selected = [...new Set(selectedBookshelfIds)];
  return selected.length > 0
    && selected.every((id) => availableIds.has(id));
}

/** Pick the reservation/media Bookshelf without changing the selection's display order. */
export function primaryBookshelfId(
  selectedBookshelfIds: readonly string[],
  startedBookshelfId: string,
  availableBookshelves: readonly Pick<BookshelfSummary, 'id'>[],
): string | undefined {
  const selected = new Set(selectedBookshelfIds);
  if (selected.has(startedBookshelfId)
    && availableBookshelves.some((bookshelf) => bookshelf.id === startedBookshelfId)) {
    return startedBookshelfId;
  }
  return availableBookshelves.find((bookshelf) => selected.has(bookshelf.id))?.id;
}
