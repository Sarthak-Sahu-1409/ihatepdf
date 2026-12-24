import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { DropStage, ErrorNotice, FilePicker, NextTools, Notice, Options, ResultActions, ResultStage, Segments, SheetGrid, ToolShell, Working } from '../components/kit';
import { ImageSheet } from '../components/jpg-to-pdf/ImageSheet';
import { imageForEngine } from '../components/jpg-to-pdf/images';
import { MARGINS } from '../components/jpg-to-pdf/paper';
import { useImages } from '../components/jpg-to-pdf/useImages';
import { useReorder } from '../components/jpg-to-pdf/useReorder';
import { useEngine } from '../hooks/useEngine';
import { useFileDrop } from '../hooks/useFileDrop';
import { baseName, formatBytes, plural } from '../lib/files';
import { takeHandOff } from '../lib/handoff';
import { AppError, explain } from '../lib/messages';

const PAGE_SIZES = [
  { value: 'fit', name: 'Fit the picture', note: 'Each page takes the shape of its picture' },
  { value: 'a4', name: 'A4', note: '210 × 297 mm, turned to suit the picture' },
  { value: 'letter', name: 'Letter', note: '8.5 × 11 in, turned to suit the picture' },
];
const MARGIN_NAMES = [
  { value: 'none', name: 'None' },
  { value: 'small', name: 'Small' },
  { value: 'large', name: 'Large' },
];

/** It opened when it was added, so something happened to the file since. */
const lost = (name) => ({ title: `${name} can no longer be opened`, fix: 'It may have been moved or changed. Remove it here, then add it again.' });

function Skipped({ files, onClose }) {
  if (!files.length) return null;
  return (
    <Notice kind="error" title={`${plural(files.length, 'file')} left out`}>
      <ul className="m-0 list-none p-0">
        {files.map((f) => (
          <li key={f.id} className="mt-1">
            <span className="font-medium text-ink">{f.name}</span>: {f.why}
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-quiet -mb-2 -ml-4" onClick={onClose}>
        Got it
      </button>
    </Notice>
  );
}

export default function JPGtoPDF() {
  const images = useImages();
  const engine = useEngine();
  const [page, setPage] = useState('fit');
  const [margin, setMargin] = useState('none');
  const [prepared, setPrepared] = useState(null); // how many images are ready for the engine, null when idle
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [said, setSaid] = useState('');
  const job = useRef(0);
  const addButton = useRef(null);
  const focusNext = useRef(null); // selector of the button that should have focus after the sheets are redrawn

  const { items, skipped, waiting, add } = images;
  const working = prepared !== null || engine.running;
  const edge = page === 'fit' ? 0 : MARGINS[margin];
  const drop = useFileDrop(add);

  useEffect(() => {
    const files = takeHandOff();
    if (files?.length) add(files);
  }, [add]);

  useEffect(
    () => () => {
      job.current = -1;
    },
    [],
  );

  useLayoutEffect(() => {
    if (!focusNext.current) return;
    (document.querySelector(focusNext.current) ?? addButton.current?.querySelector('input'))?.focus();
    focusNext.current = null;
  }, [items]);

  const move = (from, to, button) => {
    const item = items[from];
    if (button) focusNext.current = `[data-move="${item.id}-${button}"]`;
    images.move(from, to);
    setSaid(`${item.file.name} is now ${to + 1} of ${items.length}`);
  };

  const reorder = useReorder({ ids: items.map((i) => i.id), onMove: move, disabled: working });

  const removeAt = (index) => {
    const item = items[index];
    const neighbour = items[index + 1] ?? items[index - 1];
    focusNext.current = `[data-remove="${neighbour?.id ?? 'none'}"]`;
    reorder.remember();
    images.remove(item);
    setSaid(`Removed ${item.file.name}. ${plural(items.length - 1, 'image')} left`);
  };

  const startOver = () => {
    images.clear();
    setResult(null);
    setError(null);
    setSaid('');
  };

  const cancel = () => {
    job.current++;
    setPrepared(null);
    engine.cancel();
  };

  const save = async () => {
    const mine = ++job.current;
    setError(null);
    setPrepared(0);
    try {
      const ready = [];
      for (const item of items) {
        try {
          ready.push(await imageForEngine(item));
        } catch (e) {
          if (mine === job.current) setError(e.code === 'TOO_BIG' ? explain(new AppError(e.code, item.file.name)) : lost(item.file.name));
          return;
        }
        if (mine !== job.current) return;
        setPrepared(ready.length);
      }
      const done = await engine.run('imagesToPdf', { images: ready, page, margin: edge });
      if (done && mine === job.current) {
        const blob = new Blob([done.bytes], { type: 'application/pdf' });
        setResult({ files: [{ name: `${baseName(items[0].file.name)}.pdf`, blob }], pageCount: done.pageCount });
      }
    } catch (e) {
      if (mine === job.current) setError(explain(e));
    } finally {
      if (mine === job.current) setPrepared(null);
    }
  };

  if (result) {
    const { files, pageCount } = result;
    return (
      <ToolShell
        tool="jpg-to-pdf"
        panel={<NextTools current="jpg-to-pdf" files={files} />}
        action={<ResultActions files={files} onBack={() => setResult(null)} onReset={startOver} resetLabel="Make another" />}
      >
        <ResultStage title="PDF made" detail={`${plural(pageCount, 'page')}, ${formatBytes(files[0].blob.size)}`} files={files} />
      </ToolShell>
    );
  }

  if (!items.length) {
    return (
      <ToolShell tool="jpg-to-pdf">
        <DropStage takes="image" many onFiles={add} busy={waiting > 0}>
          {skipped.length > 0 && <Skipped files={skipped} onClose={images.clearSkipped} />}
        </DropStage>
      </ToolShell>
    );
  }

  return (
    <ToolShell
      tool="jpg-to-pdf"
      long={items.length > 6}
      stageProps={{ ...drop.dropProps, style: drop.over ? { outline: '4px solid var(--color-knife)', outlineOffset: -12 } : undefined }}
      panel={
        <>
          <div className="flex items-center justify-between gap-3 border-y border-line py-2">
            <div>
              <p className="m-0 font-medium">{plural(items.length, 'image')}</p>
              <p className="m-0 text-[13px] leading-5 tabular-nums text-ink-3" role="status">
                {waiting ? `Checking ${waiting} more…` : formatBytes(items.reduce((sum, i) => sum + i.file.size, 0))}
              </p>
            </div>
            <div className="flex" ref={addButton}>
              <button type="button" className="btn btn-quiet px-3" onClick={startOver} disabled={working}>
                Remove all
              </button>
              <FilePicker takes="image" many onFiles={add} disabled={working}>
                <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
                Add
                <span className="sr-only">images</span>
              </FilePicker>
            </div>
          </div>
          <ErrorNotice error={error} />
          <Skipped files={skipped} onClose={images.clearSkipped} />
          <Options legend="Page size" value={page} onChange={setPage} options={PAGE_SIZES} disabled={working} />
          {page !== 'fit' && <Segments legend="Margin" value={margin} onChange={setMargin} options={MARGIN_NAMES} disabled={working} />}
          {items.length > 1 && <p className="m-0 text-[13px] leading-5 text-ink-3">Drag a sheet to move it, or use the arrows under it.</p>}
        </>
      }
      action={
        working ? (
          <Working
            label={engine.running ? 'Making the PDF' : `Reading ${plural(items.length, 'image')}`}
            progress={engine.running ? 50 + engine.progress / 2 : (prepared / items.length) * 50}
            onCancel={cancel}
          />
        ) : (
          <button type="button" className="btn btn-main w-full" onClick={save} disabled={waiting > 0}>
            {waiting ? `Checking ${plural(waiting, 'image')}…` : `Make a PDF from ${plural(items.length, 'image')}`}
          </button>
        )
      }
    >
      <p className="sr-only" role="status">
        {said}
      </p>
      <div ref={reorder.listRef}>
        <SheetGrid label="Images, in page order" min={176}>
          {items.map((item, i) => (
            <ImageSheet
              key={item.id}
              item={item}
              index={i}
              count={items.length}
              page={page}
              margin={edge}
              lifted={reorder.drag?.from === i}
              drop={reorder.drag?.cell === i ? reorder.drag.side : null}
              disabled={working}
              onGrab={reorder.grab}
              onMove={(from, to, button) => {
                reorder.remember();
                move(from, to, button);
              }}
              onTurn={(by) => images.turn(item.id, by)}
              onRemove={() => removeAt(i)}
            />
          ))}
        </SheetGrid>
      </div>
    </ToolShell>
  );
}
