export function isReadersFeatureEnabled(value: string | undefined): boolean {
  return value === 'on';
}

export function invitationFlowMode(
  flagValue: string | undefined,
  hasInvitationToken: boolean,
): 'none' | 'enabled' | 'unavailable' {
  if (!hasInvitationToken) return 'none';
  return isReadersFeatureEnabled(flagValue) ? 'enabled' : 'unavailable';
}

export function shouldShowReaderEmptyState(hasItems: boolean, listLoadFailed: boolean): boolean {
  return !hasItems && !listLoadFailed;
}

export function isReaderListLoading(
  loading: boolean,
  access: 'loading' | 'parent' | 'restricted',
  available: boolean,
  currentBookshelfId: string,
  loadedBookshelfId?: string,
  listLoadFailed = false,
): boolean {
  if (listLoadFailed) return false;
  return loading || (access === 'parent' && available && loadedBookshelfId !== currentBookshelfId);
}

export function isReaderActionErrorForCard(
  cardId: string,
  actionErrorCardId: string | undefined,
  listLoadFailed: boolean,
): boolean {
  return !listLoadFailed && actionErrorCardId === cardId;
}

export function getInitialSelectedBookshelfIds(
  initialBookshelfId: string,
  ownedBookshelfIds: readonly string[],
): string[] {
  return initialBookshelfId && ownedBookshelfIds.includes(initialBookshelfId)
    ? [initialBookshelfId]
    : [];
}
