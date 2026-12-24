import { formatPages, parsePages } from '../../lib/pageRanges';

/** What the text box says after a page is ticked or unticked on the mat. Parts that make no sense yet stay as typed. */
export function togglePage(text, page, pageCount) {
  const pages = new Set(parsePages(text, pageCount).pages);
  if (!pages.delete(page)) pages.add(page);
  const unread = text
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && parsePages(part, pageCount).error);
  return [formatPages([...pages].sort((a, b) => a - b)), ...unread].filter(Boolean).join(', ');
}
