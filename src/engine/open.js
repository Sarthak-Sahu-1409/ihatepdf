import { PDFDocument, PDFDict, PDFName, PDFPageLeaf, PDFPageTree, PDFRawStream, PDFRef } from '@cantoo/pdf-lib';
import { AppError, isOutOfMemory } from './errors.js';
import { dropUnused } from './unused.js';

const KIDS = PDFName.of('Kids');
const PAGES = PDFName.of('Pages');

async function load(bytes, password) {
  try {
    // A password (even '') makes the library decrypt. Never use ignoreEncryption: it keeps the scrambled content.
    return await PDFDocument.load(bytes, { password, parseSpeed: Infinity, updateMetadata: false });
  } catch (error) {
    if (error.message === 'NEEDS PASSWORD') throw new AppError('PASSWORD_REQUIRED');
    if (error.message === 'Password incorrect') throw new AppError('PASSWORD_WRONG');
    if (isOutOfMemory(error) || /encryption|crypt/i.test(error.message)) throw error;
    throw new AppError('CORRUPT');
  }
}

async function unlock(bytes, password) {
  try {
    return await load(bytes, password);
  } catch (error) {
    if (error.code !== 'PASSWORD_WRONG') throw error;
    // The file may only have an owner password, so it opens without one.
    return load(bytes, '').catch(() => {
      throw error;
    });
  }
}

/** Some writers leave /Type off page objects. The library skips those pages, so give them their type back. */
function repairPageTree({ context, catalog }) {
  const trees = new Set();

  const repair = (ref) => {
    const node = context.lookup(ref);
    if (!(node instanceof PDFDict)) return ref;
    const isTree = node.has(KIDS);
    const Type = isTree ? PDFPageTree : PDFPageLeaf;
    let typed = node;
    if (!(node instanceof Type)) {
      typed = Type.fromMapWithContext(new Map(node.entries()), context);
      typed.set(PDFName.of('Type'), PDFName.of(isTree ? 'Pages' : 'Page'));
      if (ref instanceof PDFRef) context.assign(ref, typed);
      else ref = context.register(typed);
    }
    if (isTree) {
      if (trees.has(typed)) throw new Error('The page tree loops');
      trees.add(typed);
      const kids = typed.Kids();
      for (let i = 0; i < kids.size(); i++) kids.set(i, repair(kids.get(i)));
    }
    return ref;
  };

  catalog.set(PAGES, repair(catalog.get(PAGES)));
}

/** Compressed streams start with a recognisable header. If most do not, decryption went wrong. */
function assertDecrypted({ context }) {
  if (!context.isDecrypted) return;
  let good = 0;
  let checked = 0;
  for (const [, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || object.dict.get(PDFName.of('Filter')) !== PDFName.of('FlateDecode')) continue;
    // Cross-reference streams are never encrypted, so "decrypting" them always scrambles them.
    if (object.dict.get(PDFName.of('Type')) === PDFName.of('XRef')) continue;
    const [a, b] = object.contents;
    if ((a & 15) === 8 && (a * 256 + b) % 31 === 0) good++;
    if (++checked === 20) break;
  }
  if (good * 2 < checked) throw new Error('Unsupported encryption: the content is still scrambled');
}

/**
 * Open a PDF for editing. The result is always decrypted, so a saved copy opens without a password.
 * @throws {AppError} PASSWORD_REQUIRED | PASSWORD_WRONG | CORRUPT
 */
export async function openPdf(bytes, password) {
  const doc = await unlock(bytes, password ?? '');
  assertDecrypted(doc);
  try {
    repairPageTree(doc);
    if (doc.getPageCount() > 0) return doc;
  } catch (error) {
    if (isOutOfMemory(error)) throw error;
  }
  throw new AppError('CORRUPT');
}

export async function newPdf() {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setProducer('IHatePDF');
  return doc;
}

export function savePdf(doc, { compact = false } = {}) {
  dropUnused(doc);
  return doc.save({
    addDefaultPage: false,
    updateFieldAppearances: false,
    objectsPerTick: Infinity, // no pauses: this runs in a worker
    // Asks for object streams, except in PDF/A-1 files, which forbid them.
    rewrite: compact,
  });
}

/** The viewer already showed these pages, so one that is missing here means the two disagree about a damaged file. */
export function checkPages(doc, pages) {
  const count = doc.getPageCount();
  if (pages.some((page) => !(Number.isInteger(page) && page >= 0 && page < count))) throw new AppError('CORRUPT');
  return pages;
}
