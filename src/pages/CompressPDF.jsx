import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ErrorNotice, FileLine, NextTools, Notice, Options, PageSheet, PdfGate, ResultActions, ToolShell, Working } from '../components/kit';
import { NotSmaller, SmallerResult } from '../components/compress/CompressResult';
import { usePageSize } from '../hooks/usePageSize';
import { usePdf } from '../hooks/usePdf';
import { useEngine } from '../hooks/useEngine';
import { baseName, formatBytes, saveBlob } from '../lib/files';
import { explain } from '../lib/messages';

const LEVELS = [
  { value: 'light', name: 'Light', note: 'Photos still print well.' },
  { value: 'balanced', name: 'Balanced', note: 'Photos look good on a screen, a little soft in print.' },
  { value: 'max', name: 'Smallest', note: 'For email. Photos look soft in print and up close.' },
];
const WORTH_IT = 5; // percent. Below this a smaller copy is still on offer, but not presented as a success
const nameOf = (level) => LEVELS.find((l) => l.value === level).name;

/** The whole document as one pile, first page on top. */
function Pile({ doc, pageCount }) {
  const size = usePageSize(doc);
  const ratio = size ? size.width / size.height : 1 / 1.414;
  return (
    <div className="grid min-h-full place-items-center">
      <div className="relative w-[min(100%,480px,calc(var(--ratio)*46dvh))] min-[900px]:w-[min(100%,560px,calc(var(--ratio)*66dvh))]" style={{ '--ratio': ratio }}>
        {[8, 4].slice(pageCount > 2 ? 0 : pageCount > 1 ? 1 : 2).map((offset) => (
          <span key={offset} aria-hidden="true" className="sheet absolute inset-x-0 top-0" style={{ aspectRatio: ratio, transform: `translate(${offset}px, ${offset}px)` }} />
        ))}
        <PageSheet doc={doc} pageNumber={1} width={480}>
          <span className="mt-2">{pageCount > 1 ? `Page 1 of ${pageCount}` : '1 page'}</span>
        </PageSheet>
      </div>
    </div>
  );
}

export default function CompressPDF() {
  const pdf = usePdf();
  const engine = useEngine();
  const [level, setLevel] = useState('balanced');
  const [results, setResults] = useState({}); // level → what came out, so going back to a level is instant
  const [showing, setShowing] = useState(false);
  const [error, setError] = useState(null);

  // Another level starts from the step of the last result. If nothing comes of it, that step has to go.
  const navigate = useNavigate();
  const { state } = useLocation();
  const step = useRef(null);
  useEffect(() => {
    step.current = state?.result;
  }, [state]);
  const leaveStep = () => step.current && navigate(-1);

  const startOver = () => {
    engine.cancel();
    pdf.close();
    setResults({});
    setShowing(false);
    setError(null);
  };

  const compress = async (wanted) => {
    setError(null);
    setLevel(wanted);
    if (results[wanted]) {
      setShowing(true);
      return;
    }
    setShowing(false);
    try {
      const { bytes, ...facts } = (await engine.run('compress', { bytes: pdf.read(), password: pdf.password, level: wanted })) ?? {};
      if (!bytes) {
        leaveStep();
        return;
      }
      const smaller = !facts.unchanged && facts.after < facts.before;
      const percent = smaller ? Math.floor((1 - facts.after / facts.before) * 100) : 0; // rounded down, so it never claims more than was saved
      const blob = smaller ? new Blob([bytes], { type: 'application/pdf' }) : null;
      setResults((r) => ({ ...r, [wanted]: { ...facts, percent, blob, worthIt: facts.imagesFound > 0 && percent >= WORTH_IT } }));
      setShowing(true);
    } catch (e) {
      setError(explain(e));
      leaveStep();
    }
  };

  const result = showing ? results[level] : null;
  if (result) {
    const files = result.blob && [{ name: `${baseName(pdf.file.name)}-compressed.pdf`, blob: result.blob }];
    // With no pictures it can shrink, every level comes to the same thing.
    const others = result.imagesFound === result.imagesSkipped ? [] : LEVELS.filter((l) => l.value !== level);
    const stronger = LEVELS.slice(LEVELS.findIndex((l) => l.value === level) + 1).find((l) => others.includes(l) && results[l.value]?.worthIt !== false);
    const Stage = result.worthIt ? SmallerResult : NotSmaller;

    return (
      <ToolShell
        tool="compress"
        panel={
          <>
            {files && pdf.password && <Notice kind="warn" title="The smaller copy opens without a password" />}
            {others.length > 0 && (
              <div>
                <h2 className="m-0 mb-2 text-[15px] leading-6" style={{ fontStretch: '100%' }}>
                  Try another level
                </h2>
                <ul className="m-0 list-none p-0">
                  {others.map((l) => (
                    <li key={l.value} className="border-t border-line last:border-b">
                      <button type="button" className="group flex min-h-12 w-full items-center justify-between gap-4 py-2 text-left" onClick={() => compress(l.value)}>
                        <span>
                          <span className="option-name group-hover:underline group-hover:underline-offset-4">{l.name}</span>
                          <span className="option-note">{l.note}</span>
                        </span>
                        {results[l.value] && <span className="flex-none tabular-nums text-ink-2">{formatBytes(results[l.value].after)}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {result.worthIt ? <NextTools current="compress" files={files} /> : <p className="m-0 text-ink-2">Your original has not been changed.</p>}
          </>
        }
        action={
          result.worthIt ? (
            <ResultActions files={files} onBack={() => setShowing(false)} onReset={startOver} resetLabel="Another PDF" />
          ) : (
            <ResultActions files={files ?? []} onBack={() => setShowing(false)} onReset={startOver} resetLabel={stronger ? 'Another PDF' : null}>
              {({ reset }) => (
                <>
                  <button type="button" className="btn btn-main w-full" onClick={stronger ? () => compress(stronger.value) : reset}>
                    {stronger ? `Try ${stronger.name}` : 'Choose another PDF'}
                  </button>
                  {files && (
                    <button type="button" className="btn btn-plain w-full" onClick={() => saveBlob(files[0].blob, files[0].name)}>
                      Download it anyway
                    </button>
                  )}
                </>
              )}
            </ResultActions>
          )
        }
      >
        <Stage key={level} pdf={pdf} result={result} levelName={nameOf(level)} />
      </ToolShell>
    );
  }

  const ready = pdf.status === 'ready';
  return (
    <ToolShell
      tool="compress"
      panel={
        ready && (
          <>
            <FileLine file={pdf.file} others={pdf.others} pageCount={pdf.pageCount} onRemove={startOver} disabled={engine.running} />
            <ErrorNotice error={error} />
            <div>
              <Options legend="Level" value={level} onChange={setLevel} options={LEVELS} disabled={engine.running} />
              <p className="field-hint">Only pictures lose detail. Text stays sharp, unless the page is a scan: then the text is part of a picture too.</p>
            </div>
          </>
        )
      }
      action={
        ready &&
        (engine.running ? (
          <Working label="Compressing" progress={engine.progress} onCancel={engine.cancel} />
        ) : (
          <button type="button" className="btn btn-main w-full" onClick={() => compress(level)}>
            Compress this PDF
          </button>
        ))
      }
    >
      <PdfGate pdf={pdf}>
        <Pile doc={pdf.doc} pageCount={pdf.pageCount} />
      </PdfGate>
    </ToolShell>
  );
}
