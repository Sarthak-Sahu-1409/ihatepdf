import { PDFArray, PDFCatalog, PDFDict, PDFName, PDFNull, PDFPage, PDFPageLeaf, PDFPageTree, PDFRawStream, PDFRef, PDFStream } from '@cantoo/pdf-lib';
import { addBookmarks, readBookmarks } from './bookmarks.js';
import { destinationsOf } from './destinations.js';
import { isOutOfMemory } from './errors.js';
import { addFields, fieldsOn } from './forms.js';

const INHERITED = ['Resources', 'MediaBox', 'CropBox', 'Rotate'].map((name) => PDFName.of(name));
// These only make sense next to the rest of the source file.
const LEFT_BEHIND = new Set(['Parent', 'B', 'StructParents'].map((name) => PDFName.of(name)));
const [D, DEST, GO_TO, KIDS, LINK, S, SUBTYPE] = ['D', 'Dest', 'GoTo', 'Kids', 'Link', 'S', 'Subtype'].map((name) => PDFName.of(name));

/** A damaged form or bookmark is no reason to refuse the pages. */
function attempt(work, otherwise) {
  try {
    return work();
  } catch (error) {
    if (isOutOfMemory(error)) throw error;
    return otherwise;
  }
}

/**
 * Returns a function that appends pages of `src` to `dest`, in the order given, with their form fields and bookmarks.
 *
 * The library's own copyPages follows links and drags in every page they point to, as hidden dead weight, so one page
 * of a linked document can weigh as much as all of it. Here a link follows its page if that page was copied too, and
 * points nowhere otherwise.
 */
export function pageCopier(src) {
  const destinationOf = destinationsOf(src);
  const bookmarks = attempt(() => readBookmarks(src, destinationOf), []);
  return (dest, indices) => copyPages(src, dest, indices, { destinationOf, bookmarks });
}

function copyPages(src, dest, indices, { destinationOf, bookmarks }) {
  const from = src.context;
  const to = dest.context;
  const pages = src.getPages();
  const copies = indices.map((index) => ({ page: pages[index], ref: to.nextRef() }));
  const mapped = new Map();
  for (const { page, ref } of copies) if (!mapped.has(page.ref)) mapped.set(page.ref, ref);

  const isCopied = (ref) => mapped.has(ref) && from.lookup(ref) instanceof PDFPageLeaf && mapped.get(ref) !== PDFNull;
  const fields = attempt(() => fieldsOn(src, copies.map(({ page }) => page)), null);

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
    for (const [key, value] of dict.entries()) {
      const leads = (key === DEST && dict.get(SUBTYPE) === LINK) || (key === D && dict.get(S) === GO_TO);
      const stays = (leads && attempt(() => destinationOf(value))) || (key === KIDS && fields?.kids.get(dict)) || value;
      copy.set(key, copyValue(stays));
    }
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

  const finish = () => {
    while (queue.length) {
      const [ref, object] = queue.pop();
      to.assign(ref, copyValue(object));
    }
  };
  finish();

  // Complete at once, because what follows looks inside the copies.
  const copyWhole = (value) => {
    const copy = copyValue(value);
    finish();
    return copy;
  };
  if (fields) attempt(() => addFields(dest, fields, { copyRef, copyValue: copyWhole }));
  if (bookmarks.length) attempt(() => addBookmarks(dest, bookmarks, { isCopied, copyValue: copyWhole }));
}
