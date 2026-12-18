import { reportClientFailure } from './client-failure-reporting';
import { isFamilyAvatarKey, isValidFamilyName, normalizeFamilyName } from '@/domain/family-setup';
import type { FamilyRepository, ParentProfile } from './family-repository';
import { getSupabaseClient } from './supabase-client';
import { supabaseStoryRepository } from './supabase-story-repository';

export const supabaseFamilyRepository: FamilyRepository = {
  async getProfile(userId): Promise<ParentProfile | undefined> {
    const client = await getSupabaseClient();
    const { data, error } = await client.from('profiles')
      .select('display_name, avatar_key')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) { reportClientFailure({ source: 'family', phase: 'getProfile', error }); throw new Error('Could not load your profile'); }
    return data ? {
      displayName: data.display_name,
      ...(isFamilyAvatarKey(data.avatar_key) ? { avatarKey: data.avatar_key } : {}),
    } : undefined;
  },

  async saveProfile(userId, profile): Promise<void> {
    const displayName = normalizeFamilyName(profile.displayName);
    if (!isValidFamilyName(displayName, 80) || (profile.avatarKey && !isFamilyAvatarKey(profile.avatarKey))) {
      throw new Error('Check your profile details and try again');
    }
    try {
      const client = await getSupabaseClient();
      const { data, error } = await client.from('profiles').upsert({
        user_id: userId,
        display_name: displayName,
        avatar_key: profile.avatarKey ?? null,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' }).select('user_id').maybeSingle();
      if (error) throw error;
      if (data?.user_id !== userId) throw new Error();
    } catch (error) {
      reportClientFailure({ source: 'family', phase: 'saveProfile', error });
      throw new Error('We couldn’t save your profile. Try again.');
    }
  },

  async listOwnedBookshelves(userId) {
    const shelves = await supabaseStoryRepository.listBookshelves({ id: userId, role: 'parent' });
    return shelves.filter((shelf) => shelf.ownerId === userId);
  },

  async createChildBookshelf(input) {
    const childName = normalizeFamilyName(input.childName);
    if (!isValidFamilyName(childName, 60) || (input.avatarKey && !isFamilyAvatarKey(input.avatarKey))) {
      throw new Error('Enter a Child name and try again');
    }
    try {
      const client = await getSupabaseClient();
      const { data, error } = await client.rpc('create_child_bookshelf', {
        target_child_name: childName,
        target_avatar_key: input.avatarKey ?? null,
      });
      const { data: authData, error: authError } = await client.auth.getUser();
      const created = Array.isArray(data) ? data[0] : undefined;
      if (error) throw error;
      if (authError) throw authError;
      if (typeof authData.user?.id !== 'string' ||
        typeof created?.bookshelf_id !== 'string' || typeof created?.child_id !== 'string') {
        throw new Error();
      }
      return {
        id: created.bookshelf_id,
        childId: created.child_id,
        childName,
        ...(input.avatarKey ? { childAvatarKey: input.avatarKey } : {}),
        ownerId: authData.user.id,
        viewerRole: 'parent',
        name: `${childName}’s Bookshelf`,
        storyCount: 0,
        readerCount: 0,
      };
    } catch (error) {
      reportClientFailure({ source: 'family', phase: 'createChildBookshelf', error });
      throw new Error('We couldn’t create this Bookshelf. Try again.');
    }
  },

  async updateChildBookshelf(bookshelfId, input) {
    const childName = normalizeFamilyName(input.childName);
    if (!isValidFamilyName(childName, 60) || (input.avatarKey && !isFamilyAvatarKey(input.avatarKey))) {
      throw new Error('Enter a Child name and try again');
    }
    try {
      const client = await getSupabaseClient();
      const { data, error } = await client.rpc('update_child_bookshelf', {
        target_bookshelf_id: bookshelfId,
        target_child_name: childName,
        target_avatar_key: input.avatarKey ?? null,
      });
      const { data: authData, error: authError } = await client.auth.getUser();
      const updated = Array.isArray(data) ? data[0] : undefined;
      if (error) throw error;
      if (authError) throw authError;
      if (typeof authData.user?.id !== 'string' ||
        typeof updated?.bookshelf_id !== 'string' || typeof updated?.child_id !== 'string') {
        throw new Error();
      }
      return {
        id: updated.bookshelf_id,
        childId: updated.child_id,
        childName,
        ...(input.avatarKey ? { childAvatarKey: input.avatarKey } : {}),
        ...(typeof updated.photo_path === 'string' ? { childPhotoPath: updated.photo_path } : {}),
        ownerId: authData.user.id,
        viewerRole: 'parent',
        name: `${childName}’s Bookshelf`,
        storyCount: 0,
        readerCount: 0,
      };
    } catch (error) {
      reportClientFailure({ source: 'family', phase: 'updateChildBookshelf', error });
      throw new Error('We couldn’t save this Child. Try again.');
    }
  },

  async listReusableStories(userId, sourceBookshelfId) {
    const shelves = await supabaseStoryRepository.listBookshelves({ id: userId, role: 'parent' });
    if (!shelves.some((shelf) => shelf.id === sourceBookshelfId && shelf.ownerId === userId)) {
      throw new Error('These Stories are not available to add');
    }
    return supabaseStoryRepository.listStories(sourceBookshelfId, { id: userId, role: 'parent' });
  },

  async shareStories(sourceBookshelfId, targetBookshelfId, storyIds) {
    const uniqueStoryIds = [...new Set(storyIds)];
    if (!uniqueStoryIds.length) return 0;
    if (uniqueStoryIds.length !== storyIds.length || uniqueStoryIds.length > 100) {
      throw new Error('Choose up to 100 Stories to add');
    }
    try {
      const client = await getSupabaseClient();
      const { data, error } = await client.rpc('share_stories_with_owned_bookshelf', {
        target_source_bookshelf_id: sourceBookshelfId,
        target_bookshelf_id: targetBookshelfId,
        target_story_ids: uniqueStoryIds,
      });
      if (error) throw error;
      if (typeof data !== 'number' || data < 0) throw new Error();
      return data;
    } catch (error) {
      reportClientFailure({ source: 'family', phase: 'shareStories', error });
      throw new Error('We couldn’t add those Stories. Try again.');
    }
  },
};
