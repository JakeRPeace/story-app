import { reportClientFailure } from '@/data/client-failure-reporting';
import { Platform } from 'react-native';
import { router } from 'expo-router';

import {
  cleanCallbackUrl,
  clearPendingInvitation,
  shouldClearPendingInvitation,
} from '@/auth/pending-invitation';
import { getPendingInvitationStorage } from '@/auth/pending-invitation-storage';

export type AuthCallbackStatus =
  | 'loading'
  | 'complete'
  | 'invitation-ready'
  | 'error'
  | 'accept-error'
  | 'expired-invitation'
  | 'declined-invitation'
  | 'invitation-confirm'
  | 'invite-signin'
  | 'signin-sent'
  | 'readers-unavailable';

export type NonInvitationCallbackStatus = 'complete' | 'error';

/**
 * Module state that must survive AuthCallbackScreen remounts when clearing
 * callback params (invitation / OTP flows). Keep mutations on this object —
 * do not move these fields into React state.
 */
export const authCallbackRemountState: {
  bookshelfRedirectTimer: ReturnType<typeof setTimeout> | undefined;
  nonInvitationStatusAfterCodeClear: NonInvitationCallbackStatus | undefined;
} = {
  bookshelfRedirectTimer: undefined,
  nonInvitationStatusAfterCodeClear: undefined,
};

export async function clearStoredPendingInvitation() {
  try {
    await clearPendingInvitation(getPendingInvitationStorage());
  } catch (error) {
    reportClientFailure({ source: 'invite', phase: 'clearPendingInvitation', error });
    // Keep a completed sign-out or invitation action successful if local cleanup is unavailable.
  }
}

export async function clearPendingInvitationForResult(result: unknown) {
  if (shouldClearPendingInvitation(result)) await clearStoredPendingInvitation();
}

export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function fragmentFromUrl(url: string | null): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).hash;
  } catch {
    return undefined;
  }
}

export function clearBrowserCodeParam() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  window.history.replaceState(window.history.state, '', cleanCallbackUrl(window.location.href));
}

export function scheduleBrowserCallbackUrlCleanup() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  window.requestAnimationFrame(() => {
    window.setTimeout(clearBrowserCodeParam, 0);
  });
}

export function clearCallbackRouteParams() {
  router.setParams({ code: undefined, token_hash: undefined, type: undefined, invitation: undefined, ...(Platform.OS !== 'web' ? { '#': undefined } : {}) });
  scheduleBrowserCallbackUrlCleanup();
}

export function clearCodeFromUrl() {
  clearCallbackRouteParams();
}

export function clearInvitationFragment(hasAuthParam: boolean) {
  router.setParams({ invitation: undefined, ...(Platform.OS !== 'web' ? { '#': undefined } : {}) });
  if (!hasAuthParam) scheduleBrowserCallbackUrlCleanup();
}

export async function readInvitationErrorDetails(error: unknown): Promise<{ code?: unknown; message?: unknown }> {
  const candidate = typeof error === 'object' && error !== null
    ? error as { context?: unknown; message?: unknown }
    : undefined;
  const message = typeof candidate?.message === 'string' ? candidate.message : undefined;
  if (candidate?.context instanceof Response) {
    try {
      const payload = await candidate.context.clone().json() as { code?: unknown; error?: unknown; message?: unknown };
      return {
        code: payload.code,
        message: typeof payload.error === 'string' ? payload.error
          : typeof payload.message === 'string' ? payload.message : message,
      };
    } catch {
      return { message };
    }
  }
  return { message };
}

export function clearBookshelfRedirectTimer() {
  if (authCallbackRemountState.bookshelfRedirectTimer) {
    clearTimeout(authCallbackRemountState.bookshelfRedirectTimer);
  }
  authCallbackRemountState.bookshelfRedirectTimer = undefined;
}

export function scheduleBookshelfRedirect() {
  clearBookshelfRedirectTimer();
  authCallbackRemountState.bookshelfRedirectTimer = setTimeout(() => {
    authCallbackRemountState.bookshelfRedirectTimer = undefined;
    authCallbackRemountState.nonInvitationStatusAfterCodeClear = undefined;
    clearBrowserCodeParam();
    router.replace('/');
  }, 300);
}
