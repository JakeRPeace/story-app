/**
 * Product-level domain types, following PRD §11 ("Product-Level Data Objects").
 * These describe what the product represents, not a storage schema or API contract;
 * both remain open decisions (see docs/architecture/decision-register.md, A-04).
 */

/** A Person with an account. Roles (Parent/Reader) are contextual to each Bookshelf. */
export type Person = {
  id: string;
  /** Name shown in the product, e.g. "Grandma" in "Read by Grandma". */
  displayName: string;
  profileImageUrl?: string;
  /** A bundled Watercolor Garden avatar; no family image is uploaded in v1. */
  avatarKey?: 'flower' | 'leaf' | 'bird' | 'book';
};

/** A child has no account in the MVP and has exactly one Bookshelf. */
export type Child = {
  id: string;
  name: string;
  avatarUrl?: string;
  avatarKey?: 'flower' | 'leaf' | 'bird' | 'book';
};

/** One child's collection of Stories, e.g. "Bitsy's Bookshelf". */
export type Bookshelf = {
  id: string;
  childId: string;
  ownerId: string;
};

export type ReaderRelationshipStatus = 'pending' | 'active' | 'removed' | 'declined' | 'expired';

/** Connects a Person to a Bookshelf as a Reader. */
export type ReaderRelationship = {
  personId: string;
  bookshelfId: string;
  status: ReaderRelationshipStatus;
};

/** A public-domain children's book associated with a Book Reading Story. */
export type Book = {
  id: string;
  title: string;
  author?: string;
  coverUrl?: string;
  /** Eligible as public domain in the supported territory (source still open, P-02). */
  publicDomain: true;
  sourceRef?: string;
};

export type StoryType = 'book-reading' | 'personal';

export type StorySubmissionState = 'uploading' | 'failed' | 'submitted';

type StoryBase = {
  id: string;
  readerId: string;
  /** ISO 8601 timestamp. */
  createdAt: string;
  submissionState: StorySubmissionState;
  /** Story–Bookshelf availability: one Story, shared without duplication. */
  bookshelfIds: string[];
  /** Optional title supplied by the Reader; book title/prompt remain the fallback. */
  title?: string;
  /** Playback source; added with the Story Player milestone. */
  videoUrl?: string;
  /** Optional private message from the Reader to the listener. */
  note?: string;
};

/** A reading of one public-domain Book; the Book is required. */
export type BookReadingStory = StoryBase & {
  type: 'book-reading';
  bookId: string;
};

/** A personal story; the title and prompt are both optional (PRD §13). */
export type PersonalStory = StoryBase & {
  type: 'personal';
  personalTitle?: string;
  prompt?: string;
};

/** One completed recording by a Reader, discriminated by `type`. */
export type Story = BookReadingStory | PersonalStory;
