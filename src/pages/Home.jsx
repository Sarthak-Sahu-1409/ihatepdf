import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUp } from 'lucide-react';
import { FilePicker, Notice } from '../components/kit';
import { useFileDrop } from '../hooks/useFileDrop';
import { useKeptFocus } from '../hooks/useKeptFocus';
import { ToolSheet } from '../components/home/ToolSheet';
import { TOOLS, toolById } from '../lib/tools';
import { isImage, isPdf } from '../lib/files';
import { handOff } from '../lib/handoff';
import '../components/home/home.css';

const NOTES = {
  merge: 'Several into one',
  split: 'Take pages out',
  compress: 'Make it smaller',
  rotate: 'Right way up',
  sign: 'Put your name on it',
  watermark: 'Stamp the pages',
  'pdf-to-jpg': 'Pages as images',
  'jpg-to-pdf': 'Photos as a PDF',
};

const FACTS = [
  ['Where your files go', 'Nowhere. They are opened by your browser, on your device. There is no server behind this page to send them to.'],
  ['How to check', 'Give this page a few seconds to load, turn off your Wi-Fi, then use any tool. It still works.'],
  ['Account', 'None.'],
  ['Tracking', 'None. No analytics, no ads, no cookies.'],
  ['Watermarks on your files', 'Only if you use the Watermark tool.'],
];

const STEPS = [
  ['Put it on the mat', 'Drop in a PDF or a photo. Locked ones will ask for their password.'],
  ['Do the one thing', 'Each tool does a single job and shows your real pages while you do it.'],
  ['Download and leave', 'You get a new file. The original stays exactly as it was.'],
];

const LIMITS = ['Edit the words inside a PDF', 'Turn scans into searchable text', 'Make certificate-based digital signatures. Sign adds a picture of your signature'];

const listed = new Intl.ListFormat('en', { type: 'conjunction' });

/** Names what was dropped but cannot go on the mat, so nothing disappears without a word. */
function LeftOut({ files, withPdf }) {
  const images = files.filter(isImage).length;
  const names = listed.format(files.length > 3 ? [...files.slice(0, 3).map((f) => f.name), `${files.length - 3} more`] : files.map((f) => f.name));
  return (
    <Notice kind={withPdf ? 'warn' : 'error'} title={withPdf ? `${names} ${files.length === 1 ? 'was' : 'were'} left out` : `${names} cannot be opened here`}>
      {images ? 'Only the PDF is on the mat. To put pictures in it, make them a PDF with JPG to PDF, then use Merge.' : 'Use a PDF, JPG, PNG or WebP.'}
    </Notice>
  );
}

function Mat() {
  return (
    <>
      <div className="hero-ruler" aria-hidden="true">
        {Array.from({ length: 24 }, (_, i) => (
          <span key={i} style={{ left: 48 + i * 120 }}>
            {i * 5}
          </span>
        ))}
      </div>
      {/* The 45 and 60 degree cutting guides printed on every real mat. */}
      <svg className="hero-angles" aria-hidden="true" preserveAspectRatio="xMaxYMin slice" viewBox="0 0 1200 800">
        <path d="M1200 60L460 800M1200 -40L715 800" stroke="#fff" strokeOpacity="0.16" strokeWidth="1.2" fill="none" />
      </svg>
    </>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [left, setLeft] = useState([]); // files from the last drop that found no place
  const root = useRef(null);
  const keptFocus = useKeptFocus(root);

  useEffect(() => {
    document.title = 'IHatePDF: PDF tools that never upload your files';
  }, []);

  const take = (files) => {
    const pdfs = files.filter(isPdf);
    const images = files.filter(isImage);
    // Merge and JPG to PDF name the files they cannot use themselves.
    if (pdfs.length > 1 || (!pdfs.length && images.length)) {
      handOff(files);
      navigate(pdfs.length ? '/merge' : '/jpg-to-pdf');
      return;
    }
    if (pdfs.length) setFile(pdfs[0]);
    setLeft(files.filter((f) => f !== pdfs[0]));
  };
  const { over, dropProps } = useFileDrop(take);

  return (
    <>
      <main id="main" ref={root} tabIndex={-1} className="outline-none" {...keptFocus}>
        <section className="hero mat" {...dropProps} aria-label="Start">
          <Mat />
          <div className="relative px-5 pt-16 sm:px-12 sm:pt-20">
            <div aria-live="polite">
              {over ? (
                <h1 className="hero-headline m-0">Let go.</h1>
              ) : file ? (
                <>
                  <h1 className="m-0 max-w-[18ch] break-words text-[clamp(30px,4.2vw,56px)] leading-[1.05]">What should happen to it?</h1>
                  <p className="m-0 mt-4 max-w-[60ch] break-words text-[18px] leading-7 text-mat-text">
                    {file.name} is on the mat. Pick a tool below.
                  </p>
                </>
              ) : (
                <>
                  <h1 className="hero-headline m-0">
                    Fix the PDF.
                    <br />
                    Close the tab.
                  </h1>
                  <p className="m-0 mt-6 max-w-[46ch] text-[18px] leading-7 text-mat-text">
                    Eight tools that merge, split, shrink, turn, sign, stamp and convert. Your files are never uploaded, because there is nowhere to upload them to.
                  </p>
                </>
              )}
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
              {file ? (
                <button
                  type="button"
                  className="btn btn-onmat"
                  onClick={() => {
                    setFile(null);
                    setLeft([]);
                  }}
                >
                  Take it off the mat
                </button>
              ) : (
                <>
                  <FilePicker onFiles={take} many className="btn btn-main" data-choose>
                    Choose a PDF
                  </FilePicker>
                  <p className="m-0 hidden text-mat-text sm:block">or drop it anywhere on the mat</p>
                </>
              )}
            </div>
            {left.length > 0 && (
              <div className="mt-6 max-w-[420px]">
                <LeftOut files={left} withPdf={file !== null} />
              </div>
            )}
          </div>

          <nav aria-label="Choose a tool" className="relative px-5 pb-10 pt-12 sm:px-12">
            <ul className="tiles m-0 list-none p-0">
              {TOOLS.map((t) => {
                const usable = !file || t.takes === 'pdf';
                const inside = (
                  <>
                    <ToolSheet tool={t.id} />
                    <span className="tile-name">{t.name}</span>
                    <span className="tile-note">{usable ? NOTES[t.id] : 'Takes pictures, not PDFs'}</span>
                  </>
                );
                return (
                  <li key={t.id}>
                    {usable ? (
                      <Link to={t.path} className="tile" onClick={() => file && handOff([file])}>
                        {inside}
                      </Link>
                    ) : (
                      <span className="tile tile-off">{inside}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </nav>
        </section>

        <section className="grid gap-x-16 gap-y-10 px-5 py-10 sm:px-12 sm:py-12 lg:grid-cols-2">
          <div id="privacy" className="scroll-mt-6">
            <h2 className="m-0 mb-5 text-[clamp(24px,2.3vw,32px)] leading-[1.15]">Private, and you don’t have to take our word for it</h2>
            <dl className="m-0 border-b border-[#c3cac6]">
              {FACTS.map(([term, fact]) => (
                <div key={term} className="grid gap-x-6 gap-y-0.5 border-t border-[#c3cac6] py-3 sm:grid-cols-[172px_1fr]">
                  <dt className="font-medium">{term}</dt>
                  <dd className="m-0 text-ink-2">{fact}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div id="how-it-works" className="scroll-mt-6">
            <h2 className="m-0 mb-5 text-[clamp(24px,2.3vw,32px)] leading-[1.15]">How it works</h2>
            <ol className="m-0 list-none border-b border-[#c3cac6] p-0">
              {STEPS.map(([title, text], i) => (
                <li key={title} className="grid grid-cols-[28px_1fr] border-t border-[#c3cac6] py-3 sm:grid-cols-[28px_168px_1fr]">
                  <span aria-hidden="true" className="font-semibold tabular-nums text-mat">
                    {i + 1}
                  </span>
                  <h3 className="m-0 text-[15px] font-medium leading-[22px]" style={{ fontStretch: '100%' }}>
                    {title}
                  </h3>
                  <p className="col-start-2 m-0 text-ink-2 sm:col-start-3">{text}</p>
                </li>
              ))}
            </ol>
            <h3 className="m-0 mb-2 mt-6 text-[17px] leading-6">What it won’t do</h3>
            <ul className="m-0 list-disc pl-5 text-ink-2 marker:text-ink-3">
              {LIMITS.map((l) => (
                <li key={l} className="py-0.5">
                  {l}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-x-8 gap-y-1 border-t border-[#c3cac6] px-5 py-3 text-ink-2 sm:px-12">
        <p className="m-0">© {new Date().getFullYear()} IHatePDF. Made by Sarthak, who also hates PDFs.</p>
        <div className="flex flex-wrap items-center gap-x-2">
          <a href="https://github.com/Sarthak-Sahu-1409/ihatepdf" className="btn btn-quiet -ml-4 sm:ml-0">
            Source code
          </a>
          <button type="button" className="btn btn-plain" onClick={() => window.scrollTo({ top: 0 })}>
            <ArrowUp size={18} strokeWidth={1.75} aria-hidden="true" />
            Back to the tools
          </button>
        </div>
      </footer>
    </>
  );
}

// Kept next to the page that uses it, so a renamed tool cannot leave a tile without a note.
if (import.meta.env.DEV) {
  Object.keys(NOTES).forEach((id) => {
    if (!toolById(id)) throw new Error(`Home: no tool called ${id}`);
  });
}
