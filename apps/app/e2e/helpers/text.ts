type ApostropheMatchOptions = {
  exact?: boolean;
  caseSensitive?: boolean;
};

/** Match either apostrophe style while retaining the caller's substring or exact-match behavior. */
export function apos(text: string, { exact = false, caseSensitive = false }: ApostropheMatchOptions = {}): RegExp {
  const escaped = text
    .split(/[’']/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join("['’]");
  return new RegExp(`${exact ? '^' : ''}${escaped}${exact ? '$' : ''}`, caseSensitive ? '' : 'i');
}
