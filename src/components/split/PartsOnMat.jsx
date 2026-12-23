import { PageSheet, SheetGrid } from '../kit';
import { uniqueNames } from '../../lib/files';
import { nameFor } from './plan';

/** The pages laid out as the PDFs they will become, with a cut line between one part and the next. */
export function PartsOnMat({ doc, groups, unused, base }) {
  const seen = new Set();
  const names = uniqueNames(groups.map((pages) => nameFor(base, pages)));
  // One flat list with stable keys, so a page keeps its picture while the ranges are being typed.
  const sheet = (page, part) => {
    const key = seen.has(page) ? `${page} again in ${part}` : `${page}`;
    seen.add(page);
    return (
      <li key={key}>
        <PageSheet doc={doc} pageNumber={page} dimmed={part === null} />
      </li>
    );
  };
  const heading = (key, title, note, first) => (
    <li key={key} className={`col-span-full flex flex-wrap items-baseline gap-x-3 ${first ? '' : 'mt-2 border-t-2 border-dashed border-white/60 pt-5'}`}>
      <h2 className="m-0 text-[17px] leading-6">{title}</h2>
      <span className="min-w-0 break-words text-[14px] text-mat-text">{note}</span>
    </li>
  );

  return (
    <SheetGrid label="Pages, sorted into parts">
      {groups.map((pages, i) => [heading(`part ${i}`, `Part ${i + 1}`, names[i], i === 0), ...pages.map((page) => sheet(page, i))])}
      {groups.length > 0 && unused.length > 0 && heading('unused', 'Not in any part', 'These pages are left out', false)}
      {unused.map((page) => sheet(page, groups.length ? null : 0))}
    </SheetGrid>
  );
}
