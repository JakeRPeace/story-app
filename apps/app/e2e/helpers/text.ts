type ApostropheMatchOptions = {
  exact?: boolean;
  caseSensitive?: boolean;
};

function apostrophePattern(text: string, apostrophes: string, { exact = false, caseSensitive = false }: ApostropheMatchOptions = {}): RegExp {
  const escaped = text
    .split(/[’']/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join(apostrophes);
  return new RegExp(`${exact ? '^' : ''}${escaped}${exact ? '$' : ''}`, caseSensitive ? '' : 'i');
}

/** Match curly apostrophes only; straight apostrophes in input copy are normalized. */
export function apos(text: string, options: ApostropheMatchOptions = {}): RegExp {
  return apostrophePattern(text, '’', options);
}

/** Match either style only for server strings that still return straight apostrophes. */
export function aposEither(text: string, options: ApostropheMatchOptions = {}): RegExp {
  return apostrophePattern(text, "['’]", options);
}
