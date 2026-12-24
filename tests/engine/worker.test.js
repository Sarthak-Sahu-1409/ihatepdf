import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { lockedPdf, makePdf } from '../fixtures/pdfs.js';
import { textOf } from './helpers.js';

/** The messages useEngine relies on, with a stand-in for the worker's global scope. */
describe('worker', () => {
  let posted;

  beforeAll(async () => {
    globalThis.self = globalThis;
    globalThis.postMessage = (message, transfer) => posted.push({ message, transfer });
    await import('../../src/engine/worker.js');
  });
  beforeEach(() => (posted = []));
  afterEach(() => vi.restoreAllMocks());

  const send = async (action, payload) => {
    await globalThis.onmessage({ data: { action, payload } });
    return posted.map(({ message }) => message);
  };

  it('posts rising progress, then the result, and hands its buffers over', async () => {
    const messages = await send('split', { bytes: await makePdf(['A', 'B']), groups: [[0], [1]] });
    const values = messages.filter((m) => m.type === 'progress').map((m) => m.value);
    expect(values).toEqual([...new Set(values)].sort((a, b) => a - b));
    expect([values[0], values.at(-1)]).toEqual([0, 100]);
    const { type, result } = messages.at(-1);
    expect(type).toBe('result');
    expect(await Promise.all(result.parts.map(textOf))).toEqual([['A'], ['B']]);
    expect(posted.at(-1).transfer).toEqual(result.parts.map((part) => part.buffer));
  });

  it('posts a code and a detail when a file is at fault', async () => {
    const messages = await send('merge', { files: [{ name: 'bank.pdf', bytes: lockedPdf({ user: 'x' }), pages: [0] }] });
    expect(messages.at(-1)).toEqual({ type: 'error', code: 'PASSWORD_REQUIRED', detail: 'bank.pdf' });
    expect((await send('rotate', { bytes: await makePdf(['A']), rotations: {} })).at(-1)).toEqual({ type: 'error', code: 'EMPTY', detail: null });
  });

  it('keeps unexpected errors to the console', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const [action, payload] of [['nope', {}], ['toString', {}], ['merge', null]]) {
      expect((await send(action, payload)).at(-1)).toEqual({ type: 'error', code: 'UNKNOWN', detail: null });
    }
    expect(log).toHaveBeenCalledTimes(3);
  });
});
