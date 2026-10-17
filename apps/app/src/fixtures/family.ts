/**
 * Invented sample data for the Bookshelf fixture shell.
 * Do not put real family names, photos, or recordings here
 * (see docs/implementation-tracking.md).
 */
import type { Book, Bookshelf, Child, Person, ReaderRelationship, Story } from '@/domain/types';

export const people: Person[] = [
  { id: 'person-parent', displayName: 'Sample Parent' },
  { id: 'person-grandma', displayName: 'Grandma' },
  { id: 'person-aunt-sarah', displayName: 'Aunt Sarah' },
];

export const children: Child[] = [
  { id: 'child-bitsy', name: 'Bitsy' },
  { id: 'child-sample-b', name: 'Sample Child B' },
  { id: 'child-wren', name: 'Wren' },
];

export const bookshelves: Bookshelf[] = [
  { id: 'bookshelf-bitsy', childId: 'child-bitsy', ownerId: 'person-parent' },
  { id: 'bookshelf-sample-b', childId: 'child-sample-b', ownerId: 'person-parent' },
  { id: 'bookshelf-wren', childId: 'child-wren', ownerId: 'person-parent' },
];

export const readerRelationships: ReaderRelationship[] = [
  { personId: 'person-grandma', bookshelfId: 'bookshelf-bitsy', status: 'active' },
  { personId: 'person-grandma', bookshelfId: 'bookshelf-sample-b', status: 'active' },
  { personId: 'person-grandma', bookshelfId: 'bookshelf-wren', status: 'active' },
  { personId: 'person-aunt-sarah', bookshelfId: 'bookshelf-bitsy', status: 'active' },
];

/** No cover URLs yet, so Story cards exercise the fallback visual (P-04). */
export const books: Book[] = [
  {
    id: 'book-peter-rabbit',
    title: 'The Tale of Peter Rabbit',
    author: 'Beatrix Potter',
    publicDomain: true,
  },
  {
    id: 'book-velveteen-rabbit',
    title: 'The Velveteen Rabbit',
    author: 'Margery Williams',
    publicDomain: true,
  },
];

/** Deliberately not in date order; the repository sorts newest first. */
export const stories: Story[] = [
  {
    id: 'story-peter-rabbit',
    type: 'book-reading',
    bookId: 'book-peter-rabbit',
    readerId: 'person-grandma',
    createdAt: '2026-09-18T16:00:00Z',
    submissionState: 'submitted',
    bookshelfIds: ['bookshelf-bitsy', 'bookshelf-sample-b'],
  },
  {
    id: 'story-velveteen-rabbit',
    type: 'book-reading',
    bookId: 'book-velveteen-rabbit',
    readerId: 'person-aunt-sarah',
    createdAt: '2026-09-12T16:00:00Z',
    submissionState: 'submitted',
    bookshelfIds: ['bookshelf-bitsy'],
  },
  {
    id: 'story-when-grandma-was-little',
    type: 'personal',
    prompt: 'A story about when you were little',
    readerId: 'person-grandma',
    createdAt: '2026-09-25T16:00:00Z',
    submissionState: 'submitted',
    bookshelfIds: ['bookshelf-bitsy'],
  },
];

export const DEFAULT_BOOKSHELF_ID = 'bookshelf-bitsy';
