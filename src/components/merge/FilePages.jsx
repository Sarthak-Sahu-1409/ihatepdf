import { useEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import { PagePicker } from '../split/PagePicker';
import { plural } from '../../lib/files';

/** One file opened up: all of its pages, to tick off the ones that should not go in. */
export function FilePages({ item, busy, onPick, onBack }) {
  const { name, doc, pageCount, out } = item;
  const all = Array.from({ length: pageCount }, (_, i) => i + 1);
  const heading = useRef(null);
  const top = useRef(null);

  useEffect(() => {
    top.current.scrollIntoView({ block: 'start' });
    heading.current.focus({ preventScroll: true });
  }, []);

  const pick = (pages, on) => !busy && onPick(pages, on);

  return (
    <div>
      <div ref={top} className="-mt-6 min-[900px]:-mt-10" />
      <div className="mat-bar">
        <button type="button" className="btn btn-onmat" onClick={onBack}>
          <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
          All files
        </button>
        <div className="order-last min-w-0 basis-full min-[640px]:order-none min-[640px]:flex-1 min-[640px]:basis-0">
          <h2 ref={heading} tabIndex={-1} className="m-0 truncate text-[17px] leading-6 outline-none" style={{ boxShadow: 'none' }} title={name}>
            {name}
          </h2>
          <p className="m-0 text-[13px] leading-5 tabular-nums text-mat-text">
            {pageCount - out.size} of {plural(pageCount, 'page')} go in
          </p>
        </div>
        <div className="ml-auto flex gap-2">
          <button type="button" className="btn btn-onmat" disabled={busy} onClick={() => pick(all, true)}>
            All
          </button>
          <button type="button" className="btn btn-onmat" disabled={busy} onClick={() => pick(all, false)}>
            None
          </button>
        </div>
      </div>
      <p className="m-0 mb-6 text-mat-text">
        Press a page to leave it out.<span className="pointer-coarse:hidden"> Hold Shift and click to do a run of pages.</span>
      </p>
      <PagePicker doc={doc} pageCount={pageCount} picked={new Set(all.filter((p) => !out.has(p)))} onPick={pick} label={`Pages of ${name}`} dimRest />
    </div>
  );
}
