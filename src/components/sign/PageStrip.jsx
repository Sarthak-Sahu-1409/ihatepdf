import { memo, useEffect, useRef } from 'react';
import { PenLine } from 'lucide-react';
import { PageImage } from '../kit';

const STEPS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** Every page, small, for jumping far. One Tab stop; the arrow keys, Home and End move through it. */
export const PageStrip = memo(function PageStrip({ doc, pageCount, page, signed, onGo }) {
  const strip = useRef(null);

  // Scroll the strip itself: scrollIntoView would also move the whole screen on phones.
  useEffect(() => {
    const box = strip.current;
    const item = box.querySelector('[aria-current]')?.parentElement;
    if (!item) return;
    box.scrollTop = item.offsetTop - (box.clientHeight - item.offsetHeight) / 2;
    box.scrollLeft = item.offsetLeft - (box.clientWidth - item.offsetWidth) / 2;
  }, [page]);

  const onKeyDown = (e) => {
    const target = e.key === 'Home' ? 1 : e.key === 'End' ? pageCount : STEPS[e.key] ? page + STEPS[e.key] : 0;
    if (!target) return;
    e.preventDefault();
    if (target < 1 || target > pageCount || target === page) return;
    onGo(target);
    strip.current.querySelector(`[data-page="${target}"]`)?.focus({ preventScroll: true });
  };

  return (
    <ul ref={strip} aria-label="All pages" className="sign-strip" onKeyDown={onKeyDown}>
      {Array.from({ length: pageCount }, (_, i) => i + 1).map((p) => (
        <li key={p}>
          <button
            type="button"
            data-page={p}
            tabIndex={p === page ? 0 : -1}
            aria-current={p === page ? 'page' : undefined}
            aria-label={`Page ${p}${signed.has(p) ? ', signed' : ''}`}
            onClick={() => onGo(p)}
          >
            <span className="sheet" data-selected={p === page || undefined}>
              <PageImage doc={doc} pageNumber={p} width={72} />
              {signed.has(p) && (
                <span className="absolute bottom-0 right-0 grid h-6 w-6 place-items-center bg-mat text-white" aria-hidden="true">
                  <PenLine size={14} strokeWidth={2} />
                </span>
              )}
            </span>
            <span className="mt-1 block text-center text-[13px] leading-5 tabular-nums text-mat-text">{p}</span>
          </button>
        </li>
      ))}
    </ul>
  );
});
