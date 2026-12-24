import { pageCopier } from './copyPages.js';
import { AppError, toAppError } from './errors.js';
import { drawFieldValues } from './forms.js';
import { checkPages, newPdf, openPdf, savePdf } from './open.js';

/** { files:[{ name, bytes, password, pages }] } → { bytes, pageCount } */
export async function merge({ files }, { progress = () => {} } = {}) {
  if (!files.some((file) => file.pages.length)) throw new AppError('EMPTY');

  const out = await newPdf();
  for (const [index, { name, bytes, password, pages }] of files.entries()) {
    progress((index / files.length) * 90);
    if (!pages.length) continue;
    try {
      const src = await openPdf(bytes, password);
      checkPages(src, pages);
      await drawFieldValues(src);
      pageCopier(src)(out, pages);
    } catch (error) {
      throw toAppError(error, name);
    }
  }
  progress(90);
  return { bytes: await savePdf(out, { compact: true }), pageCount: out.getPageCount() };
}
