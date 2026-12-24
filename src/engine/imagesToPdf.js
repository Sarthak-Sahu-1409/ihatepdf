import { AppError, isOutOfMemory, toAppError } from './errors.js';
import { drawImage, embedImage } from './images.js';
import { newPdf, savePdf } from './open.js';
import { stampPage } from './stamp.js';

const PAPER = { a4: [595.28, 841.89], letter: [612, 792] };
const FIT_DPI = 150;
const FIT_LONGEST = 14 * 72;
const [SMALLEST, LARGEST] = [3, 14400]; // points; readers may refuse smaller or larger pages

/** @returns {{ page: [number, number], box: [x, y, width, height] }} in points */
export function layout({ width, height }, page, margin = 0) {
  if (!PAPER[page]) {
    const [short, long] = [Math.min(width, height), Math.max(width, height)];
    const scale = Math.min(Math.max(Math.min(72 / FIT_DPI, FIT_LONGEST / long), SMALLEST / short), LARGEST / long);
    const size = [width, height].map((side) => Math.max(SMALLEST, side * scale));
    return { page: size, box: [0, 0, ...size] };
  }
  const [short, long] = PAPER[page];
  const [w, h] = width > height ? [long, short] : [short, long];
  const edge = Math.min(Math.max(0, margin), short / 2 - 36); // always leave an inch to draw on
  const scale = Math.min((w - 2 * edge) / width, (h - 2 * edge) / height);
  const [drawnW, drawnH] = [width * scale, height * scale];
  return { page: [w, h], box: [(w - drawnW) / 2, (h - drawnH) / 2, drawnW, drawnH] };
}

/**
 * { images:[{ name, bytes, type }], page:'fit'|'a4'|'letter', margin } → { bytes, pageCount }
 * 'fit' makes each page the size of its image, so `margin` only applies to paper sizes.
 */
export async function imagesToPdf({ images, page = 'fit', margin = 0 }, { codec, progress = () => {} } = {}) {
  if (!images.length) throw new AppError('EMPTY');

  const doc = await newPdf();
  const failures = [];
  for (const [i, { name, bytes, type }] of images.entries()) {
    try {
      const image = await embedImage(doc, bytes, codec, type);
      const { page: size, box } = layout(image, page, margin);
      stampPage(doc, doc.addPage(size), ({ resource }) => drawImage(resource('XObject', image.ref), image, ...box));
    } catch (error) {
      if (isOutOfMemory(error)) throw toAppError(error, name);
      failures.push({ name, code: toAppError(error).code });
    }
    progress(((i + 1) / images.length) * 90);
  }

  if (failures.length) {
    const codes = new Set(failures.map((failure) => failure.code));
    const code = codes.size === 1 ? failures[0].code : codes.has('UNKNOWN') ? 'UNKNOWN' : 'IMAGE_UNSUPPORTED';
    throw new AppError(code, failures.map((failure) => failure.name).join(', '));
  }
  return { bytes: await savePdf(doc, { compact: true }), pageCount: images.length };
}
