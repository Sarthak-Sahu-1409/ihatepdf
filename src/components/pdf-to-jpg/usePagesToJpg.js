import { useCallback, useEffect, useRef, useState } from 'react';
import { pagesToJpg } from './toJpg';

/** Same shape as useEngine, but on the page itself: pdf.js draws to a canvas, which the engine does not have. */
export function usePagesToJpg() {
  const job = useRef(null); // { abort, done }
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => () => job.current?.abort.abort(), []);

  const run = useCallback(async (doc, pages, options) => {
    const last = job.current;
    last?.abort.abort();
    const abort = new AbortController();
    const mine = { abort };
    job.current = mine;
    setRunning(true);
    setProgress(0);

    mine.done = (async () => {
      await last?.done.catch(() => {}); // a cancelled page may still be drawing; two at once could run out of memory
      return pagesToJpg(doc, pages, { ...options, signal: abort.signal, onProgress: (value) => !abort.signal.aborted && setProgress(value) });
    })();
    try {
      return await mine.done;
    } finally {
      if (job.current === mine && !abort.signal.aborted) setRunning(false);
    }
  }, []);

  const cancel = useCallback(() => {
    job.current?.abort.abort();
    setRunning(false);
  }, []);

  return { run, cancel, running, progress };
}
