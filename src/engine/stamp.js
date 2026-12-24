import { PDFArray, PDFDict, PDFName, PDFRef } from '@cantoo/pdf-lib';
import { graphicsBalance, pageContent } from './content.js';
import { displayedPage } from './geometry.js';

/** Rounded, because PDF numbers cannot have an exponent. */
const num = (value) => String(Number(value.toFixed(6)));

export const concat = (matrix) => `${matrix.map(num).join(' ')} cm`;

/**
 * Draw on top of a page, in displayed coordinates: points, origin at the bottom left of what the reader sees, whatever
 * the page's rotation or crop.
 *
 *   stampPage(doc, page, ({ width, height, resource }) => `/${resource('XObject', imageRef)} Do`)
 *
 * resource(kind, object) adds a resource to this page only and returns its name.
 */
export function stampPage(doc, page, draw) {
  const { context } = doc;
  const { width, height, matrix } = displayedPage(page);

  // Pages often share their resources and their list of contents, so change copies.
  const shared = context.lookup(page.node.getInheritableAttribute(PDFName.of('Resources')));
  const resources = PDFDict.fromMapWithContext(new Map(shared instanceof PDFDict ? shared.entries() : []), context);
  const own = new Map();
  const resource = (kind, object) => {
    const key = PDFName.of(kind);
    if (!own.has(kind)) {
      const existing = resources.lookup(key);
      own.set(kind, PDFDict.fromMapWithContext(new Map(existing instanceof PDFDict ? existing.entries() : []), context));
      resources.set(key, own.get(kind));
    }
    const dict = own.get(kind);
    let n = 1;
    while (dict.has(PDFName.of(`Stamp${n}`))) n++;
    dict.set(PDFName.of(`Stamp${n}`), object);
    return `Stamp${n}`;
  };

  const drawing = draw({ width, height, resource });

  // Undo whatever the page leaves behind, or a page that never closes its own scaling would scale the stamp too.
  const content = pageContent(page);
  const { missing, open } = content ? graphicsBalance(content) : { missing: 0, open: 0 };
  const before = context.register(context.stream('q\n'.repeat(1 + missing)));
  const after = context.register(context.flateStream(`${'\nQ'.repeat(1 + open)}\nq\n${concat(matrix)}\n${drawing}\nQ\n`));

  const contents = page.node.get(PDFName.of('Contents'));
  const existing = context.lookup(contents);
  const list = existing instanceof PDFArray ? existing.asArray() : contents instanceof PDFRef && existing ? [contents] : [];
  page.node.set(PDFName.of('Contents'), context.obj([before, ...list, after]));
  page.node.set(PDFName.of('Resources'), resources);
}

/** Clamped to 0-1. Anything that is not a number means fully visible. */
export function opacityState(doc, opacity) {
  const value = Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : 1;
  return doc.context.obj({ Type: 'ExtGState', ca: value, CA: value });
}
