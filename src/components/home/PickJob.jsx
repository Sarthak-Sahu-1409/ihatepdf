import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileWarning, Lock } from 'lucide-react';
import { ErrorNotice, FileName, FilePicker, PageImage } from '../kit';
import { useGlance } from '../../hooks/useGlance';
import { formatBytes, plural } from '../../lib/files';
import { handOff } from '../../lib/handoff';
import { TOOLS } from '../../lib/tools';
import { ToolSheet } from './ToolSheet';

const JOBS = {
  merge: 'Combine it with other PDFs',
  split: 'Take pages out of it',
  compress: 'Make the file smaller',
  rotate: 'Turn its pages',
  sign: 'Add your signature',
  watermark: 'Stamp text or a logo on it',
  'pdf-to-jpg': 'Save its pages as pictures',
};

/** The second step on the home page: the chosen PDF, and one button for each thing that can be done with it. */
export function PickJob({ file, over, onFiles, children }) {
  const heading = useRef(null);
  const { doc, locked, error } = useGlance(file);
  const [ratio, setRatio] = useState(1 / 1.414);

  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current.focus({ preventScroll: true });
  }, [file]);

  return (
    <div className="pick">
      <h1 ref={heading} tabIndex={-1} className="pick-title" style={{ boxShadow: 'none' }}>
        {over ? 'Let go.' : 'What do you want to do with it?'}
      </h1>

      <div className="pick-file">
        <span className="pick-view">
          <span className="sheet pick-page" style={{ '--ratio': locked || error ? 1 / 1.414 : ratio }}>
            {locked || error ? (
              <span className="grid aspect-[1/1.414] place-items-center text-ink-3">
                {locked ? <Lock size={28} strokeWidth={1.5} aria-hidden="true" /> : <FileWarning size={28} strokeWidth={1.5} aria-hidden="true" />}
              </span>
            ) : (
              <PageImage
                doc={doc}
                pageNumber={1}
                width={240}
                alt="Its first page"
                onRatio={setRatio}
                waiting={<span className="grid h-full place-items-center text-[14px] text-ink-2">Opening…</span>}
              />
            )}
          </span>
        </span>
        <div className="min-w-0">
          <p className="m-0 line-clamp-3 text-balance text-[17px] font-semibold leading-6 wrap-anywhere" title={file.name}>
            <FileName>{file.name}</FileName>
          </p>
          <p className="m-0 mt-1 text-mat-text" aria-live="polite">
            {doc ? `${plural(doc.numPages, 'page')}, ` : ''}
            {formatBytes(file.size)}
            {locked && '. Locked, so the tool will ask for its password'}
          </p>
          <div className="mt-3">
            <FilePicker many onFiles={onFiles} className="btn btn-onmat" data-choose>
              Choose another file
            </FilePicker>
          </div>
        </div>
      </div>

      <div className="pick-jobs">
        {children}
        {error ? (
          <ErrorNotice error={error} />
        ) : (
          <nav aria-label="Choose a tool">
            <ul className="jobs">
              {TOOLS.filter((t) => t.takes === 'pdf').map((t) => (
                <li key={t.id}>
                  <Link
                    to={t.path}
                    className="job"
                    onClick={(e) => {
                      if (!(e.ctrlKey || e.metaKey || e.shiftKey)) handOff([file], t.path); // a new tab cannot receive it
                    }}
                  >
                    <span className="job-picture">
                      <ToolSheet tool={t.id} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] font-semibold leading-5">{t.name}</span>
                      <span className="block text-[14px] leading-5 text-ink-2">{JOBS[t.id]}</span>
                    </span>
                    <ArrowRight size={20} strokeWidth={1.75} aria-hidden="true" className="mr-4 flex-none" />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </div>
  );
}
