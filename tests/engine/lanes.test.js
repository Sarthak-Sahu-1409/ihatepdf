import { describe, expect, it, vi } from 'vitest';
import { withPool } from '../../src/engine/imagePool.js';
import { reencode } from '../../src/engine/reencode.js';
import { inLanes, lanesFor } from '../../src/lib/lanes.js';
import { photo, rgba } from '../fixtures/photo.js';
import { codec } from './nodeCodec.js';

describe('inLanes', () => {
  const watch = async (sizes, lanes) => {
    const now = new Set();
    let [most, pixels] = [0, 0];
    const done = [];
    await inLanes([...sizes.keys()], { lanes, pixels: (i) => sizes[i] }, async (i) => {
      now.add(i);
      most = Math.max(most, now.size);
      pixels = Math.max(pixels, [...now].reduce((sum, n) => sum + sizes[n], 0));
      await new Promise((resolve) => setTimeout(resolve, 1 + (i % 3)));
      now.delete(i);
      done.push(i);
    });
    return { most, pixels, done: done.sort((a, b) => a - b) };
  };

  it('does everything, never more at once than allowed', async () => {
    expect(await watch(Array(20).fill(1), 4)).toEqual({ most: 4, pixels: 4, done: [...Array(20).keys()] });
    expect((await watch(Array(5).fill(1), 1)).most).toBe(1);
    expect((await watch([], 4)).done).toEqual([]);
  });

  it('keeps large pictures apart, so they do not fill the memory together', async () => {
    const seen = await watch([30e6, 30e6, 90e6, 10e6, 10e6, 10e6], 4);
    expect(seen).toMatchObject({ pixels: 90e6, done: [0, 1, 2, 3, 4, 5] });
    expect((await watch([30e6, 30e6, 30e6], 4)).most).toBe(1);
  });

  it('takes it easy on small devices', () => {
    expect(lanesFor({ hardwareConcurrency: 12, deviceMemory: 8 })).toBe(4);
    expect(lanesFor({ hardwareConcurrency: 8, deviceMemory: 4 })).toBe(2);
    expect(lanesFor({ hardwareConcurrency: 8, deviceMemory: 1 })).toBe(1);
    expect(lanesFor({ hardwareConcurrency: 6 })).toBe(2); // Safari and Firefox do not say how much memory there is
    expect(lanesFor({})).toBe(1);
  });
});

describe('withPool', () => {
  const picture = photo(400, 300);
  /** Stands in for imageWorker.js. */
  const start = (sent, { broken = false } = {}) => () => {
    const worker = {
      terminate: vi.fn(),
      postMessage(job, transfer) {
        sent.push({ job, transfer, worker });
        if (broken) queueMicrotask(() => worker.onerror({}));
        else reencode(job, codec).then((data) => worker.onmessage({ data }), () => worker.onmessage({ data: { failed: true } }));
      },
    };
    return worker;
  };

  const job = async () => {
    const jpeg = await codec.encodeJpeg(rgba(picture), { quality: 90 });
    const pdf = new Uint8Array(jpeg.length + 5000);
    pdf.set(jpeg, 1000);
    return { jpeg: pdf.subarray(1000, 1000 + jpeg.length), width: 400, height: 300, size: { width: 200, height: 150 }, quality: 60, gray: false };
  };

  it('gives the same picture as without it, and sends only that picture along', async () => {
    const sent = [];
    const one = await job();
    const pool = withPool(codec, { lanes: 3, start: start(sent) });
    const [a, b] = await Promise.all([pool.reencode(one), pool.reencode(one)]);
    const alone = await reencode(one, codec);
    expect(a.bytes).toEqual(alone.bytes);
    expect(b.bytes).toEqual(alone.bytes);
    expect(sent.map(({ job: { jpeg } }) => jpeg.buffer.byteLength)).toEqual([one.jpeg.length, one.jpeg.length]);
    await pool.reencode(one);
    expect(new Set(sent.map(({ worker }) => worker)).size).toBe(2); // the third one uses a worker again
  });

  it('does the work itself when a worker breaks', async () => {
    const sent = [];
    const one = await job();
    const pool = withPool(codec, { lanes: 2, start: start(sent, { broken: true }) });
    expect((await pool.reencode(one)).bytes).toEqual((await reencode(one, codec)).bytes);
    expect(sent[0].worker.terminate).toHaveBeenCalled();
    const none = withPool(codec, { lanes: 2, start: () => { throw new Error('No workers here'); } });
    expect((await none.reencode(one)).bytes.length).toBeGreaterThan(100);
    await expect(pool.reencode({ ...one, jpeg: new Uint8Array(20) })).rejects.toBeTruthy();
  });

  it('stays out of the way with a single lane', () => {
    expect(withPool(codec, { lanes: 1 })).toBe(codec);
  });
});
