import type { Role } from '@/auth/types';

/**
 * Per-Bookshelf capabilities derived from ownership and active membership.
 * Replaces global "Parent mode" vs. "Reader mode" UI branching so one unified
 * interface works seamlessly for owners, invited contributors, and mixed accounts.
 */
export type BookshelfCapabilities = {
  /** Owns and manages this child's Bookshelf (photo, name, invite links, Readers). */
  canManage: boolean;
  /** Can view, invite, and remove Readers on this Bookshelf. */
  canManageReaders: boolean;
  /** Can browse every Story on this Bookshelf (false = own Stories only). */
  canViewAllStories: boolean;
  /** Can record and add a Story to this Bookshelf. */
  canRecordStory: boolean;
};

export type BookshelfCapabilityTarget = {
  ownerId?: string;
  viewerRole?: Role;
  recordable?: boolean;
};

export type BookshelfCapabilityViewer = {
  id?: string;
  role?: Role;
};

export function resolveBookshelfCapabilities(
  bookshelf: BookshelfCapabilityTarget | undefined,
  viewer: BookshelfCapabilityViewer | null | undefined,
): BookshelfCapabilities {
  if (!bookshelf || !viewer?.id) {
    return {
      canManage: false,
      canManageReaders: false,
      canViewAllStories: false,
      canRecordStory: false,
    };
  }
  const effectiveRole = bookshelf.viewerRole ?? viewer.role;
  const isOwner = effectiveRole === 'parent' && (!bookshelf.ownerId || bookshelf.ownerId === viewer.id);
  const canViewAllStories = effectiveRole === 'parent';
  const canRecordStory = bookshelf.recordable !== false && (effectiveRole === 'parent' || effectiveRole === 'reader');
  return {
    canManage: isOwner,
    canManageReaders: isOwner,
    canViewAllStories,
    canRecordStory,
  };
}
