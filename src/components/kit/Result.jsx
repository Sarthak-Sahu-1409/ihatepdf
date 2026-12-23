import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Download } from 'lucide-react';
import { TOOLS } from '../../lib/tools';
import { formatBytes, plural, saveBlob, zipFiles } from '../../lib/files';
import { useResultStep } from '../../hooks/useResultStep';
import { handOff } from '../../lib/handoff';
import { keepResult } from '../../lib/keptResults';
import { openForViewing } from '../../lib/pdfjs';
import { explain } from '../../lib/messages';
import { ErrorNotice } from './Notices';
import { PageImage } from './PageSheet';
import { ToolShell } from './ToolShell';

/** One page of the finished PDF, on top of the rest of its pages. */
function FinishedPdf({ blob, page }) {
  const [doc, setDoc] = useState(null);

  useEffect(() => {
    let opened = null;
    let gone = false;
    (async () => {
      try {
        const { doc: d } = await openForViewing(new Uint8Array(await blob.arrayBuffer()));
        if (gone) return d.loadingTask.destroy();
        opened = d;
        setDoc(d);
      } catch {
        // The picture is a courtesy. The file is still there to download.
      }
    })();
    return () => {
      gone = true;
      opened?.loadingTask.destroy();
    };
  }, [blob]);

  const under = Math.min((doc?.numPages ?? 1) - 1, 2);
  return (
    <div className="relative mb-2 mr-2 w-[min(46vw,260px)] flex-none">
      {Array.from({ length: under }, (_, i) => under - i).map((n) => (
        <span key={n} aria-hidden="true" className="sheet absolute inset-0" style={{ transform: `translate(${n * 5}px, ${n * 5}px)` }} />
      ))}
      <span className="sheet">
        <PageImage doc={doc} pageNumber={page} width={260} alt={`Page ${page} of the finished PDF`} />
      </span>
    </div>
  );
}

function FileRows({ files }) {
  return (
    <ul className="sheet m-0 max-h-[52dvh] list-none overflow-y-auto p-0">
      {files.map((f, i) => (
        <li key={`${f.name}-${i}`} className="flex min-h-14 items-center justify-between gap-3 border-b border-line pl-4 pr-1 last:border-0">
          <span className="min-w-0 flex-1 py-2 wrap-anywhere">{f.name}</span>
          <span className="flex-none text-[13px] tabular-nums text-ink-3">{formatBytes(f.blob.size)}</span>
          <button type="button" className="btn btn-quiet btn-icon" aria-label={`Download ${f.name}`} onClick={() => saveBlob(f.blob, f.name)}>
            <Download size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * The finished work, lying on the mat. Takes focus when it appears, so a screen reader reads it out.
 * files: [{ name, blob }]   title: "Merged"   detail: a line of plain facts, such as "12 pages, 1.4 MB"
 * One PDF is shown as itself, several files as a list. Pass children to show something else.
 * `page` is the page of that PDF to show, for example the first one that was signed.
 */
export function ResultStage({ title, detail, files, page = 1, children }) {
  const heading = useRef(null);
  useEffect(() => heading.current?.focus(), []);
  const single = !children && files.length === 1;

  const words = (
    <div className="min-w-0">
      <h2 ref={heading} tabIndex={-1} className="m-0 text-[32px] leading-10 outline-none" style={{ boxShadow: 'none' }}>
        {title}
      </h2>
      {detail && <p className="m-0 mt-1 text-[17px] leading-6 text-mat-text">{detail}</p>}
      {single && <p className="m-0 mt-4 font-medium wrap-anywhere">{files[0].name}</p>}
    </div>
  );

  if (single) {
    return (
      <div className="mx-auto flex min-h-full w-full max-w-[680px] flex-col items-start justify-center gap-6 sm:flex-row-reverse sm:items-center sm:gap-12">
        {/* Words first, so on phones the heading that takes focus does not push the sheet off the screen. */}
        <div className="min-w-0 max-w-full sm:flex-1">{words}</div>
        <FinishedPdf blob={files[0].blob} page={page} />
      </div>
    );
  }
  return (
    <div className="mx-auto flex min-h-full w-full max-w-[560px] flex-col justify-center">
      {words}
      <div className="mt-8">{children ?? <FileRows files={files} />}</div>
    </div>
  );
}

/**
 * Goes in ToolShell's `action`. Several files are saved as one ZIP, because browsers block a burst of downloads.
 * onBack returns to the workspace with everything still in place; onReset clears it for a new file.
 * The Back button of the browser or phone does the same as onBack.
 * onDownloaded hears that the file was saved. confirm(then) can ask before the result is cleared, see useLeaveGuard.
 * Pass a function as children to put something else in place of Download; it receives { reset }.
 */
export function ResultActions({ onBack, onReset, confirm = (then) => then(), ...rest }) {
  const step = useResultStep({ onBack, onReset });
  return <ResultButtons {...rest} onBack={step.back} onReset={() => confirm(step.reset)} />;
}

function ResultButtons({ files, zipName = 'pages.zip', onBack, onReset, onDownloaded, resetLabel = 'Start over', children }) {
  const [zipping, setZipping] = useState(false);
  const [error, setError] = useState(null);
  const single = files.length === 1;

  const download = async () => {
    if (single) {
      saveBlob(files[0].blob, files[0].name);
      onDownloaded?.();
      return;
    }
    setZipping(true);
    setError(null);
    try {
      saveBlob(await zipFiles(files), zipName);
      onDownloaded?.();
    } catch (e) {
      setError(explain(e));
    } finally {
      setZipping(false);
    }
  };

  return (
    <>
      <ErrorNotice error={error} />
      {children?.({ reset: onReset }) ?? (
        <button type="button" className="btn btn-main w-full" onClick={download} disabled={zipping}>
          <Download size={18} strokeWidth={2} aria-hidden="true" />
          {single ? 'Download' : zipping ? 'Packing ZIP…' : `Download all ${files.length} as ZIP`}
        </button>
      )}
      <div className="flex gap-2">
        {onBack && (
          <button type="button" className="btn btn-quiet flex-1" onClick={onBack}>
            Make changes
          </button>
        )}
        {resetLabel && (
          <button type="button" className="btn btn-quiet flex-1" onClick={onReset}>
            {resetLabel}
          </button>
        )}
      </div>
    </>
  );
}

const NEXT = {
  merge: 'Merge it with another',
  split: 'Take pages out of it',
  compress: 'Compress it',
  rotate: 'Turn its pages',
  sign: 'Sign it',
  watermark: 'Watermark it',
  'pdf-to-jpg': 'Save its pages as JPG',
};

/** Goes in ToolShell's `panel` once done: pass a single finished PDF straight to another tool. */
export function NextTools({ current, files }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const untouched = current === 'merge' || current === 'jpg-to-pdf' ? 'Your originals have not been changed.' : 'Your original has not been changed.';
  if (files.length !== 1 || !/\.pdf$/i.test(files[0].name)) {
    return <p className="m-0 text-ink-2">{plural(files.length, 'file')} ready. {untouched}</p>;
  }
  const send = (path) => {
    if (state?.result) keepResult(state.result, files[0]);
    handOff([new File([files[0].blob], files[0].name, { type: 'application/pdf' })]);
    navigate(path, { state: { handedOn: true } });
  };
  return (
    <div>
      <p className="m-0 mb-4 text-ink-2">{untouched}</p>
      <h2 className="m-0 mb-2 text-[15px] leading-6" style={{ fontStretch: '100%' }}>
        Not done with it?
      </h2>
      <ul className="m-0 list-none p-0">
        {TOOLS.filter((t) => t.takes === 'pdf' && t.id !== current).map((t) => (
          <li key={t.id} className="border-t border-line last:border-b">
            <button type="button" className="flex min-h-11 w-full items-center text-left hover:underline hover:underline-offset-4" onClick={() => send(t.path)}>
              {NEXT[t.id]}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A result that was passed on to another tool, and that the browser's Back button returned to. The workspace behind it is gone. */
export function KeptResult({ tool, file, onReset }) {
  const files = [file];
  return (
    <ToolShell tool={tool} panel={<NextTools current={tool} files={files} />} action={<ResultButtons files={files} onReset={onReset} />}>
      <ResultStage title="Your finished PDF" detail={formatBytes(file.blob.size)} files={files} />
    </ToolShell>
  );
}
