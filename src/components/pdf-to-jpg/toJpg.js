import { inLanes, lanesFor } from '../../lib/lanes';
import { AppError, explain } from '../../lib/messages';
import { renderPage } from '../../lib/pdfjs';

const JPEG_QUALITY = 0.9;
const MAX_SIDE = 16_000;
// iPhones and iPads return a blank picture above about 16.7 megapixels. An iPad calls itself a Mac.
const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
const MAX_PIXELS = isIos ? 16_000_000 : 100_000_000;

/**
 * How large a page comes out, in pixels, once kept inside what this browser can draw.
 * @param {{ width: number, height: number }} page at 72 dpi
 */
export function outputSize({ width, height }, dpi) {
  const wanted = dpi / 72;
  const most = Math.min(MAX_SIDE / Math.max(width, height), Math.sqrt(MAX_PIXELS / (width * height)));
  const scale = Math.min(wanted, most);
  return {
    scale,
    dpi: Math.floor(scale * 72 + 0.001),
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
    reduced: most < wanted,
  };
}

const encode = async (canvas, quality) => {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new AppError('TOO_BIG');
  return blob;
};

/** Canvas JPGs say nothing about print size, so other apps would open a 300 dpi page several times too large. */
async function withDpi(blob, dpi) {
  const head = new Uint8Array(await blob.slice(0, 20).arrayBuffer());
  if (String.fromCharCode(...head.subarray(6, 10)) !== 'JFIF') return blob;
  head.set([1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255], 13); // 1 = dots per inch, then across and down
  return new Blob([head, blob.slice(20)], { type: 'image/jpeg' });
}

function shrink(canvas, width) {
  const small = document.createElement('canvas');
  small.width = Math.min(width, canvas.width);
  small.height = Math.max(1, Math.round((canvas.height * small.width) / canvas.width));
  const pen = small.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(canvas, 0, 0, small.width, small.height);
  return small;
}

async function pageToJpg(doc, pageNumber, dpi, previewWidth) {
  const page = await doc.getPage(pageNumber);
  const size = outputSize(page.getViewport({ scale: 1 }), dpi);
  const canvas = await renderPage(doc, pageNumber, { scale: size.scale });
  let small = null;
  try {
    const blob = await withDpi(await encode(canvas, JPEG_QUALITY), size.dpi);
    small = shrink(canvas, previewWidth);
    const preview = await encode(small, 0.85);
    return {
      page: pageNumber,
      blob,
      url: URL.createObjectURL(blob),
      previewUrl: URL.createObjectURL(preview), // full pages take about 35 MB each once decoded, far too much for a grid of them
      width: canvas.width,
      height: canvas.height,
      dpi: size.dpi,
      reduced: size.reduced,
    };
  } finally {
    canvas.width = 0; // gives the memory back now rather than whenever the browser gets round to it
    if (small) small.width = 0;
  }
}

export function releaseImages(images) {
  for (const { url, previewUrl } of images) {
    URL.revokeObjectURL(url);
    URL.revokeObjectURL(previewUrl);
  }
}

/**
 * Turns pages into JPGs, a few at a time.
 * @returns {Promise<object[] | null>} null once `signal` is aborted. Free the result with releaseImages().
 */
export async function pagesToJpg(doc, pages, { dpi, baseName, signal, onProgress }) {
  const digits = Math.max(2, String(doc.numPages).length); // so page-02 sorts before page-10
  const images = new Map();
  let failure = null;

  const pixels = async (pageNumber) => {
    const { width, height } = outputSize((await doc.getPage(pageNumber)).getViewport({ scale: 1 }), dpi);
    return width * height;
  };
  const work = async (pageNumber) => {
    if (signal.aborted || failure) return;
    try {
      const image = await pageToJpg(doc, pageNumber, dpi, pages.length === 1 ? 1000 : 400);
      const suffix = doc.numPages === 1 ? '' : `-page-${String(pageNumber).padStart(digits, '0')}`;
      images.set(pageNumber, { ...image, name: `${baseName}${suffix}.jpg` });
      if (!signal.aborted) onProgress((images.size / pages.length) * 100);
    } catch (error) {
      failure ??= new AppError(explain(error).code, `Page ${pageNumber}`);
    }
  };

  try {
    await inLanes(pages, { lanes: lanesFor(navigator), pixels }, work);
  } catch (error) {
    failure ??= error;
  }
  if (!signal.aborted && !failure) return pages.map((pageNumber) => images.get(pageNumber));
  releaseImages(images.values());
  if (signal.aborted) return null;
  throw failure;
}
