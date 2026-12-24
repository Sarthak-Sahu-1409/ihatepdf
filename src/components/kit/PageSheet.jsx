import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { renderPage } from '../../lib/pdfjs';

/* Pages are drawn a few at a time, and only once they are near the screen, so a 500-page file stays usable. */
const queue = [];
let active = 0;

function next() {
  while (active < 3 && queue.length) {
    const task = queue.shift();
    if (task.cancelled) continue;
    active++;
    task.run().finally(() => {
      active--;
      next();
    });
  }
}

function schedule(run) {
  const task = { run, cancelled: false };
  queue.push(task);
  next();
  return () => {
    task.cancelled = true;
  };
}

/** The picture of one PDF page. Fills the width of its parent and keeps the page's own proportions. `waiting` shows until it is there. */
export function PageImage({ doc, pageNumber, width = 160, alt = '', onRatio, waiting }) {
  const box = useRef(null);
  const [near, setNear] = useState(false);
  const [picture, setPicture] = useState(null); // { url, ratio } once drawn
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: '400px' });
    watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);

  useEffect(() => {
    if (!near || !doc) return undefined;
    let url = null;
    let gone = false;
    const cancel = schedule(async () => {
      try {
        const canvas = await renderPage(doc, pageNumber, { width });
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
        const ratio = canvas.width / canvas.height;
        canvas.width = 0;
        if (gone || !blob) return;
        url = URL.createObjectURL(blob);
        setPicture({ url, ratio });
        onRatio?.(ratio);
        setFailed(false);
      } catch {
        if (!gone) setFailed(true);
      }
    });
    return () => {
      gone = true;
      cancel();
      if (url) URL.revokeObjectURL(url);
    };
  }, [near, doc, pageNumber, width, onRatio]);

  return (
    <span ref={box} className="block w-full overflow-hidden bg-paper" style={{ aspectRatio: picture?.ratio ?? 1 / 1.414 }}>
      {picture && <img src={picture.url} alt={alt} draggable="false" className="block h-full w-full" />}
      {!picture && !failed && waiting}
      {failed && <span className="grid h-full place-items-center p-2 text-center text-xs text-ink-3">No preview for this page</span>}
    </span>
  );
}

/**
 * A page lying on the mat, with its number underneath.
 * Pass onToggle to make it selectable; it is then a real button that announces its state.
 * `turn` rotates the sheet visually (degrees, any multiple of 90).
 */
export function PageSheet({ doc, pageNumber, width = 160, selected, dimmed, turn = 0, onToggle, label, children }) {
  const [ratio, setRatio] = useState(1 / 1.414);
  const sideways = Math.abs(turn / 90) % 2 === 1;
  const scale = Math.min(ratio, 1 / ratio); // on its side, a page has to fit where it lay upright
  const sheet = (
    <span
      className="sheet"
      data-selected={selected || undefined}
      data-dimmed={dimmed || undefined}
      style={{ transform: turn ? `rotate(${turn}deg)${sideways ? ` scale(${scale})` : ''}` : undefined }}
    >
      <PageImage doc={doc} pageNumber={pageNumber} width={width} onRatio={setRatio} />
      {selected && onToggle && (
        <span className="absolute right-0 top-0 grid h-7 w-7 place-items-center bg-knife text-ink" aria-hidden="true">
          <Check size={18} strokeWidth={2.5} />
        </span>
      )}
    </span>
  );
  const name = label ?? `Page ${pageNumber}`;

  return (
    <div className="w-full">
      {onToggle ? (
        <button type="button" className="block w-full rounded-[1px]" aria-pressed={!!selected} aria-label={name} onClick={onToggle}>
          {sheet}
        </button>
      ) : (
        sheet
      )}
      <div className="mt-2 flex min-h-6 items-center justify-center gap-1 text-[13px] tabular-nums text-mat-text">{children ?? pageNumber}</div>
    </div>
  );
}

/** Sheets laid out in columns that line up with the mat's 24px grid. */
export function SheetGrid({ children, min = 144, label }) {
  return (
    <ul
      aria-label={label}
      className="m-0 grid list-none gap-x-6 gap-y-6 p-0"
      style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(${min}px, 42%), 1fr))` }}
    >
      {children}
    </ul>
  );
}
