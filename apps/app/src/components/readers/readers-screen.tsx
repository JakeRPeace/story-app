import { useState } from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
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

type PreviewAction = 'cancel' | 'resend';
type PreviewReader = { id: string; action: PreviewAction };

const exampleReaders = {
  active: { id: 'active-reader', name: 'Quinn Sample', email: 'quinn@example.test' },
  pending: { id: 'pending-reader', name: 'Morgan Example', email: 'morgan@example.test' },
  expired: { id: 'expired-reader', name: 'Avery Sample', email: 'avery@example.test' },
} as const;

export function ReadersScreen({
  access,
  onBack,
  onInvite,
}: {
  access: ReadersAccess;
  onBack: () => void;
  onInvite: () => void;
}) {
  const [preview, setPreview] = useState<PreviewReader | null>(null);

  return (
    <ReadersPage>
      <ReaderPageHeading title="Readers" subtitle="Choose who can add Stories to this Bookshelf." />
      {access === 'parent' ? (
        <>
          <ReaderNotice>
            Preview only. These example Readers are not connected to a Bookshelf. This screen does not send email or change access.
          </ReaderNotice>
          <ReaderActionButton
            label="Invite a Reader"
            variant="primary"
            onPress={onInvite}
            accessibilityHint="Open a preview form for a Reader invitation"
            testID="readers-invite"
          />

          <View style={ui.section}>
            <ReaderSectionHeading>Active Readers</ReaderSectionHeading>
            <ReaderCard>
              <ReaderStatus name={exampleReaders.active.name} status="Active" />
              <ThemedText style={ui.readerEmail}>{exampleReaders.active.email}</ThemedText>
              <ThemedText themeColor="textSecondary">This Bookshelf</ThemedText>
            </ReaderCard>
          </View>

          <View style={ui.section}>
            <ReaderSectionHeading>Pending invitations</ReaderSectionHeading>
            <ReaderCard>
              <ReaderStatus name={exampleReaders.pending.name} status="Pending" />
              <ThemedText style={ui.readerEmail}>{exampleReaders.pending.email}</ThemedText>
              <ThemedText themeColor="textSecondary">Invitations expire after seven days.</ThemedText>
              <View style={ui.actionRow}>
                <ReaderActionButton
                  label="Preview cancellation"
                  variant="destructive"
                  onPress={() => setPreview({ id: exampleReaders.pending.id, action: 'cancel' })}
                  accessibilityLabel={`Preview cancelling ${exampleReaders.pending.name}'s pending invitation`}
                  testID="preview-cancel-invitation"
                />
                <ReaderActionButton
                  label="Preview resend"
                  variant="outline"
                  onPress={() => setPreview({ id: exampleReaders.pending.id, action: 'resend' })}
                  accessibilityLabel={`Preview resending an invitation to ${exampleReaders.pending.name}`}
                  testID="preview-resend-pending-invitation"
                />
              </View>
              {preview?.id === exampleReaders.pending.id && (
                <InvitationActionPreview action={preview.action} name={exampleReaders.pending.name} email={exampleReaders.pending.email} onClose={() => setPreview(null)} />
              )}
            </ReaderCard>
          </View>

          <View style={ui.section}>
            <ReaderSectionHeading>Expired invitations</ReaderSectionHeading>
            <ReaderCard>
              <ReaderStatus name={exampleReaders.expired.name} status="Expired" />
              <ThemedText style={ui.readerEmail}>{exampleReaders.expired.email}</ThemedText>
              <ThemedText>This invitation is no longer active.</ThemedText>
              <ReaderActionButton
                label="Preview resend"
                variant="outline"
                onPress={() => setPreview({ id: exampleReaders.expired.id, action: 'resend' })}
                accessibilityLabel={`Preview preparing a new invitation for ${exampleReaders.expired.name}`}
                testID="preview-resend-expired-invitation"
              />
              {preview?.id === exampleReaders.expired.id && (
                <InvitationActionPreview action={preview.action} name={exampleReaders.expired.name} email={exampleReaders.expired.email} onClose={() => setPreview(null)} />
              )}
            </ReaderCard>
          </View>
        </>
      ) : <ReaderAccessMessage access={access} onBack={onBack} />}
    </ReadersPage>
  );
}

function ReaderStatus({ name, status }: { name: string; status: 'Active' | 'Pending' | 'Expired' }) {
  const pillStyle = status === 'Expired' ? ui.expiredPill : status === 'Pending' ? ui.pendingPill : ui.statusPill;
  const pillTextStyle = status === 'Expired' ? ui.expiredPillText : status === 'Pending' ? ui.pendingPillText : ui.statusPillText;

  return (
    <View style={ui.statusRow}>
      <ThemedText type="default" style={[ui.readerName, { flexShrink: 1 }]}>{name}</ThemedText>
      <View style={pillStyle}>
        <ThemedText style={pillTextStyle}>{status}</ThemedText>
      </View>
    </View>
  );
}

function InvitationActionPreview({ action, name, email, onClose }: {
  action: PreviewAction;
  name: string;
  email: string;
  onClose: () => void;
}) {
  const cancel = action === 'cancel';

  return (
    <ReaderCard style={ui.previewCard}>
      <ThemedText type="smallBold" accessibilityRole="header" style={{ color: Palette.greenText }}>
        {cancel ? 'Cancellation preview' : 'Resend preview'}
      </ThemedText>
      <ThemedText accessibilityLiveRegion="polite">
        {cancel
          ? `Preview only: ${name}'s pending invitation would be cancelled. Nothing is cancelled here, and access has not changed.`
          : `Preview only: a new invitation would be prepared for ${name} at ${email}. No email was sent, and access has not changed.`}
      </ThemedText>
      <ReaderActionButton label="Close preview" variant="tertiary" onPress={onClose} />
    </ReaderCard>
  );
}
