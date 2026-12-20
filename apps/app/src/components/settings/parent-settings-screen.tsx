import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/auth-provider';
import { resolveStoryViewer } from '@/auth/story-viewer';
import { ChildAvatar } from '@/components/avatar/child-avatar';
import { GardenArtwork } from '@/components/garden/garden-artwork';
import { FamilyAvatarChoice, FamilyAvatarMark } from '@/components/parent-setup/family-avatar-choice';
import { PlayerButton, PlayerLinkButton } from '@/components/player/player-buttons';
import { readerRowTestIdPart } from '@/components/readers/readers-screen';
import { ThemedText } from '@/components/themed-text';
import { BookplateCard } from '@/components/ui/bookplate-card';
import { MotionView, StoryReveal, usePressSpring } from '@/components/ui/motion';
import { NoticeBanner } from '@/components/ui/notice-banner';
import { PaperWash } from '@/components/ui/paper-wash';
import { BookshelfMaxWidth, FontFamily, Palette, SpacingScale, Tactile } from '@/constants/theme';
import { familyRepository, useAppStories } from '@/data';
import { resolveBookshelfCapabilities } from '@/data/bookshelf-capabilities';
import type { BookshelfSummary } from '@/data/story-repository';
import { isValidFamilyName, normalizeFamilyName, type FamilyAvatarKey } from '@/domain/family-setup';
import { addSafeAreaInset } from '@/lib/safe-area-content';

/** Universal Account & Settings screen: profile editing, sign out, and any children you manage. */
export function ParentSettingsScreen() {
  const insets = useSafeAreaInsets();
  const { session, provider, status, refresh, signOut } = useAuth();
  const { repository, hydrated } = useAppStories();
  const viewer = useMemo(() => resolveStoryViewer(session), [session]);
  const children = viewer
    ? repository
        .listBookshelves(viewer)
        .filter((shelf) => resolveBookshelfCapabilities(shelf, viewer).canManage)
    : [];
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileName, setProfileName] = useState(session?.identity.displayName ?? '');
  const [profileAvatar, setProfileAvatar] = useState<FamilyAvatarKey | undefined>(session?.identity.avatarKey);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  const [profileError, setProfileError] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);

  const cleanProfileName = normalizeFamilyName(profileName);

  function openProfileEditor() {
    setProfileName(session?.identity.displayName ?? '');
    setProfileAvatar(session?.identity.avatarKey);
    setProfileMessage('');
    setProfileError(false);
    setEditingProfile(true);
  }

  async function saveProfile() {
    if (!session || savingProfile || !isValidFamilyName(cleanProfileName, 80)) return;
    setSavingProfile(true);
    setProfileMessage('');
    setProfileError(false);
    try {
      await familyRepository.saveProfile(session.identity.id, {
        displayName: cleanProfileName,
        ...(profileAvatar ? { avatarKey: profileAvatar } : {}),
      });
      await refresh();
      setEditingProfile(false);
      setProfileMessage('Profile saved.');
    } catch {
      setProfileError(true);
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError(false);
    try {
      await signOut();
      router.dismissTo('/');
    } catch {
      setSignOutError(true);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <View style={styles.screen}>
      <PaperWash />
      <SafeAreaView style={styles.safeArea} edges={['left', 'right', 'bottom']}>
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: addSafeAreaInset(SpacingScale.xxl, insets.bottom) },
          ]}>
          <View style={styles.content}>
            <View style={styles.headerRow}>
              <View style={styles.heading}>
                <ThemedText type="title" accessibilityRole="header">Account & Settings</ThemedText>
                <ThemedText type="tagline">Your profile and Your Library.</ThemedText>
              </View>
              <GardenArtwork variant="sprig" style={styles.sprig} />
            </View>
            {provider !== 'supabase' && (
              <NoticeBanner tone="warm">
                <ThemedText testID="settings-hosted-notice" type="small">
                  Adding photos and invite links need the hosted preview. In local or Expo Go demo mode you can still review each child.
                </ThemedText>
              </NoticeBanner>
            )}
            {status === 'loading' ? (
              <ThemedText themeColor="textSecondary">Opening your account…</ThemedText>
            ) : !session ? (
              <BookplateCard tone="vellum" style={styles.emptyCard}>
                <ThemedText style={styles.centered}>Sign in to manage your profile and Bookshelves.</ThemedText>
                <PlayerLinkButton href="/" label="Back to Your Library" variant="onMediaPrimary" fullWidth />
              </BookplateCard>
            ) : (
              <>
                <BookplateCard tone="vellum" style={styles.profileCard}>
                  <View style={styles.profileHeader}>
                    <FamilyAvatarMark
                      avatarKey={session.identity.avatarKey}
                      fallbackLabel={session.identity.displayName}
                      size={44}
                    />
                    <View style={styles.rowCopy}>
                      <ThemedText type="cardTitle">Your profile</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                        {session.identity.displayName}
                      </ThemedText>
                    </View>
                    {provider === 'supabase' && !editingProfile ? (
                      <PlayerButton
                        label="Edit"
                        testID="settings-edit-profile"
                        variant="onMediaSecondary"
                        onPress={openProfileEditor}
                      />
                    ) : null}
                  </View>
                  {profileMessage ? (
                    <NoticeBanner tone="info" testID="settings-profile-message">
                      <ThemedText type="small">{profileMessage}</ThemedText>
                    </NoticeBanner>
                  ) : null}
                  {provider === 'supabase' && editingProfile ? (
                    <StoryReveal distance={6} duration={240} style={styles.profileForm}>
                      <View style={styles.fieldGroup}>
                        <ThemedText type="smallBold" style={styles.fieldLabel}>Your name</ThemedText>
                        <TextInput
                          testID="settings-profile-name"
                          accessibilityLabel="Your name"
                          value={profileName}
                          onChangeText={setProfileName}
                          onSubmitEditing={() => void saveProfile()}
                          autoCapitalize="words"
                          autoCorrect={false}
                          maxLength={80}
                          editable={!savingProfile}
                          placeholder="Your name"
                          placeholderTextColor={Palette.muted}
                          selectionColor={Palette.moss}
                          returnKeyType="done"
                          style={styles.input}
                        />
                      </View>
                      <FamilyAvatarChoice
                        value={profileAvatar}
                        onChange={setProfileAvatar}
                        label="Profile avatar"
                      />
                      {profileError ? (
                        <NoticeBanner tone="error">
                          <ThemedText type="small" style={styles.errorText}>
                            We couldn’t save your profile. Try again.
                          </ThemedText>
                        </NoticeBanner>
                      ) : null}
                      <View style={styles.profileActions}>
                        <PlayerButton
                          label="Cancel"
                          variant="tertiary"
                          disabled={savingProfile}
                          onPress={() => { setEditingProfile(false); setProfileError(false); }}
                        />
                        <PlayerButton
                          label={savingProfile ? 'Saving…' : 'Save profile'}
                          testID="settings-save-profile"
                          variant="onMediaPrimary"
                          disabled={savingProfile || !isValidFamilyName(cleanProfileName, 80)}
                          onPress={() => void saveProfile()}
                        />
                      </View>
                    </StoryReveal>
                  ) : null}
                  {signOutError ? (
                    <NoticeBanner tone="error">
                      <ThemedText accessibilityLiveRegion="polite" type="small" style={styles.errorText}>
                        We couldn’t sign you out. Try again.
                      </ThemedText>
                    </NoticeBanner>
                  ) : null}
                  <PlayerButton
                    label={signingOut ? 'Signing out…' : 'Sign out'}
                    testID="account-sign-out"
                    variant="onMediaSecondary"
                    fullWidth
                    disabled={signingOut || savingProfile}
                    onPress={() => void handleSignOut()}
                  />
                </BookplateCard>

                <View style={styles.childrenSection}>
                  <ThemedText type="subtitle" accessibilityRole="header">Your Children</ThemedText>
                  {!hydrated ? <ThemedText themeColor="textSecondary">Opening your children…</ThemedText> : null}
                  {hydrated && children.length === 0 ? (
                    <BookplateCard tone="vellum" style={styles.emptyCard}>
                      <ThemedText themeColor="textSecondary" style={styles.centered}>
                        Start a Bookshelf whenever you want to collect Stories for a child.
                      </ThemedText>
                    </BookplateCard>
                  ) : null}
                  {children.length > 0 ? (
                    <View style={styles.list}>
                      {children.map((child, index) => (
                        <StoryReveal key={child.id} delay={Math.min(index * 50, 200)} distance={8} duration={280}>
                          <ChildSettingsRow child={child} />
                        </StoryReveal>
                      ))}
                    </View>
                  ) : null}
                  {provider === 'supabase' ? (
                    <PlayerLinkButton
                      href="/child/new"
                      label="+ Add a Child"
                      testID="settings-add-child"
                      variant="onMediaPrimary"
                      fullWidth
                    />
                  ) : null}
                </View>
              </>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function ChildSettingsRow({ child }: { child: BookshelfSummary }) {
  const spring = usePressSpring({ scaleTo: 0.985, translateY: 1.5 });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={child.childName ? `Settings for ${child.childName}` : 'Child settings'}
      testID={`settings-child-${readerRowTestIdPart(child.id)}`}
      onPress={() => router.push({ pathname: '/settings/child/[id]', params: { id: child.id } })}
      onPressIn={spring.onPressIn}
      onPressOut={spring.onPressOut}
      style={({ pressed }) => [pressed && styles.rowPressed]}>
      <MotionView style={[styles.row, spring.animatedStyle]}>
        <ChildAvatar
          photoPath={child.childPhotoPath}
          avatarKey={child.childAvatarKey}
          fallbackLabel={child.childName ?? ''}
          size={48}
        />
        <View style={styles.rowCopy}>
          <ThemedText type="cardTitle">{child.childName ?? 'Your child'}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">Photo, name, and invite link</ThemedText>
        </View>
        <View style={styles.chevron}>
          <GardenArtwork variant="icon-chevron" color={Palette.chestnut} />
        </View>
      </MotionView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.parchment },
  safeArea: { flex: 1 },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: SpacingScale.gutter,
    paddingTop: SpacingScale.xl,
  },
  content: { width: '100%', maxWidth: BookshelfMaxWidth, gap: SpacingScale.xl },
  headerRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: SpacingScale.md },
  heading: { flex: 1, gap: 2 },
  sprig: { width: 82, height: 48 },
  emptyCard: { alignItems: 'center', padding: SpacingScale.xl, gap: SpacingScale.md },
  centered: { textAlign: 'center' },
  childrenSection: { gap: SpacingScale.md },
  list: { gap: SpacingScale.cardGap },
  row: {
    ...Tactile?.bookplateCard,
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.md,
    paddingVertical: SpacingScale.md,
    paddingHorizontal: SpacingScale.lg,
  },
  rowPressed: {
    opacity: 0.96,
  },
  rowCopy: { flex: 1, gap: 2 },
  chevron: { width: 18, height: 18 },
  profileCard: { gap: SpacingScale.md, padding: SpacingScale.lg },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: SpacingScale.md },
  profileForm: { gap: SpacingScale.md, paddingTop: SpacingScale.xs },
  fieldGroup: { gap: SpacingScale.xs },
  fieldLabel: { color: Palette.inkStrong },
  input: {
    ...Tactile?.insetField,
    color: Palette.inkStrong,
    fontFamily: FontFamily.body,
    fontSize: 16,
  },
  profileActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: SpacingScale.sm,
  },
  errorText: { color: Palette.errorInk },
});
