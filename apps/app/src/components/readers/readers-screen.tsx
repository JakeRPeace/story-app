import { useState } from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import type { ReaderInvitation } from '@/data/reader-invitation-repository';
import { Palette } from '@/constants/theme';

import { isReaderActionErrorForCard, shouldShowReaderEmptyState } from './readers-helpers';
import {
  ReaderAccessMessage,
  ReaderActionButton,
  ReaderCard,
  ReaderNotice,
  ReaderPageHeading,
  ReaderSectionHeading,
  ReadersPage,
  readersUiStyles as ui,
  type ReadersAccess,
} from './readers-ui';

export function readerRowTestIdPart(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, '-');
}

export function ReadersScreen({
  access,
  childName,
  available,
  readers,
  ownerReader,
  loading,
  error,
  canRetryListLoad,
  successMessage,
  onBack,
  onInvite,
  onShareLink,
  sharingLink = false,
  onRetry,
  onCancel,
  onResend,
  onInviteAgain,
  onRemove,
  onViewStories,
  onViewOwnerStories,
}: {
  access: ReadersAccess;
  childName?: string;
  available: boolean;
  readers: ReaderInvitation[];
  ownerReader?: { id: string; displayName: string; storyCount: number };
  loading: boolean;
  error?: string;
  canRetryListLoad: boolean;
  successMessage?: string;
  onBack: () => void;
  onInvite: () => void;
  onShareLink?: () => void;
  sharingLink?: boolean;
  onRetry: () => void;
  onCancel: (invitation: ReaderInvitation) => void;
  onResend: (invitation: ReaderInvitation) => void;
  onInviteAgain: (invitation: ReaderInvitation) => void;
  onRemove: (invitation: ReaderInvitation) => void;
  onViewStories: (invitation: ReaderInvitation) => void;
  onViewOwnerStories?: () => void;
}) {
  const [removalTarget, setRemovalTarget] = useState<ReaderInvitation | null>(null);
  const [cancelTarget, setCancelTarget] = useState<ReaderInvitation | null>(null);
  const [actionErrorCardId, setActionErrorCardId] = useState<string>();
  const subtitle = childName ? `The people who can add Stories to ${childName}’s Bookshelf.` : 'The people who can add Stories to this Bookshelf.';
  if (access !== 'parent') {
    return (
      <ReadersPage>
        <ReaderPageHeading title="Readers" subtitle={subtitle} />
        <ReaderAccessMessage access={access} onBack={onBack} />
      </ReadersPage>
    );
  }

  const active = readers.filter((reader) => reader.status === 'active');
  const invitations = readers.filter((reader) => reader.status !== 'active');
  const rowTestId = (reader: ReaderInvitation) => {
    const part = readerRowTestIdPart(reader.id);
    if (!readers.some((other) => other.id !== reader.id && readerRowTestIdPart(other.id) === part)) return part;
    // A stable hash keeps the suffix independent of list order.
    let hash = 2166136261;
    for (const character of reader.id) hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619);
    return `${part}-${(hash >>> 0).toString(36)}`;
  };

  function runReaderAction(reader: ReaderInvitation, action: (reader: ReaderInvitation) => void) {
    setActionErrorCardId(reader.id);
    action(reader);
  }

  if (!available) {
    return (
      <ReadersPage>
        <ReaderPageHeading title="Readers" subtitle={subtitle} />
        <ReaderNotice tone="error">
          Readers need the hosted preview. In local mode, invitations are not available.
        </ReaderNotice>
        <ReaderActionButton label="Back to Bookshelf" variant="outline" onPress={onBack} />
      </ReadersPage>
    );
  }

  return (
    <ReadersPage>
      <ReaderPageHeading title="Readers" subtitle={subtitle} />

      {error && canRetryListLoad && (
        <View style={ui.section}>
          <ReaderNotice tone="error">{error}</ReaderNotice>
          <ReaderActionButton label="Try Again" variant="outline" onPress={onRetry} disabled={loading} />
        </View>
      )}
      {error && !canRetryListLoad && !actionErrorCardId && (
        <ReaderNotice tone="error">{error}</ReaderNotice>
      )}
      {successMessage && <ReaderNotice>{successMessage}</ReaderNotice>}

      {loading && readers.length === 0 ? (
        <ReaderCard>
          <ThemedText accessibilityLiveRegion="polite">Loading Readers…</ThemedText>
        </ReaderCard>
      ) : (
        <>
          <View style={ui.actionRow}>
            <ReaderActionButton
              label="Invite a Reader"
              variant="primary"
              onPress={onInvite}
              disabled={!available}
              accessibilityHint="Invite someone by email to add Stories to this Bookshelf"
              testID="readers-invite"
            />
            {onShareLink && (
              <ReaderActionButton
                label={sharingLink ? 'Creating link…' : 'Share invite link'}
                variant="outline"
                onPress={() => {
                  setActionErrorCardId(undefined);
                  onShareLink();
                }}
                disabled={!available || sharingLink}
                busy={sharingLink}
                accessibilityHint="Create a one-time invite link for this Bookshelf"
                testID="readers-share-link"
              />
            )}
          </View>

          <View style={ui.section}>
            <ReaderSectionHeading>Active Readers</ReaderSectionHeading>
            {ownerReader && !canRetryListLoad && (
              <ReaderCard>
                <View style={ui.section}>
                  <View style={ui.statusRow}>
                    <View style={ui.readerIdentityRow}>
                      <View style={ui.readerTile} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                        <ThemedText style={ui.readerTileLetter}>
                          {(ownerReader.displayName.trim()[0] || 'Y').toUpperCase()}
                        </ThemedText>
                      </View>
                      <ThemedText type="default" style={[ui.readerName, { flexShrink: 1 }]}>
                        {ownerReader.displayName === 'You' ? 'You' : `${ownerReader.displayName} (You)`}
                      </ThemedText>
                    </View>
                    <View style={ui.statusPill}>
                      <ThemedText style={ui.statusPillText}>Parent</ThemedText>
                    </View>
                  </View>
                </View>
                <ThemedText themeColor="textSecondary">
                  {ownerReader.storyCount} {ownerReader.storyCount === 1 ? 'Story' : 'Stories'}
                </ThemedText>
                {onViewOwnerStories && (
                  <ReaderActionButton
                    label="View Stories"
                    variant="outline"
                    onPress={onViewOwnerStories}
                    accessibilityHint="View Stories you added to this Bookshelf"
                    testID="view-owner-stories"
                  />
                )}
              </ReaderCard>
            )}
            {active.length ? active.map((reader) => (
              <ReaderCard key={reader.id}>
                {error && isReaderActionErrorForCard(reader.id, actionErrorCardId, canRetryListLoad) && (
                  <ReaderNotice tone="error">{error}</ReaderNotice>
                )}
                <ReaderStatus reader={reader} />
                <ThemedText themeColor="textSecondary">{reader.storyCount ?? 0} {reader.storyCount === 1 ? 'Story' : 'Stories'}</ThemedText>
                <ReaderActionButton label="View Stories" variant="outline" onPress={() => onViewStories(reader)} accessibilityHint={`View Stories added by ${reader.displayName || reader.email} to this Bookshelf`} testID={`view-reader-stories-${rowTestId(reader)}`} />
                <ReaderActionButton
                  label="Remove Reader"
                  variant="destructive"
                  onPress={() => setRemovalTarget(reader)}
                  accessibilityHint="Remove this Reader from this Bookshelf"
                  testID={`readers-row-active-action-${rowTestId(reader)}`}
                />
                {removalTarget?.id === reader.id && (
                  <View style={ui.section}>
                    <ReaderNotice tone="error">
                      Remove {reader.displayName || reader.email}? They will immediately lose access to this Bookshelf and their past Stories here.
                    </ReaderNotice>
                    <View style={ui.actionRow}>
                      <ReaderActionButton testID="readers-row-active-keep" label="Keep Reader" variant="outline" onPress={() => setRemovalTarget(null)} />
                      <ReaderActionButton testID="readers-row-active-confirm-remove" label="Remove Reader" variant="destructive" onPress={() => {
                        setRemovalTarget(null);
                        runReaderAction(reader, onRemove);
                      }} />
                    </View>
                  </View>
                )}
              </ReaderCard>
            )) : shouldShowReaderEmptyState(active.length > 0, canRetryListLoad) ? (
              <ReaderCard>
                <ThemedText type="smallBold" style={{ color: Palette.leaf }}>{childName ? `Who’s reading to ${childName}?` : 'No Readers yet'}</ThemedText>
                <ThemedText>{childName ? 'Invite family and friends to add their own Stories.' : 'Invite someone special to add their own Stories.'}</ThemedText>
              </ReaderCard>
            ) : null}
          </View>

          <View style={ui.section}>
            <ReaderSectionHeading>Invitations</ReaderSectionHeading>
            {invitations.length ? invitations.map((invitation) => (
              <ReaderCard key={invitation.id}>
                {error && isReaderActionErrorForCard(invitation.id, actionErrorCardId, canRetryListLoad) && (
                  <ReaderNotice tone="error">{error}</ReaderNotice>
                )}
                <ReaderStatus reader={invitation} />
                {invitation.expiresAt && invitation.status === 'pending' && (
                  <ThemedText themeColor="textSecondary">
                    Expires {formatDate(invitation.expiresAt)}
                  </ThemedText>
                )}
                <View style={ui.actionRow}>
                  {invitation.status === 'pending' && (
                    <>
                      <ReaderActionButton
                        label="Cancel invitation"
                        variant="destructive"
                        onPress={() => setCancelTarget(invitation)}
                        testID={`readers-row-pending-action-${rowTestId(invitation)}`}
                      />
                      {Boolean(invitation.email) && (
                        <ReaderActionButton
                          label="Resend invitation"
                          variant="outline"
                          onPress={() => runReaderAction(invitation, onResend)}
                          testID={`readers-row-pending-resend-${rowTestId(invitation)}`}
                        />
                      )}
                    </>
                  )}
                  {(invitation.status === 'expired' || invitation.status === 'declined' || invitation.status === 'removed') && (
                    <ReaderActionButton
                      label={invitation.status === 'removed' ? 'Invite again' : 'Send a new invitation'}
                      variant="outline"
                      accessibilityHint="Opens Invite a Reader for this Bookshelf."
                      onPress={() => onInviteAgain(invitation)}
                      testID={`readers-row-${invitation.status}-action-${rowTestId(invitation)}`}
                    />
                  )}
                </View>
                {cancelTarget?.id === invitation.id && (
                  <View style={ui.section}>
                    <ReaderNotice tone="error">
                      {invitation.displayName || invitation.email
                        ? `Cancel the invitation for ${invitation.displayName || invitation.email}? They won’t be able to use this link.`
                        : 'Cancel this invite link? No one will be able to use it.'}
                    </ReaderNotice>
                    <View style={ui.actionRow}>
                      <ReaderActionButton testID="readers-row-pending-keep" label="Back" variant="outline" onPress={() => setCancelTarget(null)} />
                      <ReaderActionButton testID="readers-row-pending-confirm-cancel" label="Confirm cancel" variant="destructive" onPress={() => {
                        setCancelTarget(null);
                        runReaderAction(invitation, onCancel);
                      }} />
                    </View>
                  </View>
                )}
              </ReaderCard>
            )) : shouldShowReaderEmptyState(invitations.length > 0, canRetryListLoad) ? (
              <ReaderCard>
                <ThemedText>No pending invitations.</ThemedText>
              </ReaderCard>
            ) : null}
          </View>
        </>
      )}
    </ReadersPage>
  );
}

function ReaderStatus({ reader }: { reader: ReaderInvitation }) {
  const statusLabel = reader.status === 'active' ? 'Active'
    : reader.status === 'pending' ? 'Pending'
      : reader.status === 'expired' ? 'Expired'
        : reader.status === 'declined' ? 'Declined' : 'Removed';
  const pillStyle = reader.status === 'expired' || reader.status === 'declined'
    ? ui.expiredPill
    : reader.status === 'pending' ? ui.pendingPill
      : reader.status === 'removed' ? ui.removedPill : ui.statusPill;
  const pillTextStyle = reader.status === 'expired' || reader.status === 'declined'
    ? ui.expiredPillText
    : reader.status === 'pending' ? ui.pendingPillText
      : reader.status === 'removed' ? ui.removedPillText : ui.statusPillText;

  return (
    <View style={ui.section}>
      <View style={ui.statusRow}>
        <View style={ui.readerIdentityRow}>
          <View style={ui.readerTile} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <ThemedText style={ui.readerTileLetter}>
              {((reader.displayName || reader.email).trim()[0] || (reader.email ? 'R' : 'L')).toUpperCase()}
            </ThemedText>
          </View>
          <ThemedText type="default" style={[ui.readerName, reader.status === 'removed' && ui.removedReaderName, { flexShrink: 1 }]}>
            {reader.displayName || reader.email || 'Invite link'}
          </ThemedText>
        </View>
        <View style={pillStyle}>
          <ThemedText style={pillTextStyle}>{statusLabel}</ThemedText>
        </View>
      </View>
      <ThemedText style={ui.readerEmail}>{reader.email || 'One-time share link'}</ThemedText>
    </View>
  );
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Invitation expiry unavailable';
  return date.toLocaleDateString();
}
