import { useRef } from 'react';
import { PageSheet, SheetGrid } from '../kit';

/**
 * Every page of a file, each one a tick on or off. Shift-click carries the last tick on to the page you click.
 * onPick(pages, on) gets the pages that changed and what they changed to.
 */
export function PagePicker({ doc, pageCount, picked, onPick, label, dimRest = false, captionOf }) {
  const last = useRef(null);

  const press = (page, run) => {
    const from = last.current;
    last.current = page;
    if (!run || from === null || from === page) {
      onPick([page], !picked.has(page));
      return;
    }
    const first = Math.min(from, page);
    const list = Array.from({ length: Math.abs(page - from) + 1 }, (_, i) => first + i);
    onPick(list, picked.has(from));
  };

  return (
    <div className="select-none">
      <SheetGrid label={label}>
        {Array.from({ length: pageCount }, (_, i) => i + 1).map((page) => (
          <li key={page}>
            <PageSheet
              doc={doc}
              pageNumber={page}
              selected={picked.has(page)}
              dimmed={dimRest && !picked.has(page)}
              onToggle={(e) => press(page, e.shiftKey)}
            >
              {captionOf?.(page) ?? page}
            </PageSheet>
          </li>
        ))}
      </SheetGrid>
    </div>
  );
}
