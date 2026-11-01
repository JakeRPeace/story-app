export function sanitizeRowId(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, '-');
}

export function readersRowAction(status: string, id: string): string {
  return `readers-row-${status}-action-${sanitizeRowId(id)}`;
}

export function readersRowPendingResend(id: string): string {
  return `readers-row-pending-resend-${sanitizeRowId(id)}`;
}

export function viewReaderStories(id: string): string {
  return `view-reader-stories-${sanitizeRowId(id)}`;
}

export const readersTestIds = {
  activeKeep: 'readers-row-active-keep',
  activeConfirmRemove: 'readers-row-active-confirm-remove',
  pendingKeep: 'readers-row-pending-keep',
  pendingConfirmCancel: 'readers-row-pending-confirm-cancel',
  invite: 'readers-invite',
  inviteBack: 'invite-back',
  readerEmail: 'reader-email',
  readerName: 'reader-name',
  sendReaderInvitation: 'send-reader-invitation',
} as const;
