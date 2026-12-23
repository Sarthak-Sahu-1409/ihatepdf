import { PDFDocument, PDFHexString, PDFName, PDFRawStream } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import { merge } from '../../src/engine/merge.js';
import { rotate } from '../../src/engine/rotate.js';
import { split } from '../../src/engine/split.js';
import { lockedPdf, makePdf } from '../fixtures/pdfs.js';
import { drawnText, expectError, open, textOf, viewportsOf } from './helpers.js';

/** Every page links to every page, and carries `weight` bytes of its own. */
async function linkedPdf(count, weight = 0) {
  const doc = await PDFDocument.load(await makePdf(Array.from({ length: count }, (_, i) => `P${i}`)));
  const { context } = doc;
  const pages = doc.getPages();
  for (const page of pages) {
    const links = pages.map((target) => context.register(context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 50, 50], Dest: [target.ref, 'Fit'] })));
    page.node.set(PDFName.of('Annots'), context.obj(links));
    const ballast = PDFRawStream.of(context.obj({}), new Uint8Array(weight).map(() => Math.random() * 256));
    page.node.set(PDFName.of('PieceInfo'), context.register(ballast));
  }
  return doc.save();
}

const linkTargets = async (bytes) => {
  const doc = await open(bytes);
  const links = await (await doc.getPage(1)).getAnnotations();
  return Promise.all(links.map(({ dest }) => (dest?.[0] ? doc.getPageIndex(dest[0]) : null)));
};

describe('merge', () => {
  it('keeps the page order that was asked for, across files', async () => {
    const files = [
      { name: 'a.pdf', bytes: await makePdf(['A0', 'A1', 'A2']), pages: [2, 0] },
      { name: 'b.pdf', bytes: await makePdf(['B0', 'B1']), pages: [1] },
      { name: 'c.pdf', bytes: await makePdf(['C0']), pages: [] },
      { name: 'a.pdf', bytes: await makePdf(['A0', 'A1', 'A2']), pages: [1, 1] },
    ];
    const { bytes, pageCount } = await merge({ files });
    expect(await textOf(bytes)).toEqual(['A2', 'A0', 'B1', 'A1', 'A1']);
    expect(pageCount).toBe(5);
  });

  it('keeps the text of locked files', async () => {
    const files = [
      { name: 'bank.pdf', bytes: lockedPdf({ text: 'STATEMENT' }), pages: [0] },
      { name: 'contract.pdf', bytes: await makePdf(['CONTRACT'], { password: 'secret', objectStreams: true }), password: 'secret', pages: [0] },
    ];
    expect(await textOf((await merge({ files })).bytes)).toEqual(['STATEMENT', 'CONTRACT']);
  });

  it('keeps page size and rotation, also when they come from the page tree', async () => {
    const doc = await PDFDocument.load(await makePdf([{ label: 'A', size: [300, 500] }]));
    const page = doc.getPage(0).node;
    const tree = page.Parent();
    tree.set(PDFName.of('Rotate'), doc.context.obj(90));
    tree.set(PDFName.of('MediaBox'), page.get(PDFName.of('MediaBox')));
    page.delete(PDFName.of('MediaBox'));
    const [{ width, height, rotation }] = await viewportsOf((await merge({ files: [{ name: 'a', bytes: await doc.save(), pages: [0] }] })).bytes);
    expect([width, height, rotation]).toEqual([500, 300, 90]);
  });

  it('keeps links between pages pointing at the right page', async () => {
    const files = [
      { name: 'cover.pdf', bytes: await makePdf(['COVER']), pages: [] },
      { name: 'linked.pdf', bytes: await linkedPdf(3), pages: [2, 0, 1] },
    ];
    expect(await linkTargets((await merge({ files })).bytes)).toEqual([1, 2, 0]);
  });

  it('names the file that failed', async () => {
    const good = { name: 'good.pdf', bytes: await makePdf(['A']), pages: [0] };
    const run = (file) => merge({ files: [good, { name: 'bad.pdf', pages: [0], ...file }] });
    await expectError(run({ bytes: lockedPdf({ user: 'x' }) }), 'PASSWORD_REQUIRED', 'bad.pdf');
    await expectError(run({ bytes: lockedPdf({ user: 'x' }), password: 'y' }), 'PASSWORD_WRONG', 'bad.pdf');
    await expectError(run({ bytes: new Uint8Array(20) }), 'CORRUPT', 'bad.pdf');
    await expectError(run({ bytes: good.bytes, pages: [7] }), 'CORRUPT', 'bad.pdf');
  });

  it('refuses to make an empty file', async () => {
    await expectError(merge({ files: [] }), 'EMPTY');
    await expectError(merge({ files: [{ name: 'a', bytes: await makePdf(['A']), pages: [] }] }), 'EMPTY');
  });
});

describe('forms', () => {
  /** A filled-in form that leaves drawing the answers to the reader. */
  async function filledForm(answers) {
    const doc = await PDFDocument.load(await makePdf(['FORM']));
    for (const [i, answer] of answers.entries()) {
      const field = doc.getForm().createTextField(`field${i}`);
      field.addToPage(doc.getPage(0), { x: 50, y: 600 - i * 50, width: 200, height: 30, borderWidth: 0 });
      field.acroField.setValue(PDFHexString.fromText(answer));
      for (const widget of field.acroField.getWidgets()) widget.dict.delete(PDFName.of('AP'));
    }
    return doc.save({ updateFieldAppearances: false });
  }

  it('keeps answers visible after copying', async () => {
    const bytes = await filledForm(['Jane Doe', '']);
    const merged = (await merge({ files: [{ name: 'form.pdf', bytes, pages: [0] }] })).bytes;
    const [part] = (await split({ bytes, groups: [[0]] })).parts;
    expect([await drawnText(merged), await drawnText(part)]).toEqual(['FORM|Jane Doe', 'FORM|Jane Doe']);
  });

  it('never replaces letters it does not have with question marks', async () => {
    const { bytes } = await merge({ files: [{ name: 'form.pdf', bytes: await filledForm(['Привет']), pages: [0] }] });
    expect(await drawnText(bytes)).not.toContain('?');
  });
});

describe('split', () => {
  it('makes one file per group, in the order given', async () => {
    const { parts } = await split({ bytes: await makePdf(['A', 'B', 'C', 'D']), groups: [[0], [3, 1], [2]] });
    expect(await Promise.all(parts.map(textOf))).toEqual([['A'], ['D', 'B'], ['C']]);
  });

  it('works on locked files', async () => {
    const { parts } = await split({ bytes: await makePdf(['A', 'B'], { password: 'secret' }), password: 'secret', groups: [[1]] });
    expect(await textOf(parts[0])).toEqual(['B']);
  });

  it('does not carry the rest of a linked document along', async () => {
    const bytes = await linkedPdf(10, 20_000);
    const { parts } = await split({ bytes, groups: [[4]] });
    expect(bytes.length).toBeGreaterThan(200_000);
    expect(parts[0].length).toBeLessThan(25_000);
    expect(await linkTargets(parts[0])).toEqual([null, null, null, null, 0, null, null, null, null, null]);
  });

  it('refuses empty groups', async () => {
    const bytes = await makePdf(['A']);
    await expectError(split({ bytes, groups: [] }), 'EMPTY');
    await expectError(split({ bytes, groups: [[0], []] }), 'EMPTY');
  });
});

describe('rotate', () => {
  it('adds to the rotation the page already has', async () => {
    const bytes = await makePdf(['A', { label: 'B', rotate: 90 }, { label: 'C', rotate: 270 }, { label: 'D', rotate: -90 }, { label: 'E', rotate: 180 }]);
    const out = await rotate({ bytes, rotations: { 0: 90, 1: 90, 2: 180, 3: -90 } });
    expect((await viewportsOf(out.bytes)).map((v) => v.rotation)).toEqual([90, 180, 90, 180, 180]);
    expect(await textOf(out.bytes)).toEqual(['A', 'B', 'C', 'D', 'E']);
  });

  it('works on locked files', async () => {
    const out = await rotate({ bytes: lockedPdf(), rotations: { 0: 90 } });
    expect(await textOf(out.bytes)).toEqual(['HELLO WORLD']);
    expect((await viewportsOf(out.bytes))[0].rotation).toBe(90);
  });

  it('needs at least one page', async () => {
    await expectError(rotate({ bytes: await makePdf(['A']), rotations: {} }), 'EMPTY');
  });
});
