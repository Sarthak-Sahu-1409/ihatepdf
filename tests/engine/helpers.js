import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';
import { expect } from 'vitest';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

// The same stand-in fonts the app gives pdf.js, so text has the shape people see.
const standardFontDataUrl = fileURLToPath(new URL('../../node_modules/pdfjs-dist/standard_fonts/', import.meta.url)).replaceAll('\\', '/');

/** Open the output the way a reader would, without a password. */
export const open = (bytes) => pdfjs.getDocument({ data: bytes.slice(), standardFontDataUrl, disableFontFace: true, verbosity: 0 }).promise;

export async function textOf(bytes) {
  const doc = await open(bytes);
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    pages.push(items.map((item) => item.str).join(''));
  }
  return pages;
}

/** Everything a reader writes on the page, including what form fields and annotations draw. */
export async function drawnText(bytes, pageNumber = 1) {
  const page = await (await open(bytes)).getPage(pageNumber);
  const { fnArray, argsArray } = await page.getOperatorList();
  const shown = argsArray.filter((_, i) => fnArray[i] === pdfjs.OPS.showText).map(([glyphs]) => glyphs.map((glyph) => glyph.unicode ?? '').join(''));
  return shown.filter(Boolean).join('|');
}

export async function viewportsOf(bytes) {
  const doc = await open(bytes);
  return Promise.all(Array.from({ length: doc.numPages }, async (_, i) => (await doc.getPage(i + 1)).getViewport({ scale: 1 })));
}

/** Draw a page as a reader would see it. */
export async function render(bytes, pageNumber = 1, scale = 1) {
  const page = await (await open(bytes)).getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
  const context = canvas.getContext('2d');
  await page.render({ canvasContext: context, viewport, background: '#ffffff' }).promise;
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const at = (x, y) => [...data.subarray((y * canvas.width + x) * 4, (y * canvas.width + x) * 4 + 3)];
  return { width: canvas.width, height: canvas.height, data, at };
}

/** The box around every pixel that passes the test, in pixels from the top left. */
export function bounds({ width, height, data }, test) {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (!test(data[i], data[i + 1], data[i + 2])) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + 1);
      bottom = Math.max(bottom, y + 1);
    }
  }
  return { left, top, right, bottom, x: (left + right) / 2, y: (top + bottom) / 2 };
}

/**
 * How far the middle of tilted ink lies from the middle of the page, measured along the ink's own axes. The upright box
 * around tilted letters is no use here: its corners are empty, so it is not centred on the text.
 * @param {number} angle counter-clockwise, in degrees
 */
export function offCentre({ width, height, data }, test, angle) {
  const [cos, sin] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
  let [left, low, right, high] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < width * height; i++) {
    if (!test(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])) continue;
    const x = (i % width) + 0.5 - width / 2;
    const y = height / 2 - Math.floor(i / width) - 0.5;
    const [along, across] = [x * cos + y * sin, y * cos - x * sin];
    left = Math.min(left, along);
    right = Math.max(right, along);
    low = Math.min(low, across);
    high = Math.max(high, across);
  }
  return { along: (left + right) / 2, across: (low + high) / 2 };
}

/** The worker sends a missing detail as null. */
export async function expectError(promise, code, detail = null) {
  const error = await promise.then(() => null, (reason) => reason);
  expect({ name: error?.name, code: error?.code, detail: error?.detail ?? null }).toEqual({ name: 'AppError', code, detail });
}
