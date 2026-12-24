import { makeCodec } from './codec.js';
import { reencode } from './reencode.js';

const codec = makeCodec();

/** One picture at a time, for imagePool.js. */
self.onmessage = async ({ data: job }) => {
  try {
    const done = await reencode(job, codec);
    self.postMessage(done, [done.bytes.buffer]);
  } catch {
    self.postMessage({ failed: true });
  }
};
