import { useCallback, useEffect, useRef, useState } from 'react';
import { isPdf } from '../../lib/files';
import { explain } from '../../lib/messages';
import { openForViewing } from '../../lib/pdfjs';

const IDLE = { done: 0, total: 0 };

/**
 * Several open PDFs, in order. Files are read one at a time, so a pile of large ones does not fill the memory at once.
 *
 * item.status: 'waiting' | 'reading' | 'password' | 'restricted' | 'ready'
 * item.read(): the bytes of the file. A function, because React's development build walks through anything listed in props
 * item.out: a Set of the pages (from 1) that are left out
 * refused: [{ name, code }], the files from the last drop that could not be used
 * reading: { done, total }, both 0 when idle
 */
export function usePdfList() {
  const [items, setItems] = useState([]);
  const [refused, setRefused] = useState([]);
  const [reading, setReading] = useState(IDLE);

  const lastId = useRef(0);
  const jobs = useRef([]);
  const busy = useRef(false);
  const left = useRef(false); // starts as false, because a file can be chosen before the effect below has run
  const docs = useRef(new Map()); // id → pdf.js document, or null until it has been read. No entry: the file was removed

  const closeDoc = (id) => {
    docs.current.get(id)?.loadingTask.destroy();
    docs.current.delete(id);
  };

  useEffect(() => {
    left.current = false;
    const open = docs.current;
    return () => {
      left.current = true;
      for (const doc of open.values()) doc?.loadingTask.destroy();
    };
  }, []);

  const patch = useCallback((id, changes) => setItems((list) => list.map((item) => (item.id === id ? { ...item, ...changes } : item))), []);

  const read = useCallback(
    async ({ id, file, password }) => {
      const wanted = () => !left.current && docs.current.has(id);
      if (!wanted()) return;
      if (password === undefined) patch(id, { status: 'reading' });
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const { doc, restricted } = await openForViewing(bytes, password);
        if (!wanted()) {
          doc.loadingTask.destroy();
          return;
        }
        docs.current.set(id, doc);
        patch(id, { status: restricted ? 'restricted' : 'ready', checking: false, error: null, read: () => bytes, doc, password, pageCount: doc.numPages });
      } catch (error) {
        if (!wanted()) return;
        const wrong = error.code === 'PASSWORD_WRONG';
        if (wrong || error.code === 'PASSWORD_REQUIRED') {
          patch(id, { status: 'password', checking: false, error: wrong ? explain(error) : null });
          return;
        }
        closeDoc(id);
        setItems((list) => list.filter((item) => item.id !== id));
        setRefused((list) => [...list, { name: file.name, code: explain(error).code }]);
      }
    },
    [patch],
  );

  const work = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    while (jobs.current.length) {
      await read(jobs.current.shift());
      setReading((r) => ({ ...r, done: r.done + 1 }));
    }
    busy.current = false;
    setReading(IDLE);
  }, [read]);

  const queue = useCallback(
    (more) => {
      jobs.current.push(...more);
      setReading((r) => ({ ...r, total: r.total + more.length }));
      work();
    },
    [work],
  );

  const add = useCallback(
    (files) => {
      const wrong = files.filter((f) => !isPdf(f)).map((f) => ({ name: f.name, code: 'NOT_PDF' }));
      setRefused((list) => (busy.current ? [...list, ...wrong] : wrong));
      const fresh = files.filter(isPdf).map((file) => ({ id: `${++lastId.current}`, file, name: file.name, status: 'waiting', out: new Set(), pageCount: 0, error: null }));
      if (!fresh.length) return;
      for (const { id } of fresh) docs.current.set(id, null);
      setItems((list) => [...list, ...fresh]);
      queue(fresh.map(({ id, file }) => ({ id, file })));
    },
    [queue],
  );

  /** The item stays as it is while the password is checked, so the form keeps its focus and what was typed. */
  const unlock = useCallback(
    (item, password) => {
      if (item.checking) return;
      patch(item.id, { checking: true, error: null }); // so the same complaint is read out again
      queue([{ id: item.id, file: item.file, password }]);
    },
    [patch, queue],
  );

  const accept = useCallback((id) => patch(id, { status: 'ready' }), [patch]);

  const remove = useCallback((id) => {
    closeDoc(id);
    setItems((list) => list.filter((item) => item.id !== id));
  }, []);

  const move = useCallback((from, to) => {
    setItems((list) => {
      const next = [...list];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  }, []);

  const setPages = useCallback((id, pages, on) => {
    setItems((list) =>
      list.map((item) => {
        if (item.id !== id) return item;
        const out = new Set(item.out);
        for (const page of pages) {
          if (on) out.delete(page);
          else out.add(page);
        }
        return { ...item, out };
      }),
    );
  }, []);

  const clear = useCallback(() => {
    for (const id of [...docs.current.keys()]) closeDoc(id);
    setItems([]);
    setRefused([]);
  }, []);

  const dismiss = useCallback(() => setRefused([]), []);

  return { items, refused, reading, add, unlock, accept, remove, move, setPages, clear, dismiss };
}
