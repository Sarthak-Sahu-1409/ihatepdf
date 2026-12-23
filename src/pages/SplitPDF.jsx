import { useEffect, useState } from 'react';
import { ErrorNotice, FileLine, NextTools, Notice, Options, PageSheet, PdfGate, ResultActions, ResultStage, SheetGrid, ToolShell, Working } from '../components/kit';
import { PagePicker } from '../components/split/PagePicker';
import { PartsOnMat } from '../components/split/PartsOnMat';
import { RangeField } from '../components/split/RangeField';
import { Reveal } from '../components/split/Reveal';
import { inOrder, nameFor, ordinal, pagesAre, tally, tick } from '../components/split/plan';
import { usePdf } from '../hooks/usePdf';
import { useEngine } from '../hooks/useEngine';
import { baseName, formatBytes, plural, uniqueNames } from '../lib/files';
import { explain } from '../lib/messages';
import { formatPages, parsePages } from '../lib/pageRanges';
import { extrasOf } from '../lib/pdfjs';

/** What each way of splitting makes, and what it is called while it happens. */
const WAYS = {
  take: {
    idle: 'Pick pages to take out',
    button: (groups) => `Take out ${plural(groups[0].length, 'page')}`,
    busy: (groups) => `Taking out ${plural(groups[0].length, 'page')}`,
    done: (groups) => `${plural(groups[0].length, 'page')} taken out`,
  },
  cut: {
    idle: 'Type the parts you want',
    button: (groups) => (groups.length === 1 ? 'Cut out 1 part' : `Cut into ${groups.length} parts`),
    busy: (groups) => `Cutting ${plural(groups.length, 'part')}`,
    done: (groups) => (groups.length === 1 ? '1 part cut out' : `Cut into ${groups.length} parts`),
  },
  single: {
    button: (groups) => `Save ${groups.length} single pages`,
    busy: (groups) => `Saving ${groups.length} single pages`,
    done: (groups) => `${groups.length} single pages`,
  },
};

export default function SplitPDF() {
  const pdf = usePdf();
  const engine = useEngine();
  const [way, setWay] = useState('take');
  const [takeText, setTakeText] = useState('');
  const [cutText, setCutText] = useState('');
  const [result, setResult] = useState(null); // { files, title }
  const [error, setError] = useState(null);

  const [extras, setExtras] = useState(null); // { doc, fields, bookmarks }

  const { doc, pageCount } = pdf;
  const loses = extras?.doc === doc ? extras : null;

  useEffect(() => {
    if (!doc) return;
    let gone = false;
    extrasOf(doc).then((found) => !gone && setExtras({ doc, ...found }));
    return () => {
      gone = true;
    };
  }, [doc]);

  const base = pdf.file ? baseName(pdf.file.name) : '';
  const all = Array.from({ length: pageCount }, (_, i) => i + 1);

  const take = parsePages(takeText, pageCount);
  const takeTally = tally(take.groups, pageCount);
  const ownOrder = !inOrder(take.pages);
  const picked = new Set(take.pages);

  const cut = parsePages(cutText, pageCount);
  const cutTally = tally(cut.groups, pageCount);

  const groups = {
    take: take.pages.length ? [take.pages] : [],
    cut: cut.groups,
    single: all.map((page) => [page]),
  }[way];
  const badText = (way === 'take' && take.error) || (way === 'cut' && cut.error);
  const onePage = pageCount === 1;

  const pick = (pages, on) => {
    if (!engine.running) setTakeText((text) => tick(text, pageCount, pages, on));
  };

  const startOver = () => {
    pdf.close();
    setTakeText('');
    setCutText('');
    setResult(null);
    setError(null);
  };

  const save = async () => {
    setError(null);
    try {
      const done = await engine.run('split', { bytes: pdf.read(), password: pdf.password, groups: groups.map((pages) => pages.map((p) => p - 1)) });
      if (!done) return;
      const names = uniqueNames(groups.map((pages) => nameFor(base, pages)));
      setResult({
        title: WAYS[way].done(groups),
        files: done.parts.map((bytes, i) => ({ name: names[i], blob: new Blob([bytes], { type: 'application/pdf' }) })),
      });
    } catch (e) {
      setError(explain(e));
    }
  };

  if (result) {
    const { files, title } = result;
    const size = formatBytes(files.reduce((sum, f) => sum + f.blob.size, 0));
    return (
      <ToolShell
        tool="split"
        panel={<NextTools current="split" files={files} />}
        action={
          <ResultActions
            files={files}
            zipName={`${base}-${way === 'single' ? 'pages' : 'parts'}.zip`}
            onBack={() => setResult(null)}
            onReset={startOver}
            resetLabel="Split another"
          />
        }
      >
        <ResultStage title={title} detail={files.length === 1 ? `One new PDF, ${size}` : `${plural(files.length, 'PDF')}, ${size} in total`} files={files} />
      </ToolShell>
    );
  }

  const ready = pdf.status === 'ready';
  return (
    <ToolShell
      tool="split"
      long={ready && pageCount > 6}
      panel={
        ready && (
          <>
            <FileLine file={pdf.file} others={pdf.others} pageCount={pageCount} onRemove={startOver} disabled={engine.running} />
            {error && (
              <Reveal>
                <ErrorNotice error={error} />
              </Reveal>
            )}
            {onePage ? (
              <Notice title="This PDF has only one page">There is nothing to split. Remove it to choose another file.</Notice>
            ) : (
              <div className="flex flex-col gap-6">
                <Options
                  legend="How to split it"
                  value={way}
                  onChange={setWay}
                  disabled={engine.running}
                  options={[
                    { value: 'take', name: 'Take pages out', note: 'The pages you pick, together in one new PDF' },
                    { value: 'cut', name: 'Cut into parts', note: 'One PDF for each range you type' },
                    { value: 'single', name: 'Every page on its own', note: `${pageCount} PDFs with one page each` },
                  ]}
                />
                {way === 'take' && (
                  <div>
                    <RangeField
                      key="take"
                      label="Pages to take out"
                      hint="Press pages on the mat, or type them, such as 1-3, 8."
                      value={takeText}
                      onChange={setTakeText}
                      error={take.error}
                      disabled={engine.running}
                    />
                    <div className="mt-2 flex items-center">
                      <button type="button" className="btn btn-quiet -ml-4" onClick={() => setTakeText(formatPages(all))} disabled={engine.running}>
                        All
                      </button>
                      <button type="button" className="btn btn-quiet" onClick={() => setTakeText('')} disabled={engine.running}>
                        None
                      </button>
                      <p className="m-0 ml-auto tabular-nums text-ink-2" role="status">
                        {picked.size} of {pageCount} picked
                      </p>
                    </div>
                    {ownOrder && <p className="field-hint">The new PDF follows the order you typed, not the order on the mat.</p>}
                    {takeTally.repeated.length > 0 && (
                      <p className="field-hint">{pagesAre(takeTally.repeated)} listed more than once, but will go in only once.</p>
                    )}
                    <p className="field-hint pointer-coarse:hidden">Hold Shift and click to pick a run of pages.</p>
                  </div>
                )}
                {way === 'cut' && (
                  <div>
                    <RangeField
                      key="cut"
                      label="Pages in each part"
                      hint={`Put a comma between parts: ${formatPages(all.slice(0, Math.min(2, pageCount - 1)))}, ${formatPages(all.slice(Math.min(2, pageCount - 1)))} makes two PDFs.`}
                      value={cutText}
                      onChange={setCutText}
                      error={cut.error}
                      disabled={engine.running}
                    />
                    {cut.groups.length > 0 && cutTally.repeated.length > 0 && (
                      <p className="field-hint">{pagesAre(cutTally.repeated)} in more than one part.</p>
                    )}
                    {cut.groups.length > 0 && cutTally.unused.length > 0 && (
                      <p className="field-hint">{pagesAre(cutTally.unused)} not in any part, so left out.</p>
                    )}
                  </div>
                )}
                {(loses?.fields || loses?.bookmarks) && (
                  <div>
                    {loses.fields && <p className="field-hint m-0">Fillable fields are not carried over. What was typed stays, but can no longer be edited.</p>}
                    {loses.bookmarks && <p className="field-hint m-0">Bookmarks are not carried over.</p>}
                  </div>
                )}
              </div>
            )}
          </>
        )
      }
      action={
        ready &&
        (engine.running ? (
          <Working label={WAYS[way].busy(groups)} progress={engine.progress} onCancel={engine.cancel} />
        ) : (
          <button type="button" className="btn btn-main w-full" onClick={save} disabled={onePage || !!badText || groups.length === 0}>
            {onePage ? 'Nothing to split' : badText ? 'Check the page numbers' : groups.length ? WAYS[way].button(groups) : WAYS[way].idle}
          </button>
        ))
      }
    >
      <PdfGate pdf={pdf}>
        {way === 'take' && !onePage && (
          <PagePicker
            doc={doc}
            pageCount={pageCount}
            picked={picked}
            onPick={pick}
            label="Pages"
            captionOf={ownOrder ? (page) => (picked.has(page) ? `${page}, goes ${ordinal(take.pages.indexOf(page) + 1)}` : page) : undefined}
          />
        )}
        {way === 'cut' && !onePage && <PartsOnMat doc={doc} groups={cut.groups} unused={cutTally.unused} base={base} />}
        {(way === 'single' || onePage) && (
          <SheetGrid label="Pages">
            {all.map((page) => (
              <li key={page}>
                <PageSheet doc={doc} pageNumber={page} />
              </li>
            ))}
          </SheetGrid>
        )}
      </PdfGate>
    </ToolShell>
  );
}
