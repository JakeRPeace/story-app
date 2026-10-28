export type WebInvitationCaptureSnapshot = {
  token?: string;
  sequence: number;
};

const emptySnapshot: WebInvitationCaptureSnapshot = Object.freeze({ sequence: 0 });

export function getWebInvitationCaptureSnapshot(): WebInvitationCaptureSnapshot {
  return emptySnapshot;
}

export function subscribeToWebInvitationCapture(_subscriber: () => void): () => void {
  return () => {};
}

export function clearCapturedWebInvitationToken(_sequence: number) {}
