const uriPattern = /\b[a-z][a-z\d+.-]*:\/\/[^\s"'<>]*/gi;
const absolutePathPattern = /(^|\s)\/[^\s"'<>]+/g;

/** Retain useful error detail while keeping URIs and local paths out of development logs. */
export function safePlaybackErrorMessage(message: string | null | undefined): string {
  if (!message) return 'unknown';
  return message
    .replace(uriPattern, '[redacted]')
    .replace(absolutePathPattern, (_match, prefix: string) => `${prefix}[redacted]`);
}
