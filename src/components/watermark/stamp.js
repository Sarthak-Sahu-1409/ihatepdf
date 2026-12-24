import { parsePages } from '../../lib/pageRanges';
import { plural } from '../../lib/files';

export const COLORS = [
  { value: '#1a1a1a', name: 'Black' },
  { value: '#b3261e', name: 'Red' },
  { value: '#1f4fa3', name: 'Blue' },
  { value: '#1d6b3f', name: 'Green' },
];

/** The first text size and the largest one, scaled so they look the same on a card, an A4 page or a huge scan. */
export const textSizes = (base) => ({ start: Math.max(8, Math.round(base / 20) * 2), max: Math.max(40, Math.ceil(base / 30) * 10) });

/**
 * Which pages get the mark, and what to say about it.
 * problem: why this choice cannot run, for next to the control. ask: the same, short enough for the button.
 */
export function choosePages(which, range, pageCount) {
  const all = Array.from({ length: pageCount }, (_, i) => i + 1);
  const total = pageCount === 1 ? 'the only page' : `all ${pageCount} pages`;
  const say = (pages) => (pages.length === pageCount ? `Stamps ${total}` : `Stamps ${pages.length} of ${plural(pageCount, 'page')}`);

  if (which === 'range') {
    const { pages, error } = parsePages(range, pageCount);
    if (error) return { pages, problem: error, ask: 'Fix the page range' };
    if (!pages.length) return { pages, problem: null, note: 'Such as 1-3, 8', ask: 'Type which pages to stamp' };
    return { pages: pages.sort((a, b) => a - b), problem: null, note: say(pages), ask: null };
  }
  const pages = which === 'all' ? all : all.filter((p) => p % 2 === (which === 'odd' ? 1 : 0));
  if (!pages.length) return { pages, problem: 'This PDF has one page, so it has no even pages', ask: 'No pages to stamp' };
  return { pages, problem: null, note: say(pages), ask: null };
}
