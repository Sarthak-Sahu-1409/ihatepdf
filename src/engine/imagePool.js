import { lanesFor } from '../lib/lanes.js';
import { reencode } from './reencode.js';

const startWorker = () => new Worker(new URL('./imageWorker.js', import.meta.url), { type: 'module' });

/**
 * The same codec, with its slow work spread over several workers. They stop together with the worker that started them.
 * A picture that fails there gets a second try here, with all the memory to itself.
 */
export function withPool(codec, { lanes = typeof Worker === 'undefined' ? 1 : lanesFor(navigator), start = startWorker } = {}) {
  if (lanes < 2) return codec;
  const idle = [];

  const ask = (worker, job) =>
    new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => (data.failed ? reject(new Error('The picture failed')) : resolve(data));
      worker.onmessageerror = reject;
      worker.onerror = (event) => {
        event.preventDefault?.();
        reject(event);
      };
      const jpeg = job.jpeg?.slice(); // without this, the whole PDF it is a part of would go along
      worker.postMessage({ ...job, jpeg }, jpeg ? [jpeg.buffer] : []);
    });

  return {
    ...codec,
    lanes,
    async reencode(job) {
      let worker = null;
      try {
        worker = idle.pop() ?? start();
        const done = await ask(worker, job);
        idle.push(worker);
        return done;
      } catch {
        worker?.terminate();
        return reencode(job, codec);
      }
    },
  };
}
