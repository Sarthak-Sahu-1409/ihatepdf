import { PDFDocument, PDFName } from '@cantoo/pdf-lib';
import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it, vi } from 'vitest';
import { imagesToPdf } from '../../src/engine/imagesToPdf.js';
import { flag, jpeg, phonePhoto, png, webp } from '../fixtures/images.js';
import { bounds, expectError, render, viewportsOf } from './helpers.js';
import { codec } from './nodeCodec.js';

const isBlue = (r, g, b) => b > 180 && r < 90 && g < 90;
const isInk = (r, g, b) => r < 90 || (g < 90 && b < 90);
const convert = (images, options) => imagesToPdf({ images: images.map((bytes, i) => ({ name: `${i}.jpg`, bytes, type: 'image/jpeg' })), page: 'fit', margin: 0, ...options }, { codec });

const storedImages = async (bytes) =>
  (await PDFDocument.load(bytes)).context
    .enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter((object) => object.dict?.get(PDFName.of('Subtype')) === PDFName.of('Image'));

describe('imagesToPdf', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('shows EXIF orientation %i the right way up, without re-encoding', async (orientation) => {
    const photo = phonePhoto(orientation, 300, 200, { bigEndian: orientation % 2 === 0 });
    const { bytes } = await convert([photo]);
    const page = await render(bytes);
    expect([page.width, page.height]).toEqual([144, 96]);
    expect(isBlue(...page.at(5, 5))).toBe(true);
    const blue = bounds(page, isBlue);
    expect(Math.abs(blue.right - 72)).toBeLessThan(2);
    expect(Math.abs(blue.bottom - 48)).toBeLessThan(2);
    const [stored] = await storedImages(bytes);
    expect(Buffer.from(stored.contents).equals(Buffer.from(photo))).toBe(true);
  });

  it('makes one page per image, sized to it at 150 dpi and at most 14 inches', async () => {
    const { bytes, pageCount } = await convert([png(flag(300, 600)), jpeg(flag(4200, 2100)), webp(flag(150, 150))], { margin: 40 });
    expect(pageCount).toBe(3);
    expect((await viewportsOf(bytes)).map((v) => [Math.round(v.width), Math.round(v.height)])).toEqual([[144, 288], [1008, 504], [72, 72]]);
  });

  it('centres images inside the margins, on paper that follows their orientation', async () => {
    const { bytes } = await convert([jpeg(flag(400, 200)), jpeg(flag(200, 400)), phonePhoto(6, 200, 400)], { page: 'a4', margin: 36 });
    expect((await viewportsOf(bytes)).map((v) => [Math.round(v.width), Math.round(v.height)])).toEqual([[842, 595], [595, 842], [595, 842]]);
    for (const [number, w, h] of [[1, 841.89, 595.28], [2, 595.28, 841.89], [3, 595.28, 841.89]]) {
      const box = bounds(await render(bytes, number), isInk);
      const scale = Math.min((w - 72) / (number === 1 ? 400 : 200), (h - 72) / (number === 1 ? 200 : 400));
      expect(Math.abs(box.x - w / 2)).toBeLessThan(1.5);
      expect(Math.abs(box.y - h / 2)).toBeLessThan(1.5);
      expect(Math.abs(box.right - box.left - (number === 1 ? 400 : 200) * scale)).toBeLessThan(2);
    }
    expect((await viewportsOf((await convert([jpeg(flag(9, 10))], { page: 'letter' })).bytes))[0]).toMatchObject({ width: 612, height: 792 });
  });

  it('puts plain PNGs in as they are, and keeps transparency on white', async () => {
    const plain = png(flag(300, 200));
    const clear = createCanvas(100, 100);
    clear.getContext('2d').fillRect(0, 0, 50, 100);
    const { bytes } = await convert([plain, png(clear)]);
    const page = await render(bytes, 2);
    expect(page.at(10, 20)).toEqual([0, 0, 0]);
    expect(page.at(40, 20)).toEqual([255, 255, 255]);
    expect(isBlue(...(await render(bytes, 1)).at(5, 5))).toBe(true);
  });

  it('names every image that failed', async () => {
    const heic = new Uint8Array(Buffer.from('\0\0\0\x18ftypheic\0\0\0\0', 'latin1'));
    const good = { name: 'good.png', bytes: png(flag(9, 9)), type: 'image/png' };
    const bad = (name, bytes) => ({ name, bytes, type: '' });
    const run = (...images) => imagesToPdf({ images, page: 'fit', margin: 0 }, { codec });
    await expectError(run(good, bad('a.heic', heic), good, bad('b.heic', heic)), 'IMAGE_UNSUPPORTED', 'a.heic, b.heic');
    await expectError(run(bad('notes.txt', new Uint8Array(50))), 'NOT_IMAGE', 'notes.txt');
    await expectError(run(bad('cut.png', good.bytes.slice(0, 60))), 'NOT_IMAGE', 'cut.png');
    await expectError(run(), 'EMPTY');
  });

  it('says so when memory runs out', async () => {
    const full = { ...codec, decodeImage: async () => { throw new RangeError('Array buffer allocation failed'); } };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expectError(imagesToPdf({ images: [{ name: 'big.webp', bytes: webp(flag(9, 9)), type: 'image/webp' }], page: 'fit' }, { codec: full }), 'TOO_BIG', 'big.webp');
    quiet.mockRestore();
  });
});
