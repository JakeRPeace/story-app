import type { FamilyAvatarKey } from '@/domain/family-setup';
import type { BookshelfSummary, StorySummary } from './story-repository';

export type ParentProfile = {
  displayName: string;
  avatarKey?: FamilyAvatarKey;
};

export type CreateChildBookshelfInput = {
  childName: string;
  avatarKey?: FamilyAvatarKey;
};

export interface FamilyRepository {
  getProfile(userId: string): Promise<ParentProfile | undefined>;
  saveProfile(userId: string, profile: ParentProfile): Promise<void>;
  listOwnedBookshelves(userId: string): Promise<BookshelfSummary[]>;
  createChildBookshelf(input: CreateChildBookshelfInput): Promise<BookshelfSummary>;
  updateChildBookshelf(bookshelfId: string, input: CreateChildBookshelfInput): Promise<BookshelfSummary>;
  listReusableStories(userId: string, sourceBookshelfId: string): Promise<StorySummary[]>;
  shareStories(sourceBookshelfId: string, targetBookshelfId: string, storyIds: readonly string[]): Promise<number>;
}
