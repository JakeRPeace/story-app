export const FAMILY_AVATARS = [
  { key: 'flower', label: 'Flower', symbol: '✿' },
  { key: 'leaf', label: 'Leaf', symbol: '❧' },
  { key: 'bird', label: 'Bird', symbol: '⌁' },
  { key: 'book', label: 'Book', symbol: '▤' },
] as const;

export type FamilyAvatarKey = typeof FAMILY_AVATARS[number]['key'];

export function isFamilyAvatarKey(value: unknown): value is FamilyAvatarKey {
  return FAMILY_AVATARS.some((avatar) => avatar.key === value);
}

/** Names stay human-readable and bounded before reaching a database write. */
export function normalizeFamilyName(value: string): string {
  return value.trim().replace(/\s+/gu, ' ');
}

export function isValidFamilyName(value: string, maxLength: number): boolean {
  const normalized = normalizeFamilyName(value);
  return normalized.length > 0 && normalized.length <= maxLength;
}
