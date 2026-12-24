import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorNotice, FileLine, LeaveDialog, NextTools, PdfGate, ResultActions, ResultStage, ToolShell, Working } from '../components/kit';
import { firstSpot, pageSize, sameSpot, scaled } from '../components/sign/geometry';
import { PagePager } from '../components/sign/PagePager';
import { PageStrip } from '../components/sign/PageStrip';
import { PlacementList } from '../components/sign/PlacementList';
import { PlacementTools } from '../components/sign/PlacementTools';
import { SignatureMaker } from '../components/sign/SignatureMaker';
import { SigningPage } from '../components/sign/SigningPage';
import { useDraft } from '../components/sign/useDraft';
import { usePdf } from '../hooks/usePdf';
import { barHeight } from '../lib/bar';
import { useEngine } from '../hooks/useEngine';
import { useLeaveGuard } from '../hooks/useLeaveGuard';
import { baseName, formatBytes, plural } from '../lib/files';
import { explain } from '../lib/messages';
import '../components/sign/sign.css';

const TO_START = { draw: 'Draw a signature to continue', type: 'Type your name to continue', photo: 'Choose a photo to continue' };

let count = 0;
const nextId = () => ++count;

/** The page being shown and its size. Keeps the last page until the next one has been measured. */
function usePageView(doc, page) {
  const [view, setView] = useState(null);
  useEffect(() => {
    if (!doc) return undefined;
    let gone = false;
    pageSize(doc, page)
      .catch(() => ({ page, width: 595, height: 842 }))
      .then((size) => !gone && setView({ doc, ...size }));
    return () => {
      gone = true;
    };
  }, [doc, page]);
  return view?.doc === doc ? view : null;
}

function scrollTo(element) {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  element?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
}

export default function SignPDF() {
  const pdf = usePdf();
  const engine = useEngine();
  const draft = useDraft();
  const [page, setPage] = useState(1);
  const [signatures, setSignatures] = useState({}); // id → { from, bytes, url, ratio, spread }; one per distinct signature, shared by its placements
  const [placements, setPlacements] = useState([]); // [{ id, order, page, signature, x, y, w, h, opacity, group }]
  const [selectedId, setSelectedId] = useState(null);
  const [focusId, setFocusId] = useState(null);
  const [copying, setCopying] = useState(false);
  const [said, setSaid] = useState('');
  const [result, setResult] = useState(null);
  const [downloaded, setDownloaded] = useState(null); // the placements in the last file that was downloaded
  const [error, setError] = useState(null);
  const view = usePageView(pdf.doc, page);
  const stage = useRef(null);
  const sheet = useRef(null);
  const maker = useRef(null);
  const notice = useRef(null);
  const placing = useRef(false);
  const urls = useRef([]);

  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);

  // On phones the panel starts below the page, so an error there would go unseen.
  useEffect(() => {
    if (error) notice.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  const guard = useLeaveGuard(placements.length > 0 && placements !== downloaded);

  const selected = placements.find((p) => p.id === selectedId) ?? null;
  const here = view ? placements.filter((p) => p.page === view.page) : [];
  const copies = selected ? placements.filter((p) => p.group === selected.group).length - 1 : 0;
  const lacking = selected ? pdf.pageCount - new Set(placements.filter((p) => p.signature === selected.signature).map((p) => p.page)).size : 0;
  const earlier = Object.values(signatures).filter((s) => !draft.matches(s));
  const signedPages = useMemo(() => new Set(placements.map((p) => p.page)), [placements]);

  const go = useCallback((number) => {
    setPage(number);
    setSelectedId(null);
  }, []);
  const focused = useCallback(() => setFocusId(null), []);

  /** On phones the page may be off screen when something happens on it. Side by side it never is. */
  const showPage = () => {
    if (window.matchMedia('(min-width: 900px)').matches) return;
    const { top, bottom } = sheet.current.getBoundingClientRect();
    if (top < barHeight() || bottom > window.innerHeight - 140) scrollTo(stage.current);
  };

  const place = async (existing) => {
    if (placing.current || !view) return;
    placing.current = true;
    setError(null);
    try {
      let signature = existing ?? Object.values(signatures).find(draft.matches);
      if (!signature) {
        const made = await draft.make();
        if (!made) return;
        const { blob, ...rest } = made;
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        signature = { id: nextId(), url, ...rest };
        setSignatures((all) => ({ ...all, [signature.id]: signature }));
      }
      const id = nextId();
      const box = firstSpot(signature, view, here);
      setPlacements((list) => [...list, { id, order: id, group: id, page: view.page, signature: signature.id, opacity: 1, ...box }]);
      setSelectedId(id);
      setFocusId(id);
      setSaid(`Signature placed on page ${view.page}`);
      showPage();
    } catch (e) {
      setError(explain(e));
    } finally {
      placing.current = false;
    }
  };

  const change = (id, box) => {
    setPlacements((list) => list.map((p) => (p.id === id ? { ...p, ...box } : p)));
    setSaid(`${Math.round(box.x * 100)}% from the left, ${Math.round(box.y * 100)}% from the top, ${Math.round(box.w * 100)}% of the page wide`);
  };

  const remove = (id) => {
    const gone = placements.find((p) => p.id === id);
    setPlacements((list) => list.filter((p) => p.id !== id));
    if (id === selectedId) setSelectedId(null);
    setSaid(`Signature removed from page ${gone.page}`);
    sheet.current?.focus({ preventScroll: true }); // the button that had focus has just disappeared
  };

  const everyPage = async () => {
    setCopying(true);
    try {
      const from = await pageSize(pdf.doc, selected.page);
      const has = new Set(placements.filter((p) => p.signature === selected.signature).map((p) => p.page));
      const added = [];
      for (let number = 1; number <= pdf.pageCount; number++) {
        if (has.has(number)) continue;
        const size = await pageSize(pdf.doc, number).catch(() => from);
        const id = nextId();
        added.push({ ...selected, ...sameSpot(selected, from, size), id, order: id, page: number });
      }
      setPlacements((list) => [...list, ...added]);
      setSaid(`Added to ${plural(added.length, 'more page')}`);
    } finally {
      setCopying(false);
    }
  };

  const undoEveryPage = () => {
    // The one that was copied stays, or the selected one if that is gone.
    const kept = placements.find((p) => p.id === selected.group) ?? selected;
    setPlacements((list) => list.filter((p) => p.group !== selected.group || p.id === kept.id));
    setPage(kept.page);
    setSelectedId(kept.id);
    setSaid(`Now only on page ${kept.page}`);
  };

  // The drawing stays, because the next PDF usually gets the same signature.
  const startOver = () => {
    pdf.close();
    setPage(1);
    setPlacements([]);
    setSelectedId(null);
    setResult(null);
    setDownloaded(null);
    setError(null);
  };

  const save = async () => {
    setError(null);
    try {
      const done = await engine.run('sign', {
        bytes: pdf.read(),
        password: pdf.password,
        placements: placements.map(({ page: number, signature, x, y, w, h, opacity }) => ({ page: number - 1, png: signatures[signature].bytes, x, y, w, h, opacity })),
      });
      if (!done) return;
      setResult([{ name: `${baseName(pdf.file.name)}-signed.pdf`, blob: new Blob([done.bytes], { type: 'application/pdf' }) }]);
    } catch (e) {
      setError(explain(e));
    }
  };

  if (result) {
    return (
      <ToolShell
        tool="sign"
        panel={<NextTools current="sign" files={result} />}
        action={
          <ResultActions
            files={result}
            onBack={() => setResult(null)}
            onReset={startOver}
            resetLabel="Sign another"
            onDownloaded={() => setDownloaded(placements)}
            confirm={guard.confirm}
          />
        }
      >
        <ResultStage title="Signed" detail={`${plural(placements.length, 'signature')} on ${plural(signedPages.size, 'page')}, ${formatBytes(result[0].blob.size)}`} files={result} page={Math.min(...signedPages)} />
        <LeaveDialog guard={guard} title="The signed PDF is not downloaded yet" go="Go on without it">
          If you go on, it is lost.
        </LeaveDialog>
      </ToolShell>
    );
  }

  const ready = pdf.status === 'ready';
  const placeFirst = placements.length === 0 && draft.ready;
  return (
    <ToolShell
      tool="sign"
      stageRef={stage}
      panel={
        ready && (
          <div className="contents" inert={engine.running}>
            <FileLine file={pdf.file} others={pdf.others} pageCount={pdf.pageCount} onRemove={() => guard.confirm(startOver)} disabled={engine.running} />
            {error && (
              <div ref={notice} className="scroll-mb-32 scroll-mt-6">
                <ErrorNotice error={error} />
              </div>
            )}
            <SignatureMaker draft={draft} page={page} earlier={earlier} onPlace={place} first={placements.length === 0} headingRef={maker} />
            <PlacementList
              placements={placements}
              signatures={signatures}
              selected={selected}
              onGo={(p) => {
                setPage(p.page);
                setSelectedId(p.id);
                setFocusId(p.id);
                showPage();
              }}
              onRemove={remove}
              onOpacity={(opacity) => setPlacements((list) => list.map((p) => (p.group === selected.group ? { ...p, opacity } : p)))}
            />
            <p className="sr-only" role="status">
              {said}
            </p>
          </div>
        )
      }
      action={
        ready &&
        (engine.running ? (
          <Working label={`Signing ${plural(signedPages.size, 'page')}`} progress={engine.progress} onCancel={engine.cancel} />
        ) : (
          <button type="button" className="btn btn-main w-full" onClick={placeFirst ? () => place() : save} disabled={!placements.length && !draft.ready}>
            {placements.length ? 'Save signed PDF' : draft.ready ? `Put it on page ${page}` : TO_START[draft.mode]}
          </button>
        ))
      }
    >
      <PdfGate pdf={pdf}>
        {view && (
          <div className="sign" inert={engine.running}>
            <div className="sign-main">
              <SigningPage
                doc={pdf.doc}
                view={view}
                placements={here}
                signatures={signatures}
                selectedId={selectedId}
                focusId={focusId}
                onFocused={focused}
                onSelect={setSelectedId}
                onChange={change}
                onRemove={remove}
                sheetRef={sheet}
              />
              <div className="sign-controls">
                <PlacementTools
                  selected={selected}
                  page={page}
                  copies={copies}
                  lacking={lacking}
                  copying={copying}
                  canPlace={draft.ready}
                  first={placements.length === 0}
                  offerLast={pdf.pageCount > 1 && page !== pdf.pageCount && placements.length === 0}
                  onResize={(factor) => change(selected.id, scaled(selected, factor))}
                  onEveryPage={everyPage}
                  onUndoEveryPage={undoEveryPage}
                  onRemove={() => remove(selected.id)}
                  onPlace={() => place()}
                  onMake={() => {
                    scrollTo(maker.current);
                    maker.current.focus({ preventScroll: true });
                  }}
                  onLast={() => go(pdf.pageCount)}
                />
                {pdf.pageCount > 1 && <PagePager page={page} pageCount={pdf.pageCount} onGo={go} />}
              </div>
            </div>
            {pdf.pageCount > 1 && <PageStrip doc={pdf.doc} pageCount={pdf.pageCount} page={page} signed={signedPages} onGo={go} />}
          </div>
        )}
      </PdfGate>
      <LeaveDialog guard={guard} title="Your signatures are not saved yet" go="Go on without them">
        If you go on, they are lost.
      </LeaveDialog>
    </ToolShell>
  );
}
