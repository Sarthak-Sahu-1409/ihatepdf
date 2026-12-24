import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import { Segments } from '../kit';
import { renderPage } from '../../lib/pdfjs';

const CLOSE_UP_DPI = 200; // about twice life size, enough to see what happened to a photo
const MAX_PIXELS = 8_000_000;

const free = (shot) => {
  for (const canvas of [shot?.original, shot?.copy]) if (canvas) canvas.width = 0;
};

/** Both versions of the same page, drawn the same way. */
async function drawBoth(original, copy, pageNumber, close, frame, isGone) {
  const page = await original.getPage(pageNumber);
  const { width, height } = page.getViewport({ scale: 1 });
  const size = close
    ? { scale: Math.min(CLOSE_UP_DPI / 72, Math.sqrt(MAX_PIXELS / (width * height))) }
    : { width: Math.min(frame.clientWidth - 32, ((frame.clientHeight - 32) * width) / height) };
  const shot = { pageNumber, close, cssWidth: size.width };
  try {
    shot.original = await renderPage(original, pageNumber, size);
    if (isGone()) throw new Error('Not needed any more');
    shot.copy = await renderPage(copy, pageNumber, size);
    return shot;
  } catch (error) {
    free(shot);
    throw error;
  }
}

/** Puts a canvas that already exists on the page. */
function Drawn({ canvas, label, shown, width }) {
  return (
    <div
      role="img"
      aria-label={label}
      hidden={!shown}
      className="col-start-1 row-start-1 [&>canvas]:block [&>canvas]:h-auto [&>canvas]:w-full"
      style={{ width: width ?? canvas.width }}
      ref={(box) => box?.replaceChildren(canvas)}
    />
  );
}

/**
 * One page, original against smaller copy. It swaps them in place, at the same spot and zoom,
 * because the eye catches a change far better that way than side by side.
 */
export function ComparePages({ original, copy, pageCount }) {
  const [side, setSide] = useState('copy');
  const [pageNumber, setPageNumber] = useState(1);
  const [close, setClose] = useState(false);
  const [shot, setShot] = useState(null);
  const [failed, setFailed] = useState(null); // the page that could not be drawn
  const frame = useRef(null);
  const spot = useRef({ x: 0.5, y: 0.5 }); // the middle of the view, as fractions of the page
  const pickerId = useId();

  useEffect(() => {
    if (!copy) return undefined;
    let gone = false;
    drawBoth(original, copy, pageNumber, close, frame.current, () => gone).then(
      (next) => {
        if (gone) free(next);
        else {
          setShot(next);
          setFailed(null);
        }
      },
      () => !gone && setFailed(pageNumber),
    );
    return () => {
      gone = true;
    };
  }, [original, copy, pageNumber, close]);

  useEffect(() => () => free(shot), [shot]);

  useLayoutEffect(() => {
    if (!shot?.close) return;
    const box = frame.current;
    box.scrollLeft = spot.current.x * box.scrollWidth - box.clientWidth / 2;
    box.scrollTop = spot.current.y * box.scrollHeight - box.clientHeight / 2;
  }, [shot]);

  const zoomTo = (e) => {
    const page = e.target.closest('canvas')?.getBoundingClientRect();
    if (!page) return;
    if (!close) spot.current = { x: (e.clientX - page.left) / page.width, y: (e.clientY - page.top) / page.height };
    setClose(!close);
  };

  const waiting = failed !== pageNumber && (shot?.pageNumber !== pageNumber || shot.close !== close);
  const Zoom = close ? ZoomOut : ZoomIn;

  return (
    <div className="sheet p-3">
      <Segments
        legend="Version shown"
        hideLegend
        value={side}
        onChange={setSide}
        options={[
          { value: 'original', name: 'Original' },
          { value: 'copy', name: 'Compressed' },
        ]}
      />

      <div
        ref={frame}
        role="region"
        aria-label={`Page ${pageNumber}, ${side === 'copy' ? 'compressed' : 'original'}`}
        aria-busy={waiting}
        tabIndex={close ? 0 : -1}
        className={`relative my-3 grid h-[min(56dvh,520px)] overflow-auto bg-desk ${close ? 'cursor-zoom-out' : 'cursor-zoom-in place-items-center'}`}
        onClick={zoomTo}
        onScroll={({ currentTarget: box }) => {
          if (shot?.close && close) {
            spot.current = { x: (box.scrollLeft + box.clientWidth / 2) / box.scrollWidth, y: (box.scrollTop + box.clientHeight / 2) / box.scrollHeight };
          }
        }}
      >
        {waiting && (
          // Sticks to the corner, so it stays in view while zoomed in.
          <span className="sticky left-0 top-0 z-10 col-start-1 row-start-1 self-start justify-self-start bg-paper px-3 py-2 text-[13px] leading-5 text-ink-2">Drawing page {pageNumber}…</span>
        )}
        {failed === pageNumber ? (
          <p className="m-0 place-self-center p-4 text-ink-2">No preview for this page</p>
        ) : shot ? (
          <>
            <Drawn canvas={shot.original} label={`Page ${shot.pageNumber} of the original`} shown={side === 'original'} width={shot.cssWidth} />
            <Drawn canvas={shot.copy} label={`Page ${shot.pageNumber} of the compressed copy`} shown={side === 'copy'} width={shot.cssWidth} />
          </>
        ) : null}
      </div>
      <p className="sr-only" role="status">
        {waiting ? '' : `Page ${pageNumber} drawn`}
      </p>

      <div className="flex items-center justify-between gap-2">
        {pageCount > 1 ? (
          <div className="flex items-center">
            <button type="button" className="btn btn-quiet btn-icon" aria-label="Previous page" aria-disabled={pageNumber === 1} onClick={() => pageNumber > 1 && setPageNumber(pageNumber - 1)}>
              <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <label htmlFor={pickerId} className="sr-only">
              Page to compare
            </label>
            <select id={pickerId} className="input w-auto px-2 tabular-nums" value={pageNumber} onChange={(e) => setPageNumber(Number(e.target.value))}>
              {Array.from({ length: pageCount }, (_, i) => (
                <option key={i} value={i + 1}>
                  Page {i + 1}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-quiet btn-icon" aria-label="Next page" aria-disabled={pageNumber === pageCount} onClick={() => pageNumber < pageCount && setPageNumber(pageNumber + 1)}>
              <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <span />
        )}
        <button type="button" className="btn btn-plain px-3" onClick={() => setClose(!close)}>
          <Zoom size={18} strokeWidth={1.75} aria-hidden="true" />
          {close ? 'Whole page' : 'Close up'}
        </button>
      </div>
    </div>
  );
}
