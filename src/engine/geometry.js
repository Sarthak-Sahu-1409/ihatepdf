import { PDFArray, PDFName, PDFNumber } from '@cantoo/pdf-lib';

const LETTER = [0, 0, 612, 792];

/** Corners can come in any order. Returns null for a missing or empty box. */
function readBox(page, name) {
  const { context } = page.node;
  const array = context.lookup(page.node.getInheritableAttribute(PDFName.of(name)));
  if (!(array instanceof PDFArray) || array.size() !== 4) return null;
  const n = array.asArray().map((item) => context.lookup(item));
  if (!n.every((item) => item instanceof PDFNumber)) return null;
  const [a, b, c, d] = n.map((item) => item.asNumber());
  const box = [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
  return box[2] > box[0] && box[3] > box[1] ? box : null;
}

/** What a reader shows: the CropBox, as far as it lies on the MediaBox. */
function visibleBox(page) {
  const media = readBox(page, 'MediaBox') ?? LETTER;
  const crop = readBox(page, 'CropBox');
  if (!crop) return media;
  const box = [Math.max(media[0], crop[0]), Math.max(media[1], crop[1]), Math.min(media[2], crop[2]), Math.min(media[3], crop[3])];
  return box[2] > box[0] && box[3] > box[1] ? box : media;
}

/** The page's own rotation, clockwise: 0, 90, 180 or 270. */
export function pageRotation(page) {
  const value = page.node.context.lookup(page.node.getInheritableAttribute(PDFName.of('Rotate')));
  return value instanceof PDFNumber ? normaliseRotation(value.asNumber()) : 0;
}

/** Any other angle is invalid in a PDF and readers treat it as 0. */
export const normaliseRotation = (degrees) => (degrees % 90 === 0 ? ((degrees % 360) + 360) % 360 : 0);

/** User-space units are 1/72 inch unless the page says otherwise. */
export function userUnit(page) {
  const value = page.node.lookup(PDFName.of('UserUnit'));
  return value instanceof PDFNumber && value.asNumber() > 0 ? value.asNumber() : 1;
}

/**
 * The page as a reader sees it, after cropping and rotation.
 * `matrix` turns displayed coordinates (points, origin bottom left, y up) into the page's own coordinates, so
 * anything drawn after it comes out upright and where the reader expects it.
 * @returns {{ width: number, height: number, matrix: number[] }}
 */
export function displayedPage(page) {
  const [left, bottom, right, top] = visibleBox(page);
  const unit = userUnit(page);
  const s = 1 / unit;
  const across = (right - left) * unit;
  const up = (top - bottom) * unit;
  switch (pageRotation(page)) {
    case 90:
      return { width: up, height: across, matrix: [0, s, -s, 0, right, bottom] };
    case 180:
      return { width: across, height: up, matrix: [-s, 0, 0, -s, right, top] };
    case 270:
      return { width: up, height: across, matrix: [0, -s, s, 0, left, top] };
    default:
      return { width: across, height: up, matrix: [s, 0, 0, s, left, bottom] };
  }
}

/** Apply `inner` first, then `outer`. Matrices are [a b c d e f], as in PDF. */
export function multiply(outer, inner) {
  const [a, b, c, d, e, f] = outer;
  const [g, h, i, j, k, l] = inner;
  return [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
}
