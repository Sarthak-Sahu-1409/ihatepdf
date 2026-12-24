import { pageCopier } from './copyPages.js';
import { AppError } from './errors.js';
import { drawFieldValues } from './forms.js';
import { checkPages, newPdf, openPdf, savePdf } from './open.js';

/** { bytes, password, groups: number[][] } → { parts: Uint8Array[] }, one PDF per group */
export async function split({ bytes, password, groups }, { progress = () => {} } = {}) {
  if (!groups.length || groups.some((pages) => !pages.length)) throw new AppError('EMPTY');

  const src = await openPdf(bytes, password);
  checkPages(src, groups.flat());
  await drawFieldValues(src);
  const copyPages = pageCopier(src);
  progress(20);

  const parts = [];
  for (const pages of groups) {
    const out = await newPdf();
    copyPages(out, pages);
    parts.push(await savePdf(out, { compact: true }));
    progress(20 + (parts.length / groups.length) * 80);
  }
  return { parts };
}
