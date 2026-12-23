import { useEffect, useRef, useState } from 'react';
import { ErrorNotice, FileLine, NextTools, PdfGate, ResultActions, ResultStage, Segments, ToolShell, Working } from '../components/kit';
import { readStampImage } from '../components/jpg-to-pdf/images';
import { ImageControls, PageChoice, TextControls } from '../components/watermark/controls';
import { StampPreview } from '../components/watermark/StampPreview';
import { choosePages, COLORS, textSizes } from '../components/watermark/stamp';
import { placeText, runsOff, stampFontReady } from '../components/watermark/stampText';
import { useShownPage } from '../components/watermark/useShownPage';
import '../components/watermark/watermark.css';
import { stampLine } from '../engine/stampLine';
import { usePageSizes } from '../hooks/usePageSizes';
import { usePdf } from '../hooks/usePdf';
import { useEngine } from '../hooks/useEngine';
import { baseName, formatBytes, plural } from '../lib/files';
import { explain } from '../lib/messages';

const TEXT = { value: 'Confidential', color: COLORS[0].value, size: null, strength: 25, angle: 45 };
const IMAGE = { picture: null, reading: false, problem: null, scale: 40, strength: 30, angle: 0 };

export default function WatermarkPDF() {
  const pdf = usePdf();
  const engine = useEngine();
  const [kind, setKind] = useState('text');
  const [text, setText] = useState(TEXT);
  const [image, setImage] = useState(IMAGE);
  const [which, setWhich] = useState('all');
  const [range, setRange] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [, setFontReady] = useState(false); // measure again once the stamp's font is there
  const shown = useShownPage(pdf.doc, page);
  const pageSizes = usePageSizes(pdf.doc);

  useEffect(() => {
    stampFontReady().then(() => setFontReady(true));
  }, []);

  const pictureUrl = image.picture?.url;
  useEffect(() => () => pictureUrl && URL.revokeObjectURL(pictureUrl), [pictureUrl]);

  const pick = useRef(0); // a newer image wins over a slower, older one
  const pickImage = async (file) => {
    const mine = ++pick.current;
    setImage((i) => ({ ...i, reading: true, problem: null }));
    try {
      const picture = await readStampImage(file);
      if (mine === pick.current) setImage((i) => ({ ...i, reading: false, picture }));
      else URL.revokeObjectURL(picture.url);
    } catch (e) {
      if (mine === pick.current) setImage((i) => ({ ...i, reading: false, problem: explain(e) }));
    }
  };

  const { pages, problem, note, ask } = choosePages(which, range, pdf.pageCount);
  const line = stampLine(text.value);
  const sizes = textSizes(shown?.base ?? 595);
  const size = text.size ?? sizes.start;

  let mark = null;
  if (shown && kind === 'text' && line) {
    mark = { kind, text: line, size, color: text.color, angle: text.angle, opacity: text.strength / 100, place: placeText(line, size) };
  } else if (shown && kind === 'image' && image.picture) {
    const width = (shown.width * image.scale) / 100;
    mark = { kind, url: image.picture.url, width, height: width / image.picture.ratio, angle: image.angle, opacity: image.strength / 100 };
  }
  const isCut = (p) => {
    const width = (p.width * image.scale) / 100;
    return runsOff(mark.place ?? { width, height: width / image.picture.ratio }, mark.angle, p);
  };
  const stamped = new Set(pages);
  // The page on the mat first, then any other: pages in one PDF can differ in size.
  const cut = mark && [shown, ...pageSizes].find((p) => stamped.has(p.number) && isCut(p));
  const sizeNote = cut ? `The edges run off page ${cut.number}. Make it smaller to show all of it.` : null;

  const missing = ask ?? (mark ? null : kind === 'text' ? 'Type the text to stamp' : 'Choose an image to stamp');

  const startOver = () => {
    pdf.close();
    setPage(1);
    setWhich('all');
    setRange('');
    setText((t) => ({ ...t, size: null })); // the next file may have pages of another size
    setResult(null);
    setError(null);
  };

  const save = async () => {
    setError(null);
    const drawing =
      kind === 'text' ? { kind, text: line, size, color: text.color } : { kind, image: image.picture.bytes, scale: image.scale / 100 };
    try {
      const done = await engine.run('watermark', {
        bytes: pdf.read(),
        password: pdf.password,
        pages: pages.map((p) => p - 1),
        opacity: mark.opacity,
        angle: mark.angle,
        ...drawing,
      });
      if (done) setResult([{ name: `${baseName(pdf.file.name)}-watermarked.pdf`, blob: new Blob([done.bytes], { type: 'application/pdf' }) }]);
    } catch (e) {
      setError(explain(e));
    }
  };

  if (result) {
    return (
      <ToolShell
        tool="watermark"
        panel={<NextTools current="watermark" files={result} />}
        action={<ResultActions files={result} onBack={() => setResult(null)} onReset={startOver} resetLabel="Watermark another" />}
      >
        <ResultStage title={`${plural(pages.length, 'page')} stamped`} detail={`${plural(pdf.pageCount, 'page')} in total, ${formatBytes(result[0].blob.size)}`} files={result} page={pages[0]} />
      </ToolShell>
    );
  }

  const ready = pdf.status === 'ready';
  return (
    <ToolShell
      tool="watermark"
      stageProps={ready ? { className: 'tool-stage mat stamp-stage' } : undefined}
      panel={
        ready && (
          <>
            <FileLine file={pdf.file} others={pdf.others} pageCount={pdf.pageCount} onRemove={startOver} disabled={engine.running} />
            <ErrorNotice error={error} />
            <PageChoice which={which} onWhich={setWhich} range={range} onRange={setRange} problem={problem} note={note} disabled={engine.running} />
            <Segments
              legend="Stamp with"
              hideLegend
              value={kind}
              onChange={setKind}
              disabled={engine.running}
              options={[
                { value: 'text', name: 'Text' },
                { value: 'image', name: 'Image' },
              ]}
            />
            {kind === 'text' ? (
              <TextControls text={text} onChange={setText} size={size} maxSize={sizes.max} sizeNote={sizeNote} disabled={engine.running} />
            ) : (
              <ImageControls
                image={image}
                onChange={setImage}
                onPick={pickImage}
                onRemove={() => setImage((i) => ({ ...i, picture: null }))}
                sizeNote={sizeNote}
                disabled={engine.running}
              />
            )}
          </>
        )
      }
      action={
        ready &&
        (engine.running ? (
          <Working label={`Stamping ${plural(pages.length, 'page')}`} progress={engine.progress} onCancel={engine.cancel} />
        ) : (
          <button type="button" className="btn btn-main w-full" onClick={save} disabled={Boolean(missing) || !shown}>
            {missing ?? `Stamp ${plural(pages.length, 'page')}`}
          </button>
        ))
      }
    >
      <PdfGate pdf={pdf}>{shown && <StampPreview page={page} shown={shown} mark={mark} pageCount={pdf.pageCount} targets={pages} onShow={setPage} />}</PdfGate>
    </ToolShell>
  );
}
