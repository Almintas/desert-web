/** Allowed product slug: lowercase letters, digits and single hyphens between them. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const LT_LETTERS: Record<string, string> = {
  ą: 'a',
  č: 'c',
  ę: 'e',
  ė: 'e',
  į: 'i',
  š: 's',
  ų: 'u',
  ū: 'u',
  ž: 'z',
};

/**
 * Lithuanian name -> slug: "Šokoladinis tortas (1 kg)" -> "sokoladinis-tortas-1-kg".
 * Lithuanian letters are replaced with Latin ones, diacritics of other languages are stripped (é -> e),
 * everything else that is not a-z / 0-9 becomes a hyphen. The result matches SLUG_PATTERN or
 * is empty (if the name has no letter or digit).
 */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[ąčęėįšųūž]/g, (ch) => LT_LETTERS[ch] ?? ch)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
