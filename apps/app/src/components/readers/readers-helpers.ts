export function isReadersFeatureEnabled(value: string | undefined): boolean {
  return value === 'on';
}

export function getInitialSelectedBookshelfIds(
  initialBookshelfId: string,
  ownedBookshelfIds: readonly string[],
): string[] {
  return initialBookshelfId && ownedBookshelfIds.includes(initialBookshelfId)
    ? [initialBookshelfId]
    : [];
}
