import { PDFArray, PDFCatalog, PDFDict, PDFName, PDFNull, PDFPage, PDFPageLeaf, PDFPageTree, PDFRawStream, PDFRef, PDFStream } from '@cantoo/pdf-lib';

const INHERITED = ['Resources', 'MediaBox', 'CropBox', 'Rotate'].map((name) => PDFName.of(name));
// These only make sense next to the rest of the source file.
const LEFT_BEHIND = new Set(['Parent', 'B', 'StructParents'].map((name) => PDFName.of(name)));

/**
 * Append pages of `src` to `dest`, in the order given.
 *
 * The library's own copyPages follows links and drags in every page they point to, as hidden dead weight, so one page
 * of a linked document can weigh as much as all of it. Here a link follows its page if that page was copied too, and
 * points nowhere otherwise.
 */
export function copyPages(src, dest, indices) {
  const from = src.context;
  const to = dest.context;
  const pages = src.getPages();
  const copies = indices.map((index) => ({ page: pages[index], ref: to.nextRef() }));
  const mapped = new Map();
  for (const { page, ref } of copies) if (!mapped.has(page.ref)) mapped.set(page.ref, ref);

  // A queue rather than recursion: long chains of objects would overflow the stack.
  const queue = [];

  const copyRef = (ref) => {
    if (mapped.has(ref)) return mapped.get(ref);
    const object = from.lookup(ref);
    const stays = !object || object instanceof PDFPageLeaf || object instanceof PDFPageTree || object instanceof PDFCatalog;
    const target = stays ? PDFNull : to.nextRef();
    mapped.set(ref, target);
    if (!stays) queue.push([target, object]);
    return target;
  };

  const copyDict = (dict) => {
    const copy = PDFDict.withContext(to);
    for (const [key, value] of dict.entries()) copy.set(key, copyValue(value));
    return copy;
  };

  const copyValue = (value) => {
    if (value instanceof PDFRef) return copyRef(value);
    if (value instanceof PDFDict) return copyDict(value);
    if (value instanceof PDFStream) return PDFRawStream.of(copyDict(value.dict), value.getContents());
    if (value instanceof PDFArray) {
      const copy = PDFArray.withContext(to);
      for (const item of value.asArray()) copy.push(copyValue(item));
      return copy;
    }
    return value.clone(to);
  };

  for (const { page, ref } of copies) {
    const entries = new Map(page.node.entries());
    for (const key of INHERITED) {
      const value = page.node.getInheritableAttribute(key);
      if (value) entries.set(key, value);
    }
    const leaf = PDFPageLeaf.fromMapWithContext(new Map(), to);
    for (const [key, value] of entries) if (!LEFT_BEHIND.has(key)) leaf.set(key, copyValue(value));
    to.assign(ref, leaf);
    dest.addPage(PDFPage.of(leaf, ref, dest));
  }

  while (queue.length) {
    const [ref, object] = queue.pop();
    to.assign(ref, copyValue(object));
  }
}
