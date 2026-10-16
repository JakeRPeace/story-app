const uriPattern = /\b[a-z][a-z\d+.-]*:\/\/[^\s"'<>]*/gi;

/** Retain useful error detail while keeping any URI out of development logs. */
export function safePlaybackErrorMessage(message: string | null | undefined): string {
  if (!message) return 'unknown';
  return message.replace(uriPattern, '[redacted]');
}
