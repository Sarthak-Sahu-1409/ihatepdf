const PART = /^(\d+)(?:\s*[-‐-―−]\s*(\d+))?$/; // any kind of dash, since phones and word processors swap them in

function readPart(part, pageCount) {
  const match = PART.exec(part);
  if (!match) return { error: `"${part}" is not a page or a range such as 1-3` };
  const from = Number(match[1]);
  const to = match[2] === undefined ? from : Number(match[2]);
  if (from < 1 || to < 1) return { error: `${part} does not work, because pages start at 1` };
  if (Math.min(from, to) > pageCount) return { error: `${part} is past the last page (${pageCount})` };
  if (Math.max(from, to) > pageCount) return { error: `${part} goes past the last page (${pageCount})` };
  const step = from <= to ? 1 : -1;
  return { pages: Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => from + i * step) };
}

/**
 * Reads page numbers the way people type them: "1-3, 8", with "5-3" meaning 5, 4, 3.
 * @returns {{ pages: number[], groups: number[][], error: string | null }}
 *   pages: 1-based, in typed order, no duplicates. groups: one list per comma part.
 *   error: a sentence naming the first part that does not work. `pages` and `groups` then hold only the parts
 *   that do, which is fine for a preview, but do not run a job while there is an error.
 */
export function parsePages(text, pageCount) {
  const groups = [];
  let error = null;
  for (const raw of String(text ?? '').split(',')) {
    const part = raw.trim();
    if (!part) continue;
    const read = readPart(part, pageCount);
    if (read.pages) groups.push(read.pages);
    else error ??= read.error;
  }
  return { pages: [...new Set(groups.flat())], groups, error };
}

/** The other way round: [1, 2, 3, 8] → "1-3, 8". Keeps the order it is given, so [5, 4, 3] → "5-3". */
export function formatPages(pages) {
  const parts = [];
  for (let i = 0; i < pages.length; ) {
    const step = pages[i + 1] - pages[i];
    let end = i;
    if (Math.abs(step) === 1) while (pages[end + 1] - pages[end] === step) end++;
    parts.push(end > i ? `${pages[i]}-${pages[end]}` : `${pages[i]}`);
    i = end + 1;
  }
  return parts.join(', ');
}
