import { requireOptionalNativeModule } from 'expo';
import { Platform, Share } from 'react-native';

import { APP_NAME } from '@/constants/brand';
import { reportClientFailure } from '@/data/client-failure-reporting';
import { withNativeDialog } from '@/data/native-dialog-state';
import { readerInvitationRepository } from '@/data/reader-invitation-repository';
import { presentInviteLink, type InviteShareOutcome } from '@/lib/present-invite-link';

type InviteShareModule = { share(message: string): Promise<'shared' | 'dismissed'> };
const inviteShare = requireOptionalNativeModule<InviteShareModule>('InviteShare');

export type ShareBookshelfInviteLinkResult = {
  outcome: InviteShareOutcome;
  message?: string;
  error?: string;
};

/** Create a one-time invite link, open the platform share sheet, and cancel if dismissed. */
export async function shareBookshelfInviteLink(bookshelfId: string): Promise<ShareBookshelfInviteLinkResult> {
  const created = await readerInvitationRepository.createLink(bookshelfId);
  const text = `You’re invited to add Stories in ${APP_NAME}.`;
  const webShare = Platform.OS === 'web' && typeof navigator !== 'undefined' && typeof navigator.share === 'function'
    ? (payload: { title: string; text: string; url: string }) => navigator.share(payload).then(() => undefined)
    : undefined;
  const webCopy = Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText
    ? (value: string) => navigator.clipboard.writeText(value)
    : undefined;
  let outcome: InviteShareOutcome = 'dismissed';
  try {
    outcome = await withNativeDialog(() => presentInviteLink(created.inviteUrl, text, {
      platform: Platform.OS,
      ...(webShare ? { webShare } : {}),
      ...(webCopy ? { webCopy } : {}),
      nativeShare: async (message) => {
        if (Platform.OS === 'android' && inviteShare) {
          const shared = await inviteShare.share(message);
          return shared === 'shared'
            ? { action: Share.sharedAction, activityType: 'chosen' }
            : { action: Share.dismissedAction };
        }
        return Share.share({ message });
      },
      sharedAction: Share.sharedAction,
    }));
  } catch (error) {
    if (!(error instanceof Error && error.name === 'AbortError')) {
      reportClientFailure({ source: 'invite', phase: 'shareLink', error });
    }
    outcome = 'dismissed';
  }
  if (outcome === 'dismissed') {
    try {
      await readerInvitationRepository.cancel(created.invitationId);
      return { outcome, message: 'Invite link was not shared.' };
    } catch {
      return { outcome, error: 'The share was dismissed. Revoke the invite link if it is still listed.' };
    }
  }
  if (outcome === 'copied') return { outcome, message: 'Invite link copied.' };
  return { outcome, message: 'Invite link ready.' };
}
