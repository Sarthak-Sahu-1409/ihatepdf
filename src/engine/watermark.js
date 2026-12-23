import { StandardFonts } from '@cantoo/pdf-lib';
import { AppError } from './errors.js';
import { INK } from './helveticaBoldInk.js';
import { drawImage, embedImage, embedPixels } from './images.js';
import { checkPages, openPdf, savePdf } from './open.js';
import { concat, opacityState, stampPage } from './stamp.js';
import { stampLine } from './stampLine.js';

/** @returns {number[]} red, green, blue from 0 to 1 */
function parseColor(hex) {
  const digits = /^#([0-9a-f]{6})$/i.exec(hex ?? '')?.[1] ?? '000000';
  return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16) / 255);
}

/** The box around the visible ink, in points, with the text starting at 0,0. Null if there is no ink. */
function measure(font, text, size) {
  let x = 0;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const char of text) {
    const ink = INK[char];
    if (ink) {
      box[0] = Math.min(box[0], x + ink[0]);
      box[1] = Math.min(box[1], ink[1]);
      box[2] = Math.max(box[2], x + ink[2]);
      box[3] = Math.max(box[3], ink[3]);
    }
    x += font.widthOfTextAtSize(char, 1000); // one at a time: readers do not kern this text either
  }
  return box[2] > box[0] ? box.map((value) => (value * size) / 1000) : null;
}

/** Each stamp draws itself centred on 0,0: draw({ resource, width }) → instructions, where width is the displayed page's. */
async function textStamp(doc, { text, size, color }, codec) {
  const line = stampLine(text);
  if (!line) throw new AppError('EMPTY');

  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const known = new Set(font.getCharacterSet());
  if ([...line].every((char) => known.has(char.codePointAt(0)))) {
    const box = measure(font, line, size);
    if (!box) throw new AppError('EMPTY');
    const [left, bottom, right, top] = box;
    const start = [1, 0, 0, 1, -(left + right) / 2, -(bottom + top) / 2];
    return ({ resource }) =>
      `${concat(start)}\n${parseColor(color).join(' ')} rg\nBT /${resource('Font', font.ref)} ${size} Tf ${font.encodeText(line)} Tj ET`;
  }

  // Helvetica has no Hindi, Chinese or emoji, so let the browser draw those with a font that does.
  const drawn = await codec.drawText(line, { size, color });
  if (!drawn) throw new AppError('EMPTY');
  const image = await embedPixels(doc, drawn.pixels, codec);
  return ({ resource }) => drawImage(resource('XObject', image.ref), image, -drawn.width / 2, -drawn.height / 2, drawn.width, drawn.height);
}

async function imageStamp(doc, { image: bytes, scale }, codec) {
  const image = await embedImage(doc, bytes, codec);
  return ({ resource, width }) => {
    const w = width * scale;
    const h = (w * image.height) / image.width;
    return drawImage(resource('XObject', image.ref), image, -w / 2, -h / 2, w, h);
  };
}

/**
 * { bytes, password, pages, opacity, angle, kind:'text', text, size, color }
 * { bytes, password, pages, opacity, angle, kind:'image', image, scale } → { bytes, pageCount }
 * `angle` is counter-clockwise as the reader sees it. The stamp sits in the middle of the displayed page.
 */
export async function watermark(payload, { codec, progress = () => {} } = {}) {
  const { bytes, password, opacity, angle = 0, kind } = payload;
  const pages = [...new Set(payload.pages)];
  if (!pages.length) throw new AppError('EMPTY');

  const doc = await openPdf(bytes, password);
  checkPages(doc, pages);
  progress(30);

  const stamp = await (kind === 'image' ? imageStamp : textStamp)(doc, payload, codec);
  const [cos, sin] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
  const state = doc.context.register(opacityState(doc, opacity));

  for (const [i, index] of pages.entries()) {
    stampPage(doc, doc.getPage(index), ({ width, height, resource }) =>
      [
        '/Artifact BMC', // tells screen readers to skip it
        `/${resource('ExtGState', state)} gs`,
        concat([cos, sin, -sin, cos, width / 2, height / 2]),
        stamp({ resource, width }),
        'EMC',
      ].join('\n'),
    );
    progress(30 + ((i + 1) / pages.length) * 50);
  }
  return { bytes: await savePdf(doc), pageCount: pages.length };
}
