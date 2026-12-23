import { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { DropStage, ErrorNotice, FilePicker, NextTools, Notice, ResultActions, ResultStage, ToolShell, Working } from '../components/kit';
import { FilePages } from '../components/merge/FilePages';
import { Refused } from '../components/merge/Refused';
import { StackItem } from '../components/merge/StackItem';
import { usePdfList } from '../components/merge/usePdfList';
import { useReorder } from '../components/merge/useReorder';
import { Reveal } from '../components/split/Reveal';
import { useEngine } from '../hooks/useEngine';
import { useFileDrop } from '../hooks/useFileDrop';
import { baseName, formatBytes, plural } from '../lib/files';
import { takeHandOff } from '../lib/handoff';
import { explain } from '../lib/messages';
import '../components/merge/merge.css';

const kept = ({ pageCount, out }) => pageCount - out.size;
const listed = new Intl.ListFormat('en', { type: 'conjunction' });
const names = (items) => listed.format([...new Set(items.map((item) => item.name))]);

/** What the main button says while it cannot be pressed, or null when it can. */
function whatIsMissing(items, merging) {
  const locked = items.filter((item) => item.status === 'password').length;
  const limited = items.filter((item) => item.status === 'restricted').length;
  if (locked) return `Unlock ${plural(locked, 'PDF')} to continue`;
  if (limited) return `Confirm ${plural(limited, 'PDF')} to continue`;
  if (items.length < 2) return 'Add another PDF to merge';
  if (merging.length < 2) return 'Pick pages from at least 2 PDFs';
  return null;
}

export default function MergePDF() {
  const list = usePdfList();
  const engine = useEngine();
  const [openId, setOpenId] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [said, setSaid] = useState('');
  const mat = useRef(null); // the <ol> of files
  const focusGoal = useRef(null); // { id, what }: where focus should land once that button is on the page

  const { items, reading, add } = list;
  const busy = engine.running;
  const open = items.find((item) => item.id === openId);
  const askingId = items.find((item) => item.status === 'password' || item.status === 'restricted')?.id;
  const readyItems = items.filter((item) => item.status === 'ready');
  const merging = readyItems.filter((item) => kept(item) > 0);
  const skipped = readyItems.filter((item) => kept(item) === 0);
  const total = merging.reduce((sum, item) => sum + kept(item), 0);
  const withFields = merging.filter((item) => item.extras.fields);
  const withBookmarks = merging.filter((item) => item.extras.bookmarks);
  const missing = whatIsMissing(items, merging);
  const counting = items.some((item) => item.status === 'waiting' || item.status === 'reading');
  const asking = items.filter((item) => item.status === 'password' || item.status === 'restricted').length;

  const addFiles = (files) => {
    setOpenId(null);
    setError(null);
    add(files);
  };
  const { over, dropProps } = useFileDrop(addFiles);

  useEffect(() => {
    const files = takeHandOff();
    if (files?.length) add(files);
  }, [add]);

  // Moving or removing an item takes the focused button out of the page for a moment, which drops the focus.
  useEffect(() => {
    const goal = focusGoal.current;
    if (!goal) return;
    const item = document.querySelector(`#main [data-id="${goal.id}"]`);
    const button = item?.querySelector(`[data-do="${goal.what}"]`) ?? item?.querySelector('[data-do]');
    if (!button) return;
    focusGoal.current = null;
    if (document.activeElement === document.body || item.contains(document.activeElement)) button.focus();
  });

  const move = (from, to) => {
    list.move(from, to);
    setSaid(`${items[from].name} is now number ${to + 1} of ${items.length}`);
  };
  const reorder = useReorder(mat, move);

  const step = (item, index, by) => {
    const to = index + by;
    if (busy || to < 0 || to >= items.length) return;
    focusGoal.current = { id: item.id, what: by < 0 ? 'earlier' : 'later' };
    reorder.glide();
    move(index, to);
  };

  const remove = (item, index) => {
    const next = items[index + 1] ?? items[index - 1];
    focusGoal.current = next ? { id: next.id, what: 'remove' } : null;
    reorder.glide();
    list.remove(item.id);
    setSaid(`${item.name} removed`);
  };

  const unlock = (item, password) => {
    focusGoal.current = { id: item.id, what: 'later' };
    list.unlock(item, password);
  };

  const accept = (item) => {
    focusGoal.current = { id: item.id, what: 'later' };
    list.accept(item.id);
  };

  const closePages = () => {
    focusGoal.current = { id: openId, what: 'pages' };
    setOpenId(null);
  };

  const startOver = () => {
    list.clear();
    setOpenId(null);
    setResult(null);
    setError(null);
    setSaid('');
  };

  const merge = async () => {
    setError(null);
    try {
      const files = merging.map(({ name, read, password, pageCount, out }) => ({
        name,
        bytes: read(),
        password,
        pages: Array.from({ length: pageCount }, (_, i) => i).filter((i) => !out.has(i + 1)),
      }));
      const done = await engine.run('merge', { files });
      if (!done) return;
      setResult({
        title: `${plural(files.length, 'PDF')} merged`,
        pageCount: done.pageCount,
        files: [{ name: `${baseName(files[0].name)}-merged.pdf`, blob: new Blob([done.bytes], { type: 'application/pdf' }) }],
      });
    } catch (e) {
      setError(explain(e));
    }
  };

  if (result) {
    return (
      <ToolShell
        tool="merge"
        panel={<NextTools current="merge" files={result.files} />}
        action={<ResultActions files={result.files} onBack={() => setResult(null)} onReset={startOver} resetLabel="Merge others" />}
      >
        <ResultStage title={result.title} detail={`${plural(result.pageCount, 'page')}, ${formatBytes(result.files[0].blob.size)}`} files={result.files} />
      </ToolShell>
    );
  }

  if (!items.length) {
    return (
      <ToolShell tool="merge">
        <DropStage many onFiles={addFiles}>
          {list.refused.length > 0 && <Refused files={list.refused} />}
        </DropStage>
      </ToolShell>
    );
  }

  return (
    <ToolShell
      tool="merge"
      stageProps={busy ? undefined : { ...dropProps, style: over ? { outline: '3px dashed var(--color-knife)', outlineOffset: -12 } : undefined }}
      panel={
        <>
          {error && (
            <Reveal>
              <ErrorNotice error={error} />
            </Reveal>
          )}
          {list.refused.length > 0 && (
            <Reveal key={list.refused.length}>
              <Refused files={list.refused} onDismiss={list.dismiss} />
            </Reveal>
          )}
          <div className="border-y border-line py-3" role="status">
            <h2 className="m-0 text-[17px] leading-6 tabular-nums">{counting || !readyItems.length ? plural(items.length, 'PDF') : `${plural(total, 'page')} in total`}</h2>
            <p className="m-0 text-ink-2">
              {counting
                ? 'Counting the pages…'
                : asking
                  ? `${plural(asking, 'PDF')} on the mat still ${asking === 1 ? 'needs' : 'need'} an answer from you`
                  : `From ${plural(merging.length, 'PDF')}${merging.length > 1 ? ', in the order on the mat' : ''}`}
            </p>
          </div>
          <FilePicker many onFiles={addFiles} disabled={busy}>
            <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
            Add PDFs
          </FilePicker>
          {skipped.length > 0 && (
            <Notice kind="warn" title={`${names(skipped)} will be skipped`}>
              No pages are picked in {skipped.length === 1 ? 'it' : 'them'}. Open Pages to pick some.
            </Notice>
          )}
          {(withFields.length > 0 || withBookmarks.length > 0) && (
            <div>
              {withFields.length > 0 && <p className="field-hint m-0">Fillable fields in {names(withFields)} are not carried over. What was typed stays, but can no longer be edited.</p>}
              {withBookmarks.length > 0 && <p className="field-hint m-0">Bookmarks in {names(withBookmarks)} are not carried over.</p>}
            </div>
          )}
        </>
      }
      action={
        busy ? (
          <Working label={`Merging ${plural(merging.length, 'PDF')}`} progress={engine.progress} onCancel={engine.cancel} />
        ) : reading.total > 0 ? (
          <Working label={reading.total === 1 ? 'Reading your PDF' : `Reading ${reading.done + 1} of ${reading.total} PDFs`} progress={(reading.done / reading.total) * 100} />
        ) : (
          <button type="button" className="btn btn-main w-full" onClick={merge} disabled={missing !== null}>
            {missing ?? `Merge ${plural(merging.length, 'PDF')}`}
          </button>
        )
      }
    >
      <p className="sr-only" role="status">
        {said}
      </p>
      {open ? (
        <FilePages key={open.id} item={open} busy={busy} onPick={(pages, on) => list.setPages(open.id, pages, on)} onBack={closePages} />
      ) : (
        <ol ref={mat} className="stacks" aria-label="Files, in the order they will be merged">
          {items.map((item, index) => (
            <StackItem
              key={item.id}
              item={item}
              index={index}
              count={items.length}
              asking={item.id === askingId}
              reorder={reorder}
              busy={busy}
              onStep={step}
              onOpen={setOpenId}
              onRemove={remove}
              onUnlock={unlock}
              onAccept={accept}
            />
          ))}
          {items.length === 1 && (
            <li className="stack-ghost" aria-hidden="true">
              <span className="stack-number text-mat-text">2</span>
              <span className="grid aspect-[1/1.414] place-items-center self-end border-2 border-dashed border-white/50 p-4 text-center text-mat-text">Drop the next one here</span>
            </li>
          )}
        </ol>
      )}
    </ToolShell>
  );
}
