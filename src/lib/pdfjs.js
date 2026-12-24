import workerUrl from './pdfWorker.js?worker&url';
import { AppError } from './messages';

let loading = null;

/**
 * pdf.js is large, so it is not part of the first page load.
 * "legacy" brings along what older browsers lack. Without it, only browsers from 2026 could open a PDF.
 */
function loadPdfjs() {
  loading ??= import('pdfjs-dist/legacy/build/pdf.mjs').then(
    (lib) => {
      lib.GlobalWorkerOptions.workerSrc = workerUrl;
      return lib;
    },
    (error) => {
      loading = null; // so the next file is a new chance
      throw error;
    },
  );
  return loading;
}

/** Fetches what opening a PDF takes, so the first page shows sooner. If it fails, opening the PDF says why. */
export function warmUp() {
  loadPdfjs()
    .then(() => fetch(workerUrl))
    .catch(() => {});
}

// Served by the pdfjsAssets plugin in vite.config.js. Needed for CJK text, unembedded fonts and JPEG 2000 scans.
const ASSETS = {
  cMapUrl: '/pdfjs/cmaps/',
  cMapPacked: true,
  standardFontDataUrl: '/pdfjs/standard_fonts/',
  wasmUrl: '/pdfjs/wasm/',
};

// The browser decodes the photos in a PDF, which is several times faster. Not Safari: it applies colour profiles that a PDF
// reader has to ignore, and pdfWorker.js cannot switch that off there.
const isSafari = /AppleWebKit\//.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent);

const shapes = new WeakMap(); // doc → width divided by height, of its first pages
const MEASURED = 100; // looking up every page of a book would hold up the work

/** Without the shapes, sheets would change height once their picture arrives, and move away from under the pointer. */
async function measure(doc) {
  const shape = async (_, i) => {
    try {
      const { width, height } = (await doc.getPage(i + 1)).getViewport({ scale: 1 });
      return width / height;
    } catch {
      return undefined; // an unreadable page shows its own message where it is drawn
    }
  };
  shapes.set(doc, await Promise.all(Array.from({ length: Math.min(doc.numPages, MEASURED) }, shape)));
}

/** Width divided by height of a page, before it is drawn. Pages far down are taken to be like the first. */
export function shapeOf(doc, pageNumber) {
  const known = shapes.get(doc);
  return known?.[pageNumber - 1] ?? known?.[0] ?? 1 / 1.414;
}

let shared = null; // { worker, users }

/** One worker serves every open PDF. Starting one takes a third of a second, so fifteen files would wait for fifteen. */
function borrowWorker(lib) {
  shared ??= { worker: new lib.PDFWorker({ verbosity: 0 }), users: 0 };
  const mine = shared;
  mine.users++;
  return mine;
}

/** Closes the PDF, and the worker with it once nobody uses it. A worker that ran out of memory never answers, so do not wait for long. */
function returnWorkerOnDestroy(task, mine) {
  const destroy = task.destroy.bind(task);
  let closing = null;
  task.destroy = () => {
    closing ??= (async () => {
      const last = --mine.users === 0;
      if (last && shared === mine) shared = null;
      await Promise.race([destroy().catch(() => {}), new Promise((done) => setTimeout(done, 2000))]);
      if (last) mine.worker.destroy();
    })();
    return closing;
  };
}

/**
 * Open a PDF for viewing.
 * @param {Uint8Array} bytes left untouched; pdf.js gets its own copy
 * @returns {Promise<{ doc, restricted: boolean }>} restricted: the author limited editing
 * @throws {AppError} PASSWORD_REQUIRED | PASSWORD_WRONG | CORRUPT
 */
export async function openForViewing(bytes, password) {
  const lib = await loadPdfjs();
  const mine = borrowWorker(lib);
  const task = lib.getDocument({ ...ASSETS, isImageDecoderSupported: !isSafari, data: bytes.slice(), password, verbosity: 0, worker: mine.worker });
  returnWorkerOnDestroy(task, mine);
  try {
    const doc = await task.promise;
    const [allowed] = await Promise.all([doc.getPermissions(), measure(doc)]);
    const { MODIFY_CONTENTS, ASSEMBLE } = lib.PermissionFlag;
    const restricted = allowed !== null && !(allowed.has(MODIFY_CONTENTS) && allowed.has(ASSEMBLE));
    return { doc, restricted };
  } catch (error) {
    task.destroy();
    if (error?.name === 'PasswordException') {
      throw new AppError(error.code === lib.PasswordResponses.INCORRECT_PASSWORD ? 'PASSWORD_WRONG' : 'PASSWORD_REQUIRED');
    }
    if (error?.name === 'InvalidPDFException') throw new AppError('CORRUPT');
    throw error;
  }
}

/**
 * Draw one page to a new canvas.
 * @param {object} size either { width } in CSS pixels (drawn for the screen's pixel density) or { scale } (1 = 72 dpi)
 */
export async function renderPage(doc, pageNumber, { width, scale, rotation = 0 }) {
  const page = await doc.getPage(pageNumber);
  const turned = (page.rotate + rotation) % 360;
  const natural = page.getViewport({ scale: 1, rotation: turned });
  const density = width ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const viewport = page.getViewport({ scale: width ? (width / natural.width) * density : scale, rotation: turned });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  await page.render({ canvas, viewport, background: '#ffffff' }).promise;
  page.cleanup();
  return canvas;
}
