export type InviteShareOutcome = 'shared' | 'copied' | 'dismissed';

type SharePayload = { title: string; text: string; url: string };

/** Share a minted invite link, copy it on the web when sharing is unavailable, or report a dismissal. */
export async function presentInviteLink(
  url: string,
  text: string,
  deps: {
    platform: string;
    webShare?: (payload: SharePayload) => Promise<void>;
    webCopy?: (url: string) => Promise<void>;
    nativeShare?: (message: string) => Promise<{ action?: string }>;
    sharedAction: string;
  },
): Promise<InviteShareOutcome> {
  if (deps.platform === 'web') {
    if (deps.webShare) {
      try {
        await deps.webShare({ title: 'Family Story', text, url });
        return 'shared';
      } catch (cause) {
        if (cause instanceof Error && cause.name === 'AbortError') return 'dismissed';
      }
    }
    if (deps.webCopy) {
      await deps.webCopy(url);
      return 'copied';
    }
    return 'dismissed';
  }
  const result = await deps.nativeShare?.(`${text}\n${url}`);
  return result?.action === deps.sharedAction ? 'shared' : 'dismissed';
}
