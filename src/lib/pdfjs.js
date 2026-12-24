import workerUrl from './pdfWorker.js?worker&url';
import { AppError } from './messages';

let loading = null;

/** pdf.js is large, so it is not part of the first page load. */
function loadPdfjs() {
  loading ??= import('pdfjs-dist').then(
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

/**
 * pdf.js 5.4 keeps one page count for all open documents: that of the last one opened. A 5-page file would refuse
 * page 2 as soon as a 1-page file is opened next to it. The count is only read while getPage is being called.
 */
function keepOwnPageCount(doc, { PagesMapper }) {
  const getPage = doc.getPage.bind(doc);
  doc.getPage = (pageNumber) => {
    PagesMapper.instance.pagesNumber = doc.numPages;
    return getPage(pageNumber);
  };
}

/**
 * Lets the browser itself decode the JPEGs in a PDF, which is several times faster. pdf.js 5.4 leaves this off in every
 * Chrome because of two bugs. Later releases use it wherever they still support Chrome, which is from 125, and
 * pdfWorker.js takes care of the one that is still there.
 */
const chrome = Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1]);
const DECODING = chrome ? { isImageDecoderSupported: chrome >= 125 } : {};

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

/** What a merged or split copy loses. Failing to find out is not a reason to refuse the file. */
export async function extrasOf(doc) {
  const [fields, outline] = await Promise.all([doc.getFieldObjects(), doc.getOutline()].map((p) => p.catch(() => null)));
  return { fields: Object.keys(fields ?? {}).length > 0, bookmarks: (outline ?? []).length > 0 };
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
  const task = lib.getDocument({ ...ASSETS, ...DECODING, data: bytes.slice(), password, verbosity: 0, worker: mine.worker });
  returnWorkerOnDestroy(task, mine);
  try {
    const doc = await task.promise;
    keepOwnPageCount(doc, lib);
    const allowed = await doc.getPermissions();
    const { MODIFY_CONTENTS, ASSEMBLE } = lib.PermissionFlag;
    const restricted = allowed !== null && !(allowed.includes(MODIFY_CONTENTS) && allowed.includes(ASSEMBLE));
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
