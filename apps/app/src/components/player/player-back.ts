/**
 * Where the Player's header back goes. `unstable_settings.anchor` puts the
 * Library under every cold deep link, so canGoBack alone is not enough: go back
 * only when the previous route is the origin Bookshelf, otherwise replace to it.
 */
export type PreviousRoute = { name: string; params?: Record<string, unknown> } | undefined;
export type PlayerBackAction =
  | { kind: 'back' }
  | { kind: 'replace'; bookshelfId: string }
  | { kind: 'replace-home' };

function firstString(value: unknown): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
}

export function resolvePlayerBack(
  previous: PreviousRoute,
  bookshelfIdParam: unknown,
  lookupOriginBookshelfId: () => string | undefined,
): PlayerBackAction {
  const origin = firstString(bookshelfIdParam) ?? lookupOriginBookshelfId();
  if (!origin) return { kind: 'replace-home' };
  if (previous?.name === 'bookshelf/[id]' && firstString(previous.params?.id) === origin) return { kind: 'back' };
  return { kind: 'replace', bookshelfId: origin };
}
