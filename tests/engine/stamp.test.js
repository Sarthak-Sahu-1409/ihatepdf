import { PDFArray, PDFDocument, PDFName } from '@cantoo/pdf-lib';
import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { sign } from '../../src/engine/sign.js';
import { watermark } from '../../src/engine/watermark.js';
import { flag, jpeg, phonePhoto, png, webp } from '../fixtures/images.js';
import { lockedPdf, makePdf } from '../fixtures/pdfs.js';
import { bounds, expectError, offCentre, open, render, textOf } from './helpers.js';
import { codec } from './nodeCodec.js';

const isRed = (r, g, b) => r > 180 && g < 90 && b < 90;
const isBlue = (r, g, b) => b > 180 && r < 90 && g < 90;
const isStamp = (r, g, b) => isRed(r, g, b) || isBlue(r, g, b);

const SHAPES = [0, 90, 180, 270].flatMap((rotate) => [
  { name: `rotation ${rotate}`, rotate },
  { name: `rotation ${rotate}, offset crop`, rotate, crop: [100, 200, 500, 700] },
]);

describe('sign', () => {
  const placement = { page: 0, png: png(flag(200, 80)), x: 0.55, y: 0.1, w: 0.3, h: 0.12, opacity: 1 };

  it.each(SHAPES)('puts the signature upright in its exact spot: $name', async ({ rotate, crop }) => {
    const { bytes } = await sign({ bytes: await makePdf([{ rotate, crop }]), placements: [placement] }, { codec });
    const page = await render(bytes);
    const box = bounds(page, isStamp);
    expect(Math.abs(box.left - 0.55 * page.width)).toBeLessThan(2);
    expect(Math.abs(box.right - 0.85 * page.width)).toBeLessThan(2);
    expect(Math.abs(box.top - 0.1 * page.height)).toBeLessThan(2);
    expect(Math.abs(box.bottom - 0.22 * page.height)).toBeLessThan(2);
    // Upright and not mirrored: blue sits in the top left quarter.
    const blue = bounds(page, isBlue);
    expect(Math.abs(blue.left - box.left)).toBeLessThan(2);
    expect(Math.abs(blue.top - box.top)).toBeLessThan(2);
    expect(Math.abs(blue.right - box.x)).toBeLessThan(2);
    expect(Math.abs(blue.bottom - box.y)).toBeLessThan(2);
  });

  it('is not thrown off by a page that leaves its own scaling and crop behind', async () => {
    for (const content of ['q 0.5 0 0 0.5 40 40 cm 0 0 90 90 re W n', 'Q Q 3 0 0 3 9 9 cm', '2 0 0 2 0 0 cm (a \\) Q) Tj', 'BI /W 1 /H 1 /BPC 8 /CS /G ID Q EI q 2 0 0 2 0 0 cm']) {
      const doc = await PDFDocument.create();
      doc.addPage([600, 400]).node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(content)));
      const { bytes } = await sign({ bytes: await doc.save(), placements: [placement] }, { codec });
      const box = bounds(await render(bytes), isStamp);
      expect([box.left, box.top, box.right, box.bottom].map((v) => Math.round(v / 3))).toEqual([330, 40, 510, 88].map((v) => Math.round(v / 3)));
    }
  });

  it('signs only the chosen page when pages share their contents and resources', async () => {
    const doc = await PDFDocument.load(await makePdf(['A', 'B']));
    const [first, second] = doc.getPages().map((page) => page.node);
    const contents = doc.context.register(doc.context.obj([first.get(PDFName.of('Contents'))].flatMap((ref) => (doc.context.lookup(ref) instanceof PDFArray ? doc.context.lookup(ref).asArray() : [ref]))));
    for (const node of [first, second]) {
      node.set(PDFName.of('Contents'), contents);
      node.set(PDFName.of('Resources'), first.get(PDFName.of('Resources')));
    }
    const { bytes } = await sign({ bytes: await doc.save(), placements: [placement] }, { codec });
    expect(bounds(await render(bytes, 1), isStamp).left).toBeGreaterThan(0);
    expect(bounds(await render(bytes, 2), isStamp).left).toBe(Infinity);
    expect(await textOf(bytes)).toEqual(['A', 'A']);
  });

  it('stores a repeated signature once, and signs a signed file again', async () => {
    const image = png(flag(400, 160));
    const bytes = await makePdf(['A', 'B', 'C']);
    const on = (page, y) => ({ ...placement, png: image.slice(), page, y });
    const first = await sign({ bytes, placements: [on(0, 0.1), on(1, 0.1), on(2, 0.1), on(2, 0.5)] }, { codec });
    const doc = await PDFDocument.load(first.bytes);
    const images = doc.context.enumerateIndirectObjects().filter(([, object]) => object.dict?.get(PDFName.of('Subtype')) === PDFName.of('Image'));
    expect(images).toHaveLength(1);
    const second = await sign({ bytes: first.bytes, placements: [on(0, 0.7)] }, { codec });
    const box = bounds(await render(second.bytes), isStamp);
    expect(box.top / 792).toBeCloseTo(0.1, 2);
    expect(box.bottom / 792).toBeCloseTo(0.82, 2);
  });

  it('honours opacity and transparency', async () => {
    const canvas = createCanvas(100, 100);
    canvas.getContext('2d').fillRect(0, 0, 50, 100);
    const { bytes } = await sign({ bytes: await makePdf([{ size: [200, 200] }]), placements: [{ page: 0, png: png(canvas), x: 0, y: 0, w: 1, h: 1, opacity: 0.5 }] }, { codec });
    const page = await render(bytes);
    expect(Math.abs(page.at(50, 100)[0] - 128)).toBeLessThan(3);
    expect(page.at(150, 100)).toEqual([255, 255, 255]);
  });

  it('works on locked files, and explains itself when it cannot', async () => {
    const { bytes } = await sign({ bytes: lockedPdf(), placements: [placement] }, { codec });
    expect(await textOf(bytes)).toEqual(['HELLO WORLD']);
    const file = await makePdf(['A']);
    await expectError(sign({ bytes: file, placements: [] }, { codec }), 'EMPTY');
    await expectError(sign({ bytes: file, placements: [{ ...placement, page: 3 }] }, { codec }), 'CORRUPT');
    await expectError(sign({ bytes: file, placements: [{ ...placement, png: new Uint8Array([1, 2, 3]) }] }, { codec }), 'NOT_IMAGE');
  });
});

describe('watermark', () => {
  const text = { kind: 'text', text: 'DRAFT', size: 60, color: '#ff0000', opacity: 1, angle: 0, pages: [0] };
  const run = async (page, options) => watermark({ bytes: await makePdf([page]), ...text, ...options }, { codec });

  it.each(SHAPES)('centres text on the page as displayed: $name', async ({ rotate, crop }) => {
    for (const angle of [0, 45, -30, 90]) {
      const { bytes, pageCount } = await run({ rotate, crop }, { angle, text: 'Draft' });
      expect(pageCount).toBe(1);
      const { along, across } = offCentre(await render(bytes, 1, 2), isRed, angle);
      expect(Math.abs(along) / 2).toBeLessThan(1.5);
      expect(Math.abs(across) / 2).toBeLessThan(1.5);

      const [item] = (await (await (await open(bytes)).getPage(1)).getTextContent()).items;
      expect(item.str).toBe('Draft');
      const viewport = (await (await open(bytes)).getPage(1)).getViewport({ scale: 1 });
      const [a, b] = [viewport.transform[0] * item.transform[0] + viewport.transform[2] * item.transform[1], viewport.transform[1] * item.transform[0] + viewport.transform[3] * item.transform[1]];
      expect((Math.atan2(-b, a) * 180) / Math.PI).toBeCloseTo(angle, 3); // canvas y points down
      expect(Math.hypot(a, b)).toBeCloseTo(60, 3);
    }
  });

  it.each(SHAPES)('centres images, sized by the displayed width: $name', async ({ rotate, crop }) => {
    const { bytes } = await run({ rotate, crop }, { kind: 'image', image: png(flag(200, 100)), scale: 0.5 });
    const page = await render(bytes);
    const box = bounds(page, isStamp);
    expect(Math.abs(box.x - page.width / 2)).toBeLessThan(1.5);
    expect(Math.abs(box.y - page.height / 2)).toBeLessThan(1.5);
    expect(Math.abs(box.right - box.left - page.width / 2)).toBeLessThan(2);
    expect(Math.abs(box.bottom - box.top - page.width / 4)).toBeLessThan(2);
    expect(bounds(page, isBlue).left - box.left).toBeLessThan(2);
    expect(bounds(page, isBlue).top - box.top).toBeLessThan(2);
  });

  it('turns images counter-clockwise too', async () => {
    const { bytes } = await run({ size: [400, 400] }, { kind: 'image', image: png(flag(200, 200)), scale: 0.5, angle: 90 });
    const page = await render(bytes);
    expect(isBlue(...page.at(150, 250))).toBe(true); // top left has moved to bottom left
    expect(isRed(...page.at(150, 150))).toBe(true);
  });

  it('keeps text as text when Helvetica has the letters, and draws it otherwise', async () => {
    expect(await textOf((await run('', { text: 'Café – “100 €”' })).bytes)).toEqual(['Café – “100 €”']);
    const { bytes } = await run({ size: [600, 300] }, { text: 'Ω Ж DRAFT', angle: 0 });
    expect(await textOf(bytes)).toEqual(['']);
    const page = await render(bytes, 1, 2);
    const box = bounds(page, isRed);
    expect(Math.abs(box.x / 2 - 300)).toBeLessThan(1.5);
    expect(Math.abs(box.y / 2 - 150)).toBeLessThan(1.5);
    expect((box.bottom - box.top) / 2 / 60).toBeGreaterThan(0.65); // capitals are about 0.72 of the size
    expect((box.bottom - box.top) / 2 / 60).toBeLessThan(0.8);
  });

  it('takes JPEG, phone photos and WebP, whatever they are called', async () => {
    for (const image of [jpeg(flag(300, 200)), phonePhoto(6, 300, 200), webp(flag(300, 200))]) {
      const page = await render((await run({ size: [600, 600] }, { kind: 'image', image, scale: 0.5 })).bytes);
      const box = bounds(page, isStamp);
      expect(Math.abs(box.right - box.left - 300)).toBeLessThan(3);
      expect(Math.abs(box.bottom - box.top - 200)).toBeLessThan(3);
      expect(isBlue(...page.at(200, 225))).toBe(true);
    }
  });

  it('uses real points on pages with a larger unit', async () => {
    const page = await render((await run({ size: [300, 400], unit: 2 }, { text: 'HHH', size: 100 })).bytes);
    const box = bounds(page, isRed);
    expect([page.width, page.height]).toEqual([600, 800]);
    expect(Math.abs(box.bottom - box.top - 70)).toBeLessThan(3); // the stand-in font's capitals are 0.69 of the size, Helvetica's 0.72
  });

  it('stamps the chosen pages once each and says how many', async () => {
    const bytes = await makePdf(['A', 'B', 'C']);
    const out = await watermark({ ...text, bytes, pages: [2, 0, 2] }, { codec });
    expect(out.pageCount).toBe(2);
    expect(await textOf(out.bytes)).toEqual(['ADRAFT', 'B', 'CDRAFT']);
  });

  it('never reports success with nothing stamped', async () => {
    const bytes = await makePdf(['A']);
    await expectError(watermark({ ...text, bytes, pages: [] }, { codec }), 'EMPTY');
    await expectError(watermark({ ...text, bytes, text: '  ' }, { codec }), 'EMPTY');
    await expectError(watermark({ ...text, bytes: lockedPdf({ user: 'x' }) }, { codec }), 'PASSWORD_REQUIRED');
  });
});
