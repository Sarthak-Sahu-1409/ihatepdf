import { PDFDocument, PDFHexString, PDFName, PDFRawStream, StandardFonts } from '@cantoo/pdf-lib';
import { zlibSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { compress } from '../../src/engine/compress.js';
import { deflatePixels, unpredict } from '../../src/engine/lossless.js';
import { measureImages } from '../../src/engine/measure.js';
import { openPdf } from '../../src/engine/open.js';
import { shrinkPixels } from '../../src/engine/resample.js';
import { grayOf, photo, rgba } from '../fixtures/photo.js';
import { lockedPdf, makePdf } from '../fixtures/pdfs.js';
import { expectError, render, textOf } from './helpers.js';
import { codec } from './nodeCodec.js';

const key = PDFName.of;
const picture = photo(1200, 900);
let camera; // a high-quality JPEG, as a phone saves it

beforeAll(async () => {
  camera = await codec.encodeJpeg(rgba(picture), { quality: 95 });
});

const jpegDict = { ColorSpace: 'DeviceRGB', Filter: 'DCTDecode', Width: 1200, Height: 900 };

/**
 * A document with a line of text and images on each page.
 * @param {Array<Array<{ bytes, dict, at: [x, y, w, h], id }>>} pages images with the same id are stored once
 */
async function withImages(pages, { save, edit } = {}) {
  const doc = await PDFDocument.create();
  const { context } = doc;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const stored = new Map();
  const add = (bytes, dict) => context.register(PDFRawStream.of(context.obj({ Type: 'XObject', Subtype: 'Image', BitsPerComponent: 8, ...dict }), bytes));
  pages.forEach((images, n) => {
    const page = doc.addPage([600, 800]);
    page.drawText(`Page ${n + 1}`, { font, size: 20, x: 20, y: 770 });
    images.forEach(({ bytes, dict, at, id, mask }, i) => {
      const ref = stored.get(id) ?? add(bytes, { ...dict, ...(mask && { SMask: add(mask.bytes, mask.dict) }) });
      if (id) stored.set(id, ref);
      page.node.newXObject('Im', ref);
      const name = page.node.Resources().lookup(key('XObject')).keys()[i];
      const [x, y, w, h] = at;
      page.node.addContentStream(context.register(context.stream(`q ${w} 0 0 ${h} ${x} ${y} cm ${name} Do Q`)));
    });
  });
  await edit?.(doc);
  return doc.save({ useObjectStreams: false, ...save });
}

const imagesIn = async (bytes) =>
  (await PDFDocument.load(bytes)).context
    .enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter((object) => object.dict?.get(key('Subtype')) === key('Image'))
    .map((object) => ({ contents: object.contents, dict: object.dict, width: object.dict.lookup(key('Width')).asNumber(), height: object.dict.lookup(key('Height')).asNumber() }));

/** Average difference per colour value, from 0 to 255. */
async function difference(a, b, page = 1) {
  const [one, two] = [await render(a, page), await render(b, page)];
  expect([one.width, one.height]).toEqual([two.width, two.height]);
  let sum = 0;
  for (let i = 0; i < one.data.length; i++) sum += Math.abs(one.data[i] - two.data[i]);
  return sum / one.data.length;
}

describe('compress', () => {
  it('makes image-heavy files smaller at every level, in order, and keeps them looking the same', async () => {
    const bytes = await withImages([[{ bytes: camera, dict: jpegDict, at: [50, 200, 300, 225] }]]);
    const out = {};
    for (const level of ['light', 'balanced', 'max']) {
      out[level] = await compress({ bytes, level }, { codec });
      expect(out[level]).toMatchObject({ before: bytes.length, after: out[level].bytes.length, imagesFound: 1, imagesShrunk: 1, unchanged: false });
      expect(await textOf(out[level].bytes)).toEqual(['Page 1']);
      expect(await difference(bytes, out[level].bytes)).toBeLessThan(3);
    }
    expect(out.max.after).toBeLessThan(out.balanced.after * 0.8);
    expect(out.balanced.after).toBeLessThan(out.light.after * 0.8);
    expect(out.light.after).toBeLessThan(bytes.length * 0.6);
  });

  it('keeps the pixels that the drawn size needs, and no more', async () => {
    const at = (w, h) => [50, 50, w, h];
    const small = await compress({ bytes: await withImages([[{ bytes: camera, dict: jpegDict, at: at(144, 108) }]]), level: 'balanced' }, { codec });
    expect((await imagesIn(small.bytes))[0]).toMatchObject({ width: 300, height: 225 }); // 2 inches at 150 dpi
    const large = await compress({ bytes: await withImages([[{ bytes: camera, dict: jpegDict, at: at(600, 450) }]]), level: 'balanced' }, { codec });
    expect((await imagesIn(large.bytes))[0]).toMatchObject({ width: 1200, height: 900 }); // 8.3 inches would need 1250
  });

  it.each([
    ['RGB', () => ({ bytes: zlibSync(picture.data), dict: { ColorSpace: 'DeviceRGB', Filter: 'FlateDecode' } })],
    ['RGB with a PNG predictor', () => { const { bytes, dict } = deflatePixels(picture.data, 1200, 900, 3); return { bytes, dict: { ColorSpace: 'DeviceRGB', ...dict } }; }],
    ['uncompressed gray', () => ({ bytes: grayOf(picture), dict: { ColorSpace: 'DeviceGray' } })],
    ['inverted gray', () => ({ bytes: zlibSync(grayOf(picture)), dict: { ColorSpace: 'DeviceGray', Filter: 'FlateDecode', Decode: [1, 0] } })],
    ['a palette', () => ({ bytes: zlibSync(grayOf(picture)), dict: { ColorSpace: ['Indexed', 'DeviceRGB', 255, PDFHexString.of(Array.from({ length: 256 }, (_, i) => [i, 255 - i, 128].map((v) => v.toString(16).padStart(2, '0')).join('')).join(''))], Filter: 'FlateDecode' } })],
    ['a JPEG inside Flate', () => ({ bytes: zlibSync(camera), dict: { ColorSpace: 'DeviceRGB', Filter: ['FlateDecode', 'DCTDecode'] } })],
  ])('shrinks images stored as %s without changing their colours', async (_, make) => {
    const { bytes: data, dict } = make();
    const bytes = await withImages([[{ bytes: data, dict: { ...dict, Width: 1200, Height: 900 }, at: [50, 200, 300, 225] }]]);
    const out = await compress({ bytes, level: 'balanced' }, { codec });
    expect(out).toMatchObject({ imagesFound: 1, imagesShrunk: 1, unchanged: false });
    expect(out.after).toBeLessThan(bytes.length / 2);
    expect(await difference(bytes, out.bytes)).toBeLessThan(3);
  });

  it('keeps transparency, and does not count the mask as an image', async () => {
    const alpha = Uint8Array.from({ length: 1200 * 900 }, (_, i) => (i % 1200 < 600 ? 255 : 0));
    const mask = { bytes: zlibSync(alpha), dict: { ColorSpace: 'DeviceGray', Filter: 'FlateDecode', Width: 1200, Height: 900 } };
    const bytes = await withImages([[{ bytes: camera, dict: jpegDict, mask, at: [50, 200, 300, 225] }]]);
    const out = await compress({ bytes, level: 'max' }, { codec });
    expect(out).toMatchObject({ imagesFound: 1, imagesShrunk: 1 });
    const page = await render(out.bytes);
    expect(page.at(300, 500)).toEqual([255, 255, 255]);
    expect(page.at(100, 500)).not.toEqual([255, 255, 255]);
    expect(await difference(bytes, out.bytes)).toBeLessThan(3);
  });

  it('leaves alone what it cannot redo safely', async () => {
    const at = [50, 200, 300, 225];
    const raw = zlibSync(picture.data);
    const flate = { ColorSpace: 'DeviceRGB', Filter: 'FlateDecode', Width: 1200, Height: 900 };
    const cmyk = camera.slice();
    const frame = cmyk.findIndex((byte, i) => byte === 0xff && (cmyk[i + 1] === 0xc0 || cmyk[i + 1] === 0xc2));
    cmyk[frame + 9] = 4;
    const cases = {
      'colour-key transparency': { bytes: raw, dict: { ...flate, Mask: [250, 255, 250, 255, 250, 255] } },
      CMYK: { bytes: cmyk, dict: { ...jpegDict, ColorSpace: 'DeviceCMYK' } },
      'spot colour': { bytes: zlibSync(grayOf(picture)), dict: { ...flate, ColorSpace: ['Separation', 'Gold', 'DeviceRGB', { FunctionType: 2, Domain: [0, 1], C0: [1, 1, 1], C1: [1, 0, 0], N: 1 }] } },
      'JPEG 2000': { bytes: camera, dict: { ...jpegDict, Filter: 'JPXDecode' } },
      'raw RGB in a JPEG': { bytes: camera, dict: { ...jpegDict, DecodeParms: { ColorTransform: 0 } } },
      'wrong size in the PDF': { bytes: camera, dict: { ...jpegDict, Width: 600 } },
      'too little data': { bytes: raw, dict: { ...flate, Height: 2000 } },
      'premultiplied colour': { bytes: camera, dict: jpegDict, mask: { bytes: raw, dict: { ColorSpace: 'DeviceGray', Filter: 'FlateDecode', Width: 1200, Height: 900, Matte: [0, 0, 0] } } },
    };
    for (const [name, image] of Object.entries(cases)) {
      const out = await compress({ bytes: await withImages([[{ ...image, at }]]), level: 'max' }, { codec });
      expect({ name, found: out.imagesFound, shrunk: out.imagesShrunk, skipped: out.imagesSkipped }).toEqual({ name, found: 1, shrunk: 0, skipped: 1 });
      const kept = (await imagesIn(out.bytes)).some(({ contents }) => Buffer.from(contents).equals(Buffer.from(image.bytes)));
      expect({ name, kept }).toEqual({ name, kept: true });
    }
  });

  it('handles an image used on several pages once', async () => {
    let encoded = 0;
    const counting = { ...codec, check: async () => {}, encodeJpeg: (...args) => (encoded++, codec.encodeJpeg(...args)) };
    const image = { bytes: camera, dict: jpegDict, id: 'logo' };
    const bytes = await withImages([[{ ...image, at: [0, 0, 72, 54] }], [{ ...image, at: [0, 0, 288, 216] }], [{ ...image, at: [0, 0, 72, 54] }]]);
    const out = await compress({ bytes, level: 'balanced' }, { codec: counting });
    expect(encoded).toBe(1);
    expect(out).toMatchObject({ imagesFound: 1, imagesShrunk: 1 });
    expect((await imagesIn(out.bytes))[0].width).toBe(600); // the largest use: 4 inches at 150 dpi
  });

  it('gives the same file whether pictures are done one by one or several at once', async () => {
    const soft = { bytes: zlibSync(new Uint8Array(1200 * 900).fill(120)), dict: { ColorSpace: 'DeviceGray', Filter: 'FlateDecode', Width: 1200, Height: 900 } };
    const pages = Array.from({ length: 6 }, (_, i) => [{ bytes: camera.slice(), dict: jpegDict, mask: i % 2 ? soft : undefined, at: [0, 0, 144, 108] }]);
    const bytes = await withImages(pages);
    const alone = await compress({ bytes, level: 'balanced' }, { codec });
    const values = [];
    const together = await compress({ bytes, level: 'balanced' }, { codec: { ...codec, lanes: 4 }, progress: (value) => values.push(value) });
    expect(together).toEqual(alone);
    expect(together.imagesShrunk).toBe(6);
    expect(values).toEqual([...values].sort((a, b) => a - b));
  });

  it('returns the original bytes when there is nothing to gain', async () => {
    const first = await compress({ bytes: await withImages([[{ bytes: camera, dict: jpegDict, at: [0, 0, 144, 108] }]]), level: 'max' }, { codec });
    const again = await compress({ bytes: first.bytes, level: 'light' }, { codec });
    expect(again).toMatchObject({ before: first.after, after: first.after, imagesFound: 1, imagesShrunk: 0, imagesSkipped: 0, unchanged: true });
    expect(again.bytes).toBe(first.bytes);
  });

  it('works on locked files, and the result opens without a password', async () => {
    const plain = await withImages([[{ bytes: camera, dict: jpegDict, at: [0, 0, 144, 108] }]]);
    const doc = await PDFDocument.load(plain);
    doc.encrypt({ userPassword: 'secret', ownerPassword: 'owner', permissions: {} });
    const out = await compress({ bytes: await doc.save(), password: 'secret', level: 'balanced' }, { codec });
    expect(out.unchanged).toBe(false);
    expect(await textOf(out.bytes)).toEqual(['Page 1']);
    expect(await difference(plain, out.bytes)).toBeLessThan(3);
  });

  it('compresses plain text and drops what nothing uses', async () => {
    const bytes = await withImages([[]], {
      edit: (doc) => {
        const { context } = doc;
        context.register(PDFRawStream.of(context.obj({}), new Uint8Array(50_000).map(() => Math.random() * 256)));
        doc.getPage(0).node.addContentStream(context.register(context.stream('% nothing to see here\n'.repeat(2000))));
      },
    });
    const out = await compress({ bytes, level: 'light' }, { codec });
    expect(out).toMatchObject({ imagesFound: 0, imagesShrunk: 0, unchanged: false });
    expect(out.after).toBeLessThan(5000);
    expect(await textOf(out.bytes)).toEqual(['Page 1']);
  });

  it('reports failures instead of pretending there was nothing to do', async () => {
    const bytes = await withImages([[{ bytes: camera, dict: jpegDict, at: [0, 0, 144, 108] }]]);
    const offline = { ...codec, check: async () => { throw new TypeError('Failed to fetch dynamically imported module'); } };
    await expect(compress({ bytes, level: 'max' }, { codec: offline })).rejects.toThrow(/fetch/);
    await expectError(compress({ bytes: lockedPdf({ user: 'x' }), level: 'max' }, { codec }), 'PASSWORD_REQUIRED');
    await expectError(compress({ bytes: new Uint8Array(9), level: 'max' }, { codec }), 'CORRUPT');
  });

  it('carries on when one image fails', async () => {
    const bytes = await withImages([[{ bytes: camera, dict: jpegDict, at: [0, 0, 144, 108] }, { bytes: camera.slice(), dict: jpegDict, at: [0, 300, 144, 108] }]]);
    let calls = 0;
    const flaky = { ...codec, decodeJpeg: async (data) => { if (calls++ === 0) throw new RangeError('out of memory'); return codec.decodeJpeg(data); }, check: async () => {} };
    expect(await compress({ bytes, level: 'max' }, { codec: flaky })).toMatchObject({ imagesFound: 2, imagesShrunk: 1, unchanged: false });
  });
});

describe('measureImages', () => {
  const measure = async (bytes) => {
    const doc = await openPdf(bytes);
    return [...measureImages(doc)].map(([, { width, height }]) => [Number(width.toFixed(3)), Number(height.toFixed(3))]);
  };
  const image = { bytes: new Uint8Array(3), dict: { ColorSpace: 'DeviceRGB', Width: 1, Height: 1 } };

  it('follows rotation, nesting and forms', async () => {
    const bytes = await withImages([[{ ...image, at: [0, 0, 72, 144] }]], {
      edit: (doc) => {
        const { context } = doc;
        const page = doc.getPage(0).node;
        const ref = page.Resources().lookup(key('XObject')).values()[0];
        const form = context.register(context.stream('q 0 2 -1 0 0 0 cm /Pic Do Q', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 9, 9], Matrix: [10, 0, 0, 10, 0, 0], Resources: { XObject: { Pic: ref } } }));
        page.setXObject(key('Fm'), form);
        page.addContentStream(context.register(context.stream('q 36 0 0 36 5 5 cm /Fm Do Q')));
      },
    });
    // In the form: 36 x 10 x 2 points wide by 36 x 10 x 1 high.
    expect(await measure(bytes)).toEqual([[10, 5]]);
  });

  it('gives no size for an image that an annotation can draw too', async () => {
    const bytes = await withImages([[{ ...image, at: [0, 0, 72, 72] }]], {
      edit: (doc) => {
        const ref = doc.getPage(0).node.Resources().lookup(key('XObject')).values()[0];
        doc.context.register(doc.context.stream('/Pic Do', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 9, 9], Resources: { XObject: { Pic: ref } } }));
      },
    });
    expect(await measure(bytes)).toEqual([]);
  });

  it('is not confused by strings, comments and inline images', async () => {
    const doc = await PDFDocument.load(await withImages([[{ ...image, at: [0, 0, 72, 72] }]]));
    const page = doc.getPage(0).node;
    page.addContentStream(doc.context.register(doc.context.stream('(9 0 0 9 0 0 cm \\) /Im Do) Tj % 9 0 0 9 0 0 cm\nBI /W 2 /H 1 /BPC 8 /CS /G ID \x01 EI\x02 9 0 0 9 0 0 cm\nEI <39> Tj')));
    expect(await measure(await doc.save())).toEqual([[1, 1]]);
  });
});

describe('pixels', () => {
  it('averages when shrinking', () => {
    const data = Uint8Array.from([0, 100, 200, 100, 50, 150, 0, 0]);
    expect([...shrinkPixels({ data, width: 4, height: 2 }, 2, 1, 1).data]).toEqual([75, 75]);
    const flat = shrinkPixels({ data: new Uint8Array(1000 * 7 * 3).fill(201), width: 1000, height: 7 }, 333, 3, 3);
    expect(flat.data.length).toBe(333 * 3 * 3);
    expect([...new Set(flat.data)]).toEqual([201]);
  });

  it('restores what it filtered, for every PNG filter', () => {
    const { data, width, height } = photo(40, 30);
    const { bytes } = deflatePixels(data, width, height, 3);
    expect(bytes.length).toBeLessThan(zlibSync(data).length);
    for (let filter = 0; filter < 5; filter++) {
      const stride = width * 3;
      const rows = new Uint8Array((stride + 1) * height);
      for (let y = 0; y < height; y++) {
        rows[y * (stride + 1)] = filter;
        for (let x = 0; x < stride; x++) {
          const at = (dx, dy) => (x - dx * 3 < 0 || y - dy < 0 ? 0 : data[(y - dy) * stride + x - dx * 3]);
          const [a, b, c] = [at(1, 0), at(0, 1), at(1, 1)];
          const p = a + b - c;
          const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
          const guess = [0, a, b, Math.floor((a + b) / 2), pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
          rows[y * (stride + 1) + 1 + x] = data[y * stride + x] - guess;
        }
      }
      expect(Buffer.from(unpredict(rows, { predictor: 15, colors: 3, bits: 8, columns: width })).equals(Buffer.from(data))).toBe(true);
    }
  });
});

describe('text documents', () => {
  it('come out readable at every level', async () => {
    const bytes = await makePdf(['ONE', 'TWO']);
    for (const level of ['light', 'balanced', 'max']) {
      expect(await textOf((await compress({ bytes, level }, { codec })).bytes)).toEqual(['ONE', 'TWO']);
    }
  });
});
