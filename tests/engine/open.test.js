import { describe, expect, it, vi } from 'vitest';
import { openPdf, savePdf } from '../../src/engine/open.js';
import { lockedPdf, makePdf, rawPdf } from '../fixtures/pdfs.js';
import { expectError, textOf } from './helpers.js';

const bytesOf = (text) => new TextEncoder().encode(text);

describe('openPdf', () => {
  it.each([
    ['old RC4 file, owner password only', () => lockedPdf(), undefined, 'HELLO WORLD'],
    ['old RC4 file, right password', () => lockedPdf({ user: 'secret' }), 'secret', 'HELLO WORLD'],
    ['modern file, owner password only', () => makePdf(['PAGE'], { password: '' }), undefined, 'PAGE'],
    ['modern file, object streams', () => makePdf(['PAGE'], { password: 'secret', objectStreams: true }), 'secret', 'PAGE'],
    ['modern file, opened with the owner password', () => makePdf(['PAGE'], { password: 'secret', ownerPassword: 'boss' }), 'boss', 'PAGE'],
    ['owner-locked file, needless password', () => lockedPdf(), 'whatever', 'HELLO WORLD'],
    ['plain file, needless password', () => makePdf(['PAGE']), 'whatever', 'PAGE'],
  ])('%s: the saved copy opens without a password', async (_, make, password, text) => {
    const doc = await openPdf(await make(), password);
    expect(await textOf(await savePdf(doc))).toEqual([text]);
    expect(await textOf(await savePdf(doc, { compact: true }))).toEqual([text]);
  });

  it('asks for a password, and says when it is wrong', async () => {
    for (const file of [lockedPdf({ user: 'secret' }), await makePdf(['A'], { password: 'secret', objectStreams: true })]) {
      await expectError(openPdf(file), 'PASSWORD_REQUIRED');
      await expectError(openPdf(file, ''), 'PASSWORD_REQUIRED');
      await expectError(openPdf(file, 'nope'), 'PASSWORD_WRONG');
    }
  });

  it('reports unreadable files as CORRUPT', async () => {
    const whole = await makePdf(['A', 'B']);
    const files = [bytesOf(''), bytesOf('hello'), bytesOf('%PDF-1.4 hello'), whole.slice(0, 200), rawPdf(['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[]/Count 0>>'])];
    for (const file of files) await expectError(openPdf(file), 'CORRUPT');
  });

  it('reports a page tree that loops as CORRUPT', async () => {
    await expectError(openPdf(rawPdf(['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[2 0 R]/Count 1>>'])), 'CORRUPT');
  });

  it('finds pages whose /Type is missing', async () => {
    const file = rawPdf(['<</Type/Catalog/Pages 2 0 R>>', '<</Kids[3 0 R 4 0 R]/Count 2>>', '<</Parent 2 0 R/MediaBox[0 0 9 9]>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 9 9]>>']);
    expect((await openPdf(file)).getPageCount()).toBe(2);
  });

  it('does not hide an encryption method it cannot handle behind CORRUPT', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const file = rawPdf(['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[]/Count 0>>', '<</Filter/Adobe.PubSec/V 4>>'], '/Encrypt 3 0 R/ID[<00><00>]');
    await expect(openPdf(file)).rejects.toThrow(/encryption/);
    quiet.mockRestore();
  });
});
