import { useId, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/** Previous, next, and a field to type any page number. */
export function PagePager({ page, pageCount, onGo }) {
  const noteId = useId();
  const [typed, setTyped] = useState(null); // null while nobody is typing
  const [seen, setSeen] = useState(page);
  if (seen !== page) {
    setSeen(page);
    setTyped(null);
  }

  const text = typed?.trim() ?? '';
  const number = /^\d+$/.test(text) ? Number(text) : NaN;
  const valid = number >= 1 && number <= pageCount;
  const wrong = text !== '' && !valid;

  const commit = () => {
    if (valid) onGo(number);
    if (valid || text === '') setTyped(null);
  };

  return (
    <form
      className="sign-pager"
      onSubmit={(e) => {
        e.preventDefault();
        commit();
      }}
    >
      <div className="flex items-center justify-center gap-2">
        <button type="button" className="btn btn-onmat btn-icon" aria-label="Previous page" onClick={() => page > 1 && onGo(page - 1)} aria-disabled={page === 1}>
          <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <label className="flex items-center gap-2 px-1 tabular-nums">
          Page
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="go"
            className="input w-16 px-1 text-center"
            aria-label={`Page number, 1 to ${pageCount}`}
            aria-invalid={wrong || undefined}
            aria-describedby={wrong ? noteId : undefined}
            value={typed ?? page}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={commit}
          />
          of {pageCount}
        </label>
        <button type="button" className="btn btn-onmat btn-icon" aria-label="Next page" onClick={() => page < pageCount && onGo(page + 1)} aria-disabled={page === pageCount}>
          <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      {wrong && (
        <p id={noteId} role="alert" className="m-0 mt-2 text-center text-[13px] leading-5">
          There is no page {text}. Type a number from 1 to {pageCount}.
        </p>
      )}
    </form>
  );
}
