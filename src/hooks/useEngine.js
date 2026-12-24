import { useCallback, useEffect, useRef, useState } from 'react';
import EngineWorker from '../engine/worker.js?worker';
import { AppError } from '../lib/messages';

/**
 * Runs one engine job at a time in a worker, so the page never freezes.
 *
 *   const engine = useEngine();
 *   const { bytes } = await engine.run('rotate', { bytes: pdf.read(), password: pdf.password, rotations });
 *
 * run() rejects with an AppError whose `code` explain() understands. After cancel() it resolves to null.
 * Payload bytes are copied to the worker, so the caller's copy stays usable for another go.
 */
export function useEngine() {
  const job = useRef(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);

  const stop = useCallback((settle) => {
    const current = job.current;
    if (!current) return;
    job.current = null;
    current.worker.terminate();
    settle(current);
  }, []);

  useEffect(() => () => stop((j) => j.resolve(null)), [stop]);

  const run = useCallback(
    (action, payload) => {
      stop((j) => j.resolve(null));
      setRunning(true);
      setProgress(0);

      return new Promise((resolve, reject) => {
        const worker = new EngineWorker();
        const current = { worker, resolve, reject };
        job.current = current;

        const finish = (settle) => {
          if (job.current !== current) return;
          stop(settle);
          setRunning(false);
        };

        worker.onmessage = ({ data }) => {
          if (job.current !== current) return;
          if (data.type === 'progress') setProgress(data.value);
          else if (data.type === 'result') finish(() => resolve(data.result));
          else finish(() => reject(new AppError(data.code, data.detail)));
        };
        worker.onerror = (event) => {
          event.preventDefault();
          // Without a message, the worker's own file could not be loaded.
          const code = /memory|allocation/i.test(event.message ?? '') ? 'TOO_BIG' : event.message ? 'UNKNOWN' : 'NOT_LOADED';
          finish(() => reject(new AppError(code)));
        };
        worker.postMessage({ action, payload });
      });
    },
    [stop],
  );

  const cancel = useCallback(() => {
    stop((j) => j.resolve(null));
    setRunning(false);
    setProgress(0);
  }, [stop]);

  return { run, cancel, running, progress };
}
