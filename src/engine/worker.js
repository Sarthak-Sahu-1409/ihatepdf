import { makeCodec } from './codec.js';
import { compress } from './compress.js';
import { toAppError } from './errors.js';
import { withPool } from './imagePool.js';
import { imagesToPdf } from './imagesToPdf.js';
import { merge } from './merge.js';
import { rotate } from './rotate.js';
import { sign } from './sign.js';
import { split } from './split.js';
import { watermark } from './watermark.js';

const ACTIONS = { compress, imagesToPdf, merge, rotate, sign, split, watermark };
const codec = withPool(makeCodec());

/** Hand the output over instead of copying it. */
const buffersOf = (result) =>
  [...new Set(Object.values(result).flat().filter((value) => value instanceof Uint8Array).map((bytes) => bytes.buffer))];

self.onmessage = async ({ data: { action, payload } }) => {
  let shown = -1;
  const progress = (value) => {
    const rounded = Math.min(100, Math.max(0, Math.round(value)));
    if (rounded <= shown) return;
    shown = rounded;
    self.postMessage({ type: 'progress', value: rounded });
  };

  try {
    if (!Object.hasOwn(ACTIONS, action)) throw new Error(`Unknown action: ${action}`);
    progress(0);
    const result = await ACTIONS[action](payload, { codec, progress });
    progress(100);
    self.postMessage({ type: 'result', result }, buffersOf(result));
  } catch (error) {
    const { code, detail } = toAppError(error);
    self.postMessage({ type: 'error', code, detail });
  }
};
