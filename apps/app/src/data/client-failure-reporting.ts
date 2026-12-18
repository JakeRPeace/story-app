import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { addVisibleFailure, safeMessage } from './visible-failures';
import { isHostedPreviewEnabled } from './hosted-preview';
import { getSupabaseClient } from './supabase-client';

/** Allowlisted sources must match migration 0026 `report_client_failure`. */
export type ClientFailureSource =
  | 'library.remote'
  | 'library.local'
  | 'auth.load'
  | 'auth.refresh'
  | 'error_boundary'
  | 'unhandled.js'
  | 'unhandled.promise'
  | 'story.load'
  | 'story.media'
  | 'recording'
  | 'invite'
  | 'family'
  | 'mux'
  | 'other';

export type ClientFailureReport = {
  source: ClientFailureSource;
  phase?: string;
  code?: string;
  httpStatus?: number;
  message?: string;
  error?: unknown;
};

const INSTALL_ID_KEY = 'family-story.client-failure.install-id';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const uriPattern = /\b[a-z][a-z\d+.-]*:\/\/[^\s"'<>]*/gi;
const emailPattern = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const absolutePathPattern = /(^|\s)\/[^\s"'<>]+/g;

let installIdPromise: Promise<string | undefined> | undefined;
let installIdOverride: string | undefined | null = null;
let globalHandlersInstalled = false;
let reportingEnabled = true;

/** Test seam: disable remote posts without changing hosted preview gates. */
export function setClientFailureReportingEnabled(enabled: boolean): void {
  reportingEnabled = enabled;
}

/** Test seam: pin the install id (or `undefined` to omit) without AsyncStorage. */
export function setClientFailureInstallIdForTests(installId: string | undefined): void {
  installIdOverride = installId;
  installIdPromise = undefined;
}

/** Retain useful failure detail while keeping URIs, paths, and emails out of remote logs. */
export function sanitizeClientFailureMessage(message: string | null | undefined, maxLen = 200): string {
  if (!message) return '';
  const cleaned = message
    .replace(uriPattern, '[redacted]')
    .replace(emailPattern, '[redacted]')
    .replace(absolutePathPattern, (_match, prefix: string) => `${prefix}[redacted]`)
    .replace(/[^\x20-\x7E]/g, ' ')
    .trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

function readErrorFields(error: unknown): { code?: string; httpStatus?: number; message?: string; phase?: string } {
  if (!error || typeof error !== 'object') {
    return { message: typeof error === 'string' ? error : undefined };
  }
  const record = error as {
    code?: unknown;
    status?: unknown;
    message?: unknown;
    phase?: unknown;
    name?: unknown;
    context?: { status?: unknown };
  };
  const code = typeof record.code === 'string' ? record.code
    : typeof record.name === 'string' && record.name !== 'Error' ? record.name
      : undefined;
  const statusValue = typeof record.status === 'number' ? record.status : typeof record.context?.status === 'number' ? record.context.status : undefined;
  const httpStatus = statusValue !== undefined && statusValue >= 100 && statusValue <= 599 ? statusValue : undefined;
  const message = typeof record.message === 'string' ? record.message : undefined;
  const phase = typeof record.phase === 'string' ? record.phase : undefined;
  return { code, httpStatus, message, phase };
}

function appVersion(): string | undefined {
  const version = Constants.nativeApplicationVersion ?? Constants.expoConfig?.version;
  return typeof version === 'string' && version.trim() ? version.trim().slice(0, 32) : undefined;
}

async function resolveInstallId(): Promise<string | undefined> {
  if (installIdOverride !== null) return installIdOverride;
  installIdPromise ??= (async () => {
    try {
      const storage = (await import('@react-native-async-storage/async-storage')).default;
      const existing = await storage.getItem(INSTALL_ID_KEY);
      if (existing && UUID_RE.test(existing)) return existing;
      const created = globalThis.crypto?.randomUUID?.();
      if (!created || !UUID_RE.test(created)) return undefined;
      await storage.setItem(INSTALL_ID_KEY, created);
      return created;
    } catch {
      return undefined;
    }
  })();
  return installIdPromise;
}

/**
 * Fire-and-forget ids-only failure breadcrumb to hosted Supabase.
 * Never throws to callers. No-ops when hosted access is off or reporting is disabled.
 */
export function reportClientFailure(input: ClientFailureReport): void {
  let fromError: ReturnType<typeof readErrorFields> = {};
  try { fromError = readErrorFields(input.error); } catch { /* Host objects may throw during inspection. */ }
  try {
    addVisibleFailure({ source: input.source, phase: input.phase ?? fromError.phase, code: input.code ?? fromError.code, status: input.httpStatus ?? fromError.httpStatus, message: input.message ?? fromError.message });
  } catch { /* Diagnostics must never interrupt the failing operation. */ }
  if (!reportingEnabled || !isHostedPreviewEnabled()) return;
  const source = input.source;
  const phase = sanitizeClientFailureMessage(input.phase ?? fromError.phase, 64) || undefined;
  const code = sanitizeClientFailureMessage(input.code ?? fromError.code, 64) || undefined;
  const httpStatus = input.httpStatus ?? fromError.httpStatus;
  const safeReason = safeMessage(input.message ?? fromError.message);
  const message = safeReason === 'The operation could not be completed. Please try again.' ? '' : safeReason;

  if (__DEV__) {
    console.warn(
      `[client-failure] source=${source}`
      + (phase ? ` phase=${phase}` : '')
      + (code ? ` code=${code}` : '')
      + (httpStatus !== undefined ? ` status=${httpStatus}` : '')
      + (message ? ` message=${message}` : ''),
    );
  }

  void (async () => {
    try {
      const client = await getSupabaseClient();
      const installId = await resolveInstallId();
      const { error } = await client.rpc('report_client_failure', {
        p_source: source,
        p_phase: phase ?? null,
        p_code: code ?? null,
        p_http_status: httpStatus ?? null,
        p_message: message || null,
        p_platform: Platform.OS,
        p_app_version: appVersion() ?? null,
        p_install_id: installId ?? null,
      });
      if (error && __DEV__) {
        console.warn(`[client-failure] report rpc failed code=${sanitizeClientFailureMessage(error.code, 64)}`);
      }
    } catch {
      // Reporting must never break the app path that failed.
    }
  })();
}

/** Attach once: JS exceptions and unhandled promise rejections become remote breadcrumbs. */
export function installGlobalClientFailureReporting(): void {
  if (globalHandlersInstalled) return;
  globalHandlersInstalled = true;

  const errorUtils = (globalThis as {
    ErrorUtils?: {
      getGlobalHandler?: () => ((error: unknown, isFatal?: boolean) => void) | undefined;
      setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
    };
  }).ErrorUtils;
  if (errorUtils?.setGlobalHandler) {
    const previous = errorUtils.getGlobalHandler?.();
    errorUtils.setGlobalHandler((error, isFatal) => {
      try {
        reportClientFailure({ source: 'unhandled.js', phase: isFatal ? 'fatal' : 'nonfatal', error });
      } finally {
        previous?.(error, isFatal);
      }
    });
  }

  if (typeof globalThis.addEventListener === 'function') {
    globalThis.addEventListener('unhandledrejection', (event) => {
      const reason = 'reason' in event ? (event as PromiseRejectionEvent).reason : undefined;
      reportClientFailure({
        source: 'unhandled.promise',
        error: reason,
      });
    });
  }
}

/** Attach a phase label so library load catches can report which query failed. */
export function withFailurePhase(phase: string, error: unknown, status?: number): Error {
  if (error instanceof Error) {
    const tagged = error as Error & { phase?: string; code?: string; status?: number };
    tagged.phase = phase;
    if (status && !tagged.status) tagged.status = status;
    return tagged;
  }
  if (typeof error === 'string') {
    return Object.assign(new Error(error), { phase });
  }
  const record = error && typeof error === 'object'
    ? error as { code?: unknown; status?: unknown; message?: unknown }
    : undefined;
  const message = typeof record?.message === 'string' && record.message.trim()
    ? record.message
    : 'Request failed';
  const tagged = new Error(message) as Error & { phase?: string; code?: string; status?: number };
  tagged.phase = phase;
  if (typeof record?.code === 'string') tagged.code = record.code;
  if (typeof record?.status === 'number') tagged.status = record.status;
  else if (status) tagged.status = status;
  return tagged;
}

/** Preserve diagnostics when a boundary must replace unsafe provider text. */
export function safeOperationError(message: string, phase: string, error: unknown): Error {
  const fields = readErrorFields(error);
  return Object.assign(new Error(message), { phase, code: fields.code, status: fields.httpStatus });
}
