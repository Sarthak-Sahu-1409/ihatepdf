import { degrees } from '@cantoo/pdf-lib';
import { AppError } from './errors.js';
import { normaliseRotation, pageRotation } from './geometry.js';
import { checkPages, openPdf, savePdf } from './open.js';

/** { bytes, password, rotations: { [page]: degrees clockwise } } → { bytes } */
export async function rotate({ bytes, password, rotations }, { progress = () => {} } = {}) {
  const pages = Object.keys(rotations).map(Number);
  if (!pages.length) throw new AppError('EMPTY');

  const doc = await openPdf(bytes, password);
  progress(50);
  for (const index of checkPages(doc, pages)) {
    const page = doc.getPage(index);
    page.setRotation(degrees(normaliseRotation(pageRotation(page) + rotations[index])));
  }
  return { bytes: await savePdf(doc) };
}
