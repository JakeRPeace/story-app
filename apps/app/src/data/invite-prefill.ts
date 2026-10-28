type InvitePrefill = { bookshelfId: string; email: string; displayName?: string };
const entries = new Map<string, { value: InvitePrefill; expiresAt: number }>();

export function setInvitePrefill(value: InvitePrefill, now = Date.now()): void {
  for (const [id, entry] of entries) if (entry.expiresAt <= now) entries.delete(id);
  entries.set(value.bookshelfId, { value, expiresAt: now + 60_000 });
}

export function peekInvitePrefill(bookshelfId: string, now = Date.now()): InvitePrefill | undefined {
  for (const [id, stale] of entries) if (stale.expiresAt <= now) entries.delete(id);
  const entry = entries.get(bookshelfId);
  return entry?.value;
}

export function consumeInvitePrefill(bookshelfId: string, now = Date.now()): InvitePrefill | undefined {
  const value = peekInvitePrefill(bookshelfId, now);
  entries.delete(bookshelfId);
  return value;
}

export function clearInvitePrefills(): void {
  entries.clear();
}
