/**
 * The text of a stamp as it is drawn: one line, no stray spaces, no soft hyphens or other characters nobody can see.
 * Joiners inside a word stay, because Hindi, Persian and emoji need them. Empty if nothing visible is left.
 */
export function stampLine(text) {
  const line = String(text ?? '')
    .replace(/[\u00ad\u200b\u2060\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return /[^\p{Cf}\p{Cc}\p{Zs}]/u.test(line) ? line : '';
}
