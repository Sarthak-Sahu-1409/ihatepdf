import { ChevronLeft, ChevronRight } from 'lucide-react';

/** The mark in the middle of the page, in the page's own points, so it lands in the saved file exactly as drawn here. */
function Mark({ mark, width, height }) {
  const { kind, angle, opacity } = mark;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="absolute inset-0 h-full w-full overflow-hidden" aria-hidden="true">
      <g transform={`translate(${width / 2} ${height / 2}) rotate(${-angle})`} opacity={opacity}>
        {kind === 'text' ? (
          <text
            x={mark.place.x}
            y={mark.place.y}
            fill={mark.color}
            style={{ fontFamily: mark.place.family, fontSize: mark.size, fontWeight: 700, fontStretch: '100%', fontKerning: mark.place.kerning, textRendering: 'geometricPrecision' }}
          >
            {mark.text}
          </text>
        ) : (
          <image href={mark.url} x={-mark.width / 2} y={-mark.height / 2} width={mark.width} height={mark.height} preserveAspectRatio="none" />
        )}
      </g>
    </svg>
  );
}

const icon = { size: 18, strokeWidth: 1.75, 'aria-hidden': true };

/**
 * One real page with the mark on it, and a way to look at the others.
 * page: the page asked for. shown: the page already drawn, from useShownPage; it can be a moment behind.
 * mark: null when there is nothing to draw. targets: the pages that get stamped.
 */
export function StampPreview({ page, shown, mark, pageCount, targets, onShow }) {
  const { number, url, width, height } = shown;
  const stamped = targets.includes(number);
  const nextStamped = targets.find((p) => p > number) ?? targets[0];

  return (
    <div className="flex min-h-full flex-col items-center justify-center">
      <div className="stamp-page" style={{ '--ratio': width / height }}>
        <div className="sheet overflow-hidden" data-dimmed={!stamped || undefined} style={{ aspectRatio: width / height }}>
          {url ? <img src={url} alt={`Page ${number}`} draggable="false" className="block h-full w-full" /> : <span className="grid h-full place-items-center text-[13px] text-ink-3">No preview for this page</span>}
          {stamped && mark && <Mark mark={mark} width={width} height={height} />}
        </div>
      </div>

      {pageCount > 1 && (
        <div className="mt-3 flex min-h-11 items-center gap-1 lg:mt-4">
          <button type="button" className="btn btn-icon hover:bg-mat-deep" aria-label="Previous page" aria-disabled={page === 1} onClick={() => page > 1 && onShow(page - 1)}>
            <ChevronLeft {...icon} />
          </button>
          <select aria-label="Page on the mat" className="btn btn-onmat tabular-nums" value={page} onChange={(e) => onShow(Number(e.target.value))}>
            {Array.from({ length: pageCount }, (_, i) => (
              <option key={i} value={i + 1} className="bg-paper text-ink">
                Page {i + 1} of {pageCount}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-icon hover:bg-mat-deep" aria-label="Next page" aria-disabled={page === pageCount} onClick={() => page < pageCount && onShow(page + 1)}>
            <ChevronRight {...icon} />
          </button>
        </div>
      )}
      <div className="flex min-h-11 items-center" role="status">
        {!stamped && (
          <p className="m-0">
            Page {number} will not be stamped.
            {nextStamped && (
              <button type="button" className="min-h-11 px-2 font-medium underline underline-offset-4" onClick={() => onShow(nextStamped)}>
                Show page {nextStamped}
              </button>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
