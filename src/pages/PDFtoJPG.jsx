import { useEffect, useState } from 'react';
import { ErrorNotice, Field, FileLine, NextTools, Options, PageSheet, PdfGate, ResultActions, ResultStage, SheetGrid, ToolShell, Working } from '../components/kit';
import { usePageSize } from '../hooks/usePageSize';
import { JpgResults } from '../components/pdf-to-jpg/JpgResults';
import { togglePage } from '../components/pdf-to-jpg/pageSelection';
import { outputSize, releaseImages } from '../components/pdf-to-jpg/toJpg';
import { usePagesToJpg } from '../components/pdf-to-jpg/usePagesToJpg';
import { usePdf } from '../hooks/usePdf';
import { baseName, formatBytes, plural } from '../lib/files';
import { explain } from '../lib/messages';
import { parsePages } from '../lib/pageRanges';

const SIZES = [
  { dpi: 96, name: 'Screen' },
  { dpi: 150, name: 'Good' },
  { dpi: 300, name: 'Print' },
];

const pixels = ({ width, height }) => `${width.toLocaleString()} × ${height.toLocaleString()} px`;

function sizeNote(pageSize, dpi, pageCount) {
  if (!pageSize) return undefined;
  const out = outputSize(pageSize, dpi);
  const which = pageCount > 1 ? 'Page 1 becomes' : 'Becomes';
  return `${which} ${pixels(out)}${out.reduced ? ', the most this browser can draw' : ''}`;
}

export default function PDFtoJPG() {
  const pdf = usePdf();
  const converter = usePagesToJpg();
  const firstPage = usePageSize(pdf.doc);
  const [dpi, setDpi] = useState(150);
  const [typed, setTyped] = useState(''); // the only record of which pages are chosen, so the mat and the box cannot disagree
  const [images, setImages] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => () => images && releaseImages(images), [images]);

  const pages = Array.from({ length: pdf.pageCount }, (_, i) => i + 1);
  const choice = parsePages(typed, pdf.pageCount);
  const everything = typed.trim() === '';
  const chosen = new Set(choice.pages);
  const targets = everything ? pages : pages.filter((p) => chosen.has(p));

  const startOver = () => {
    converter.cancel();
    pdf.close();
    setTyped('');
    setImages(null);
    setError(null);
  };

  const convert = async () => {
    setError(null);
    try {
      const made = await converter.run(pdf.doc, targets, { dpi, baseName: baseName(pdf.file.name) });
      if (made) setImages(made);
    } catch (e) {
      setError(explain(e));
    }
  };

  if (images) {
    const total = images.reduce((sum, image) => sum + image.blob.size, 0);
    return (
      <ToolShell
        tool="pdf-to-jpg"
        panel={<NextTools current="pdf-to-jpg" files={images} />}
        action={
          <ResultActions
            files={images}
            zipName={`${baseName(pdf.file.name)}-jpg.zip`}
            onBack={() => setImages(null)}
            onReset={startOver}
            resetLabel="Convert another"
          />
        }
      >
        <ResultStage
          title={`${plural(images.length, 'JPG')} made`}
          detail={images.length === 1 ? `${pixels(images[0])}, ${formatBytes(total)}` : `${dpi} dpi, ${formatBytes(total)} in total`}
        >
          <JpgResults images={images} dpi={dpi} />
        </ResultStage>
      </ToolShell>
    );
  }

  const ready = pdf.status === 'ready';
  const many = pages.length > 1;
  const blocked = choice.error ? 'Correct the page numbers to continue' : targets.length === 0 ? 'Choose a page to continue' : null;

  return (
    <ToolShell
      tool="pdf-to-jpg"
      // On a phone the settings come after the mat, so a long document scrolls inside it instead of pushing them away.
      long={ready && pages.length > 6}
      panel={
        ready && (
          <>
            <FileLine file={pdf.file} others={pdf.others} pageCount={pdf.pageCount} onRemove={startOver} />
            <ErrorNotice error={error} />
            <Options
              legend="Size"
              value={dpi}
              onChange={setDpi}
              disabled={converter.running}
              options={SIZES.map((s) => ({ value: s.dpi, name: `${s.name}, ${s.dpi} dpi`, note: sizeNote(firstPage, s.dpi, pages.length) }))}
            />
            {many && (
              <div>
                <Field label="Pages" error={choice.error} hint={`Type numbers such as ${pages.length > 3 ? '1-3, ' : ''}${pages.length}, or tick pages on the mat.`}>
                  {(field) => (
                    <input
                      {...field}
                      type="text"
                      className="input placeholder:text-ink-3"
                      placeholder={`All ${pages.length} pages`}
                      autoComplete="off"
                      spellCheck="false"
                      value={typed}
                      disabled={converter.running}
                      onChange={(e) => setTyped(e.target.value)}
                    />
                  )}
                </Field>
                <div className={everything ? undefined : 'mt-1 flex min-h-11 items-center justify-between gap-2'}>
                  <p className="m-0 text-ink-2" role="status">
                    {!everything && `${targets.length} of ${plural(pages.length, 'page')} chosen`}
                  </p>
                  {!everything && (
                    <button type="button" className="btn btn-quiet -mr-4" onClick={() => setTyped('')} disabled={converter.running}>
                      Use all pages
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        )
      }
      action={
        ready &&
        (converter.running ? (
          <Working label={`Making ${plural(targets.length, 'JPG')}`} progress={converter.progress} onCancel={converter.cancel} />
        ) : (
          <button type="button" className="btn btn-main w-full" onClick={convert} disabled={blocked !== null}>
            {blocked ?? `Make ${plural(targets.length, 'JPG')}`}
          </button>
        ))
      }
    >
      <PdfGate pdf={pdf}>
        {many ? (
          // inert, not "no onToggle": that would swap the element and draw every page again.
          <div inert={converter.running}>
            <SheetGrid label="Pages">
              {pages.map((p) => (
                <li key={p}>
                  <PageSheet
                    doc={pdf.doc}
                    pageNumber={p}
                    selected={chosen.has(p)}
                    dimmed={!everything && !chosen.has(p)}
                    onToggle={() => setTyped((text) => togglePage(text, p, pdf.pageCount))}
                    label={`Select page ${p}`}
                  />
                </li>
              ))}
            </SheetGrid>
          </div>
        ) : (
          <div className="grid min-h-full place-items-center">
            <div className="w-full max-w-[400px]">
              <PageSheet doc={pdf.doc} pageNumber={1} width={400} />
            </div>
          </div>
        )}
      </PdfGate>
    </ToolShell>
  );
}
