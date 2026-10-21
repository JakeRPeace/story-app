import { useState } from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import type { ReaderInvitation } from '@/data/reader-invitation-repository';
import { Palette } from '@/constants/theme';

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

export function ReadersScreen({
  access,
  available,
  readers,
  loading,
  error,
  onBack,
  onInvite,
  onRetry,
  onCancel,
  onResend,
  onRemove,
  onViewStories,
}: {
  access: ReadersAccess;
  available: boolean;
  readers: ReaderInvitation[];
  loading: boolean;
  error?: string;
  onBack: () => void;
  onInvite: () => void;
  onRetry: () => void;
  onCancel: (invitation: ReaderInvitation) => void;
  onResend: (invitation: ReaderInvitation) => void;
  onRemove: (invitation: ReaderInvitation) => void;
  onViewStories: (invitation: ReaderInvitation) => void;
}) {
  const [removalTarget, setRemovalTarget] = useState<ReaderInvitation | null>(null);
  if (access !== 'parent') {
    return (
      <ReadersPage>
        <ReaderPageHeading title="Readers" subtitle="The people who can add Stories to this Bookshelf." />
        <ReaderAccessMessage access={access} onBack={onBack} />
      </ReadersPage>
    );
  }

  const active = readers.filter((reader) => reader.status === 'active');
  const invitations = readers.filter((reader) => reader.status !== 'active');

  return (
    <ReadersPage>
      <ReaderPageHeading title="Readers" subtitle="The people who can add Stories to this Bookshelf." />

      {!available && (
        <ReaderNotice tone="error">
          Reader invitations are not connected yet. No invitation was sent and no Bookshelf access changed.
        </ReaderNotice>
      )}

      {error ? (
        <ReaderCard>
          <ThemedText type="subtitle" accessibilityRole="header" style={ui.cardTitle}>
            We couldn&apos;t load Readers
          </ThemedText>
          <ThemedText>{error}</ThemedText>
          <ReaderActionButton label="Try Again" variant="outline" onPress={onRetry} disabled={loading} />
        </ReaderCard>
      ) : loading ? (
        <ReaderCard>
          <ThemedText accessibilityLiveRegion="polite">Loading Readers…</ThemedText>
        </ReaderCard>
      ) : available ? (
        <>
          <ReaderActionButton
            label="Invite a Reader"
            variant="primary"
            onPress={onInvite}
            disabled={!available}
            accessibilityHint="Invite someone by email to add Stories to this Bookshelf"
            testID="readers-invite"
          />

          <View style={ui.section}>
            <ReaderSectionHeading>Active Readers</ReaderSectionHeading>
            {active.length ? active.map((reader) => (
              <ReaderCard key={reader.id}>
                <ReaderStatus reader={reader} />
                <ThemedText themeColor="textSecondary">{reader.storyCount ?? 0} {reader.storyCount === 1 ? 'Story' : 'Stories'}</ThemedText>
                <ReaderActionButton label="View Stories" variant="outline" onPress={() => onViewStories(reader)} accessibilityHint={`View Stories added by ${reader.displayName || reader.email} to this Bookshelf`} testID={`view-reader-stories-${reader.id}`} />
                <ReaderActionButton
                  label="Remove Reader"
                  variant="destructive"
                  onPress={() => setRemovalTarget(reader)}
                  accessibilityHint="Remove this Reader from this Bookshelf"
                  testID={`remove-reader-${reader.id}`}
                />
                {removalTarget?.id === reader.id && (
                  <View style={ui.section}>
                    <ReaderNotice tone="error">
                      Remove {reader.displayName || reader.email}? They will immediately lose access to this Bookshelf and their past Stories here.
                    </ReaderNotice>
                    <View style={ui.actionRow}>
                      <ReaderActionButton label="Keep Reader" variant="outline" onPress={() => setRemovalTarget(null)} />
                      <ReaderActionButton label="Remove Reader" variant="destructive" onPress={() => {
                        setRemovalTarget(null);
                        onRemove(reader);
                      }} />
                    </View>
                  </View>
                )}
              </ReaderCard>
            )) : (
              <ReaderCard>
                <ThemedText type="smallBold" style={{ color: Palette.leaf }}>No Readers yet</ThemedText>
                <ThemedText>Invite someone special to add their own Stories.</ThemedText>
              </ReaderCard>
            )}
          </View>

          <View style={ui.section}>
            <ReaderSectionHeading>Invitations</ReaderSectionHeading>
            {invitations.length ? invitations.map((invitation) => (
              <ReaderCard key={invitation.id}>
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
                        onPress={() => onCancel(invitation)}
                        testID={`cancel-invitation-${invitation.id}`}
                      />
                      <ReaderActionButton
                        label="Resend invitation"
                        variant="outline"
                        onPress={() => onResend(invitation)}
                        testID={`resend-invitation-${invitation.id}`}
                      />
                    </>
                  )}
                  {(invitation.status === 'expired' || invitation.status === 'declined' || invitation.status === 'removed') && (
                    <ReaderActionButton
                      label={invitation.status === 'removed' ? 'Invite again' : 'Send a new invitation'}
                      variant="outline"
                      onPress={() => onResend(invitation)}
                      testID={`resend-invitation-${invitation.id}`}
                    />
                  )}
                </View>
              </ReaderCard>
            )) : (
              <ReaderCard>
                <ThemedText>No pending invitations.</ThemedText>
              </ReaderCard>
            )}
          </View>
        </>
      ) : (
        <ReaderCard>
          <ThemedText type="subtitle" accessibilityRole="header" style={ui.cardTitle}>
            Reader access isn&apos;t available yet
          </ThemedText>
          <ThemedText>
            Once invitation service is set up, you can invite Readers, manage access, and see invitation status here.
          </ThemedText>
          <ReaderActionButton label="Back to Bookshelf" variant="outline" onPress={onBack} />
        </ReaderCard>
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
    : reader.status === 'pending' ? ui.pendingPill : ui.statusPill;
  const pillTextStyle = reader.status === 'expired' || reader.status === 'declined'
    ? ui.expiredPillText
    : reader.status === 'pending' ? ui.pendingPillText : ui.statusPillText;

  return (
    <View style={ui.section}>
      <View style={ui.statusRow}>
        <ThemedText type="default" style={[ui.readerName, { flexShrink: 1 }]}>
          {reader.displayName || reader.email}
        </ThemedText>
        <View style={pillStyle}>
          <ThemedText style={pillTextStyle}>{statusLabel}</ThemedText>
        </View>
      </View>
      <ThemedText style={ui.readerEmail}>{reader.email}</ThemedText>
    </View>
  );
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Invitation expiry unavailable';
  return date.toLocaleDateString();
}
