import { formatPages, parsePages } from '../../lib/pageRanges';

/** "lease-page-8.pdf", "lease-pages-1-3.pdf", "lease-pages-1-3-and-8.pdf"; a long list would not fit in a name. */
export function nameFor(base, pages) {
  if (pages.length === 1) return `${base}-page-${pages[0]}.pdf`;
  const parts = formatPages(pages).split(', ');
  if (parts.length > 3) return `${base}-${pages.length}-selected-pages.pdf`;
  return `${base}-pages-${parts.join('-and-')}.pdf`;
}

export const inOrder = (pages) => pages.every((page, i) => i === 0 || page > pages[i - 1]);

/** Ticking pages on the mat rewrites the typed list to match. Parts that could not be read stay for the person to fix. */
export function tick(text, pageCount, changed, on) {
  const { pages } = parsePages(text, pageCount);
  const unread = text.split(',').filter((part) => parsePages(part, pageCount).error);
  const change = new Set(changed);
  let next = pages.filter((page) => !change.has(page));
  if (on) {
    const had = new Set(pages);
    next = [...pages, ...changed.filter((page) => !had.has(page))];
    if (inOrder(pages)) next.sort((a, b) => a - b);
  }
  return [formatPages(next), ...unread.map((part) => part.trim())].filter(Boolean).join(', ');
}

/** Pages named more than once, and pages not named at all. */
export function tally(groups, pageCount) {
  const uses = Array(pageCount + 1).fill(0);
  for (const page of groups.flat()) uses[page]++;
  const where = (test) => uses.flatMap((n, page) => (page > 0 && test(n) ? [page] : []));
  return { repeated: where((n) => n > 1), unused: where((n) => n === 0) };
}

/** "Page 3 is" or "Pages 4-5 are" */
export const pagesAre = (pages) => (pages.length === 1 ? `Page ${pages[0]} is` : `Pages ${formatPages(pages)} are`);

export function ordinal(n) {
  const rule = new Intl.PluralRules('en', { type: 'ordinal' }).select(n);
  return `${n}${{ one: 'st', two: 'nd', few: 'rd', other: 'th' }[rule]}`;
}
