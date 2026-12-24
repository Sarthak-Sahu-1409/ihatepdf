import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowUp } from 'lucide-react';
import { FilePicker, Notice } from '../components/kit';
import { useFileDrop } from '../hooks/useFileDrop';
import { useKeptFocus } from '../hooks/useKeptFocus';
import { usePageHead } from '../hooks/usePageHead';
import { PickJob } from '../components/home/PickJob';
import { ToolSheet } from '../components/home/ToolSheet';
import { chosenFile, keepChosen } from '../lib/chosen';
import { warmUp } from '../lib/pdfjs';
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
  ['Choose your file', 'A PDF or a photo, from this device. Locked PDFs will ask for their password.'],
  ['Pick what to do with it', 'Each tool does a single job and shows your real pages while you do it.'],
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
      {images ? 'Only the PDF was opened. To put pictures in it, make them a PDF with JPG to PDF, then use Merge.' : 'Use a PDF, JPG, PNG or WebP.'}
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
  const { state } = useLocation();

  useEffect(() => {
    const soon = setTimeout(warmUp, 300);
    return () => clearTimeout(soon);
  }, []);
  const file = chosenFile(state?.chosen);
  const [left, setLeft] = useState({ files: [] }); // what found no place in the last drop, and with which PDF that was
  const root = useRef(null);
  const keptFocus = useKeptFocus(root);

  usePageHead('/');

  const take = (files) => {
    const pdfs = files.filter(isPdf);
    const images = files.filter(isImage);
    // Merge and JPG to PDF name the files they cannot use themselves.
    if (pdfs.length > 1 || (!pdfs.length && images.length)) {
      const path = pdfs.length ? '/merge' : '/jpg-to-pdf';
      handOff(files, path);
      navigate(path);
      return;
    }
    if (pdfs.length) navigate('/', { state: { chosen: keepChosen(pdfs[0]) }, replace: file !== null });
    setLeft({ files: files.filter((f) => f !== pdfs[0]), pdf: pdfs[0] ?? file });
  };
  const { over, dropProps } = useFileDrop(take);
  const leftOut = left.files.length > 0 && left.pdf === file && <LeftOut files={left.files} withPdf={file !== null} />;

  return (
    <>
      <main id="main" ref={root} tabIndex={-1} className="outline-none" {...keptFocus}>
        <section className="hero mat" {...dropProps} aria-label="Start">
          <Mat />
          {file ? (
            <PickJob file={file} over={over} onFiles={take}>
              {leftOut && <div className="mb-4">{leftOut}</div>}
            </PickJob>
          ) : (
            <>
              <div className="relative px-5 pt-16 sm:px-12">
                <div aria-live="polite">
                  {over ? (
                    <h1 className="hero-headline m-0">Let go.</h1>
                  ) : (
                    <>
                      <h1 className="hero-headline m-0">
                        Fix the PDF.
                        <br />
                        Close the tab.
                      </h1>
                      <p className="m-0 mt-6 max-w-[46ch] text-[18px] leading-7 text-mat-text">
                        Eight free PDF tools: merge, split, compress, rotate, sign, watermark and convert. Your files are never uploaded, because there is nowhere to upload them to.
                      </p>
                    </>
                  )}
                </div>
                <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
                  <FilePicker onFiles={take} many className="btn btn-main" data-choose>
                    Choose a PDF
                  </FilePicker>
                  <p className="m-0 hidden text-mat-text sm:block">or drop it anywhere on the mat, or start with a tool</p>
                </div>
                {leftOut && <div className="mt-6 max-w-[420px]">{leftOut}</div>}
              </div>

              <nav aria-label="Choose a tool" className="relative px-5 pb-8 pt-10 sm:px-12">
                <ul className="tiles m-0 list-none p-0">
                  {TOOLS.map((t) => (
                    <li key={t.id}>
                      <Link to={t.path} className="tile">
                        <ToolSheet tool={t.id} />
                        <span className="tile-name">{t.name}</span>
                        <span className="tile-note">{NOTES[t.id]}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            </>
          )}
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
        {/* The year the page was built may not be the year it is read. */}
        <p className="m-0" suppressHydrationWarning>© {new Date().getFullYear()} IHatePDF. Made by Sarthak, who also hates PDFs.</p>
        <button type="button" className="btn btn-plain" onClick={() => window.scrollTo({ top: 0 })}>
          <ArrowUp size={18} strokeWidth={1.75} aria-hidden="true" />
          Back to the tools
        </button>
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
