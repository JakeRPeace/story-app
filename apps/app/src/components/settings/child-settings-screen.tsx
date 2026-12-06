import { useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { ChildAvatar } from '@/components/avatar/child-avatar';
import { FamilyAvatarChoice } from '@/components/parent-setup/family-avatar-choice';
import { confirmRemoveReader } from '@/components/confirm';
import { PlayerButton } from '@/components/player/player-buttons';
import { readerRowTestIdPart } from '@/components/readers/readers-screen';
import { isReadersFeatureEnabled } from '@/components/readers/readers-helpers';
import { ChildPhotoPicker } from '@/components/settings/child-photo-picker';
import { ThemedText } from '@/components/themed-text';
import { FontFamily, Palette, Radii, SpacingScale } from '@/constants/theme';
import { familyRepository, useAppStories } from '@/data';
import { clearChildPhoto, uploadChildPhoto } from '@/data/child-photo-storage';
import { readerInvitationRepository, type ReaderInvitation } from '@/data/reader-invitation-repository';
import type { FamilyAvatarKey } from '@/domain/family-setup';
import { isValidFamilyName, normalizeFamilyName } from '@/domain/family-setup';
import { presentInviteLink } from '@/lib/present-invite-link';
import { addSafeAreaInset } from '@/lib/safe-area-content';

/** Edit one child, their photo, invite links, and Readers. */
export function ChildSettingsScreen({ bookshelfId }: { bookshelfId: string }) {
  const insets = useSafeAreaInsets();
  const { session, provider } = useAuth();
  const { repository, hydrated, retryLoad } = useAppStories();
  const viewer = useMemo(() => resolveStoryViewer(session), [session]);
  const shelf = viewer ? repository.getBookshelf(bookshelfId, viewer) : undefined;
  const hosted = provider === 'supabase';
  const readersEnabled = isReadersFeatureEnabled(process.env.EXPO_PUBLIC_READERS);
  const canEdit = hosted && viewer?.role === 'parent' && !!shelf && (!shelf.ownerId || shelf.ownerId === viewer.id);
  const [name, setName] = useState(shelf?.childName ?? '');
  const [avatarKey, setAvatarKey] = useState<FamilyAvatarKey | undefined>(shelf?.childAvatarKey);
  const [photoPath, setPhotoPath] = useState(shelf?.childPhotoPath);
  const [readers, setReaders] = useState<ReaderInvitation[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const serverKey = [shelf?.id, shelf?.childName, shelf?.childAvatarKey, shelf?.childPhotoPath].join('|');
  const [trackedKey, setTrackedKey] = useState(serverKey);
  if (trackedKey !== serverKey) {
    setTrackedKey(serverKey);
    setName(shelf?.childName ?? '');
    setAvatarKey(shelf?.childAvatarKey);
    setPhotoPath(shelf?.childPhotoPath);
  }

  const shelfId = shelf?.id;
  useEffect(() => {
    if (!canEdit || !readersEnabled || !shelfId) return undefined;
    let cancelled = false;
    void readerInvitationRepository.listForBookshelf(shelfId)
      .then((rows) => { if (!cancelled) setReaders(rows); })
      .catch(() => { if (!cancelled) setError('Readers could not be loaded. No access changed.'); });
    return () => { cancelled = true; };
  }, [canEdit, readersEnabled, shelfId]);

  async function saveChild() {
    if (!canEdit || !shelf || busy) return;
    const cleanName = normalizeFamilyName(name);
    if (!isValidFamilyName(cleanName, 60)) {
      setError('Enter a Child name and try again.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await familyRepository.updateChildBookshelf(shelf.id, {
        childName: cleanName,
        ...(avatarKey ? { avatarKey } : {}),
      });
      await retryLoad();
      setMessage('Saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'We couldn’t save this Child. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function savePhoto(bytes: Uint8Array) {
    if (!canEdit || !shelf?.childId || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const path = await uploadChildPhoto(shelf.id, shelf.childId, bytes);
      setPhotoPath(path);
      await retryLoad();
      setMessage('Photo saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'We couldn’t save this photo. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function removePhoto() {
    if (!canEdit || !shelf || busy) return;
    setBusy(true);
    setError('');
    try {
      await clearChildPhoto(shelf.id);
      setPhotoPath(undefined);
      await retryLoad();
      setMessage('Photo removed.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'We couldn’t remove this photo. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function shareLink() {
    if (!canEdit || !shelf || busy) return;
    setBusy(true);
    setError('');
    try {
      const created = await readerInvitationRepository.createLink(shelf.id);
      const text = 'You’re invited to add Stories in Family Story.';
      const webShare = Platform.OS === 'web' && typeof navigator !== 'undefined' && typeof navigator.share === 'function'
        ? (payload: { title: string; text: string; url: string }) => navigator.share(payload).then(() => undefined)
        : undefined;
      const webCopy = Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText
        ? (value: string) => navigator.clipboard.writeText(value)
        : undefined;
      let outcome: 'shared' | 'copied' | 'dismissed' = 'dismissed';
      try {
        outcome = await presentInviteLink(created.inviteUrl, text, {
          platform: Platform.OS,
          ...(webShare ? { webShare } : {}),
          ...(webCopy ? { webCopy } : {}),
          nativeShare: (message) => Share.share({ message }),
          sharedAction: Share.sharedAction,
        });
      } catch {
        outcome = 'dismissed';
      }
      if (outcome === 'dismissed') {
        try {
          await readerInvitationRepository.cancel(created.invitationId);
          setMessage('Invite link was not shared.');
        } catch {
          setError('The share was dismissed. Revoke the invite link if it is still listed.');
        }
      }
      const rows = await readerInvitationRepository.listForBookshelf(shelf.id);
      setReaders(rows);
      if (outcome === 'copied') setMessage('Invite link copied.');
      if (outcome === 'shared') setMessage('Invite link ready.');
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') return;
      setError(cause instanceof Error ? cause.message : 'The invite link could not be created. No access changed.');
    } finally {
      setBusy(false);
    }
  }

  async function revoke(invitationId: string) {
    if (!shelf || busy) return;
    setBusy(true);
    setError('');
    try {
      await readerInvitationRepository.cancel(invitationId);
      setReaders(await readerInvitationRepository.listForBookshelf(shelf.id));
      setMessage('Invite link revoked.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'That invite link could not be revoked.');
    } finally {
      setBusy(false);
    }
  }

  async function removeReader(reader: ReaderInvitation) {
    if (!shelf || !reader.readerId || busy) return;
    const label = reader.displayName || reader.email || 'this Reader';
    if (!await confirmRemoveReader(label)) return;
    setBusy(true);
    setError('');
    try {
      await readerInvitationRepository.removeReader(shelf.id, reader.readerId);
      setReaders(await readerInvitationRepository.listForBookshelf(shelf.id));
      setMessage('Reader removed.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'That Reader could not be removed.');
    } finally {
      setBusy(false);
    }
  }

  const pendingLinks = readers.filter((reader) => reader.status === 'pending' && reader.email === '');
  const people = readers.filter((reader) => reader.email !== '');

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: addSafeAreaInset(SpacingScale.xl, insets.bottom) }]}>
        {!hydrated ? <ThemedText>Opening this child…</ThemedText> : null}
        {hydrated && (!shelf || viewer?.role !== 'parent') ? (
          <ThemedText>Only the Parent for this child can open these settings.</ThemedText>
        ) : null}
        {shelf && viewer?.role === 'parent' ? (
          <>
            <View style={styles.heading}>
              <ChildAvatar photoPath={photoPath} avatarKey={avatarKey} fallbackLabel={shelf.childName ?? ''} size={72} />
              <ThemedText type="subtitle" accessibilityRole="header">{shelf.childName ?? 'Your child'}</ThemedText>
            </View>
            {!hosted ? (
              <ThemedText testID="child-settings-local-notice">
                Editing, photos, and invite links need the hosted preview. Expo Go local demo mode can review this child, and accepting a real invite link needs hosted sign-in.
              </ThemedText>
            ) : (
              <>
                <ThemedText style={styles.label}>Name</ThemedText>
                <TextInput
                  testID="child-settings-name"
                  value={name}
                  onChangeText={setName}
                  maxLength={80}
                  accessibilityLabel="Child name"
                  style={styles.input}
                />
                <FamilyAvatarChoice value={avatarKey} onChange={setAvatarKey} label="Preset avatar" />
                <PlayerButton label="Save child" testID="child-settings-save" variant="onMediaPrimary" disabled={busy} onPress={() => { void saveChild(); }} />
                <ThemedText type="smallBold">Profile photo</ThemedText>
                <ThemedText themeColor="textSecondary">Photos are resized on this device and private. Family members see a short-lived link, and the preset avatar stays if there is no photo.</ThemedText>
                <ChildPhotoPicker disabled={busy || !shelf.childId} onPhoto={(bytes) => { void savePhoto(bytes); }} onError={setError} />
                {photoPath ? (
                  <PlayerButton label="Remove photo" testID="child-settings-remove-photo" variant="destructiveQuiet" disabled={busy} onPress={() => { void removePhoto(); }} />
                ) : null}
                <ThemedText type="smallBold">Readers</ThemedText>
                {!readersEnabled ? (
                  <ThemedText testID="child-settings-readers-off">Reader invite links stay off until Readers are enabled.</ThemedText>
                ) : (
                  <>
                    <PlayerButton label="Share invite link" testID="child-settings-share-link" disabled={busy} onPress={() => { void shareLink(); }} />
                    {pendingLinks.map((link) => (
                      <View key={link.id} style={styles.row}>
                        <ThemedText>Invite link</ThemedText>
                        <PlayerButton
                          label="Revoke"
                          testID={`settings-revoke-${readerRowTestIdPart(link.id)}`}
                          variant="destructiveQuiet"
                          disabled={busy}
                          onPress={() => { void revoke(link.id); }}
                        />
                      </View>
                    ))}
                    {people.map((reader) => (
                      <View key={reader.id} style={styles.row}>
                        <View style={styles.readerCopy}>
                          <ThemedText>{reader.displayName || reader.email}</ThemedText>
                          <ThemedText themeColor="textSecondary">{reader.status}</ThemedText>
                        </View>
                        {reader.readerId && reader.status === 'active' ? (
                          <PlayerButton
                            label="Remove"
                            testID={`settings-remove-${readerRowTestIdPart(reader.readerId)}`}
                            variant="destructiveQuiet"
                            disabled={busy}
                            onPress={() => { void removeReader(reader); }}
                          />
                        ) : null}
                      </View>
                    ))}
                  </>
                )}
              </>
            )}
            {message ? <ThemedText testID="child-settings-message">{message}</ThemedText> : null}
            {error ? <ThemedText testID="child-settings-error">{error}</ThemedText> : null}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.paper },
  content: { padding: SpacingScale.md, gap: SpacingScale.sm },
  heading: { flexDirection: 'row', alignItems: 'center', gap: SpacingScale.sm },
  label: { fontFamily: FontFamily.bodySemiBold },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: Palette.cardBorder,
    borderRadius: Radii.md,
    paddingHorizontal: SpacingScale.sm,
    fontFamily: FontFamily.body,
    color: Palette.ink,
    backgroundColor: Palette.white,
  },
  row: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SpacingScale.sm,
  },
  readerCopy: { flex: 1 },
});
