import { useState } from 'react';
import { RotateCcw, RotateCw } from 'lucide-react';
import { ErrorNotice, FileLine, NextTools, PageSheet, PdfGate, ResultActions, ResultStage, SheetGrid, ToolShell, Working } from '../components/kit';
import { usePdf } from '../hooks/usePdf';
import { useEngine } from '../hooks/useEngine';
import { baseName, formatBytes, plural } from '../lib/files';
import { explain } from '../lib/messages';

const NONE = new Set();
const isTurned = (degrees) => degrees % 360 !== 0;

export default function RotatePDF() {
  const pdf = usePdf();
  const engine = useEngine();
  const [turns, setTurns] = useState({}); // page number → total degrees; not wrapped at 360, so a sheet always spins the way you pressed
  const [selected, setSelected] = useState(NONE);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [said, setSaid] = useState('');

  const pages = Array.from({ length: pdf.pageCount }, (_, i) => i + 1);
  const turned = pages.filter((p) => isTurned(turns[p] ?? 0));
  const targets = selected.size ? [...selected] : pages;

  const turn = (list, by) => {
    setTurns((t) => ({ ...t, ...Object.fromEntries(list.map((p) => [p, (t[p] ?? 0) + by])) }));
    const now = ((((turns[list[0]] ?? 0) + by) % 360) + 360) % 360;
    if (list.length === 1) setSaid(`Page ${list[0]} is ${now ? `turned ${now} degrees` : 'back as it was'}`);
    else setSaid((before) => `${plural(list.length, 'page')} turned ${by < 0 ? 'left' : 'right'}${before.endsWith('.') ? '' : '.'}`); // different each time, or it is read out only once
  };

  const undoAll = () => {
    setTurns({});
    setSaid('All pages are back as they were');
  };

  const toggle = (p) => {
    setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(p)) next.add(p);
      return next;
    });
  };

  const startOver = () => {
    pdf.close();
    setTurns({});
    setSelected(NONE);
    setResult(null);
    setError(null);
  };

  const save = async () => {
    setError(null);
    try {
      const rotations = Object.fromEntries(turned.map((p) => [p - 1, turns[p]]));
      const done = await engine.run('rotate', { bytes: pdf.read(), password: pdf.password, rotations });
      if (done) setResult([{ name: `${baseName(pdf.file.name)}-rotated.pdf`, blob: new Blob([done.bytes], { type: 'application/pdf' }) }]);
    } catch (e) {
      setError(explain(e));
    }
  };

  if (result) {
    return (
      <ToolShell
        tool="rotate"
        panel={<NextTools current="rotate" files={result} />}
        action={<ResultActions files={result} onBack={() => setResult(null)} onReset={startOver} resetLabel="Rotate another" />}
      >
        <ResultStage title={`${plural(turned.length, 'page')} turned`} detail={`${plural(pdf.pageCount, 'page')} in total, ${formatBytes(result[0].blob.size)}`} files={result} page={turned[0]} />
      </ToolShell>
    );
  }

  const ready = pdf.status === 'ready';
  return (
    <ToolShell
      tool="rotate"
      long={ready && pages.length > 6}
      panel={
        ready && (
          <>
            <FileLine file={pdf.file} others={pdf.others} pageCount={pdf.pageCount} onRemove={startOver} disabled={engine.running} />
            <ErrorNotice error={error} />
            <div>
              <h2 className="m-0 text-[15px] leading-6" style={{ fontStretch: '100%' }}>
                {selected.size ? `Turn ${plural(selected.size, 'selected page')}` : `Turn ${pages.length === 1 ? 'the page' : `all ${pages.length} pages`}`}
              </h2>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button type="button" className="btn btn-plain" onClick={() => turn(targets, -90)} disabled={engine.running}>
                  <RotateCcw size={18} strokeWidth={1.75} aria-hidden="true" />
                  Left
                </button>
                <button type="button" className="btn btn-plain" onClick={() => turn(targets, 90)} disabled={engine.running}>
                  <RotateCw size={18} strokeWidth={1.75} aria-hidden="true" />
                  Right
                </button>
              </div>
              <p className="field-hint">{pages.length > 1 ? 'Select pages on the mat to turn only those.' : 'Turn it until it reads the right way up.'}</p>
            </div>
            {(selected.size > 0 || turned.length > 0) && (
              <div className="flex flex-wrap gap-x-2">
                {selected.size > 0 && (
                  <button type="button" className="btn btn-quiet -ml-4" onClick={() => setSelected(NONE)} disabled={engine.running}>
                    Clear selection
                  </button>
                )}
                {turned.length > 0 && (
                  <button type="button" className={`btn btn-quiet ${selected.size ? '' : '-ml-4'}`} onClick={undoAll} disabled={engine.running}>
                    Undo all turns
                  </button>
                )}
              </div>
            )}
          </>
        )
      }
      action={
        ready &&
        (engine.running ? (
          <Working label={`Turning ${plural(turned.length, 'page')}`} progress={engine.progress} onCancel={engine.cancel} />
        ) : (
          <button type="button" className="btn btn-main w-full" onClick={save} disabled={turned.length === 0}>
            {turned.length ? `Save ${plural(turned.length, 'turned page')}` : 'Turn a page to continue'}
          </button>
        ))
      }
    >
      <p className="sr-only" role="status">
        {said}
      </p>
      <PdfGate pdf={pdf}>
        <div inert={engine.running}>
          <SheetGrid label="Pages">
            {pages.map((p) => (
              <li key={p}>
                <PageSheet
                  doc={pdf.doc}
                  pageNumber={p}
                  turn={turns[p] ?? 0}
                  selected={selected.has(p)}
                  onToggle={pages.length > 1 ? () => toggle(p) : undefined}
                  label={`Select page ${p}`}
                >
                  <button type="button" className="btn btn-icon hover:bg-mat-deep" aria-label={`Turn page ${p} left`} onClick={() => turn([p], -90)}>
                    <RotateCcw size={18} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                  <span className="min-w-5 text-center">{p}</span>
                  <button type="button" className="btn btn-icon hover:bg-mat-deep" aria-label={`Turn page ${p} right`} onClick={() => turn([p], 90)}>
                    <RotateCw size={18} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </PageSheet>
              </li>
            ))}
          </SheetGrid>
        </div>
      </PdfGate>
    </ToolShell>
  );
}
