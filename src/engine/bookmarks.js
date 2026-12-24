import { PDFDict, PDFHexString, PDFName, PDFNumber } from '@cantoo/pdf-lib';

const [A, COUNT, D, DEST, FIRST, LAST, NEXT, OUTLINES, PREV, S, TITLE, URI] =
  ['A', 'Count', 'D', 'Dest', 'First', 'Last', 'Next', 'Outlines', 'Prev', 'S', 'Title', 'URI'].map((name) => PDFName.of(name));
const LOOK = ['C', 'F'].map((name) => PDFName.of(name)); // colour, bold and italic
const DEEPEST = 60; // a damaged file can nest without end

/** The bookmarks of a file as a tree: [{ item, place, web, open, children }]. */
export function readBookmarks({ catalog, context }, destinationOf) {
  const seen = new Set();

  const read = (parent, depth) => {
    const list = [];
    for (let item = parent.lookup(FIRST); item instanceof PDFDict && !seen.has(item); item = item.lookup(NEXT)) {
      seen.add(item);
      const action = item.lookup(A);
      const kind = action instanceof PDFDict ? action.lookup(S) : undefined;
      const target = item.get(DEST) ?? (kind === PDFName.of('GoTo') ? action.get(D) : undefined);
      const count = item.lookup(COUNT);
      list.push({
        item,
        place: target && destinationOf(target),
        web: kind === URI ? action : undefined,
        open: count instanceof PDFNumber && count.asNumber() > 0,
        children: depth < DEEPEST ? read(item, depth + 1) : [],
      });
    }
    return list;
  };

  const outlines = context.lookup(catalog.get(OUTLINES));
  return outlines instanceof PDFDict ? read(outlines, 0) : [];
}

/** Leaves out what leads to a page that was not copied. A heading above something that stays leads there instead. */
function thatStay(list, isCopied) {
  return list.flatMap((mark) => {
    const children = thatStay(mark.children, isCopied);
    const lands = mark.place && isCopied(mark.place.get(0));
    if (!lands && !mark.web && !children.length) return [];
    return [{ ...mark, children, place: lands ? mark.place : mark.web ? undefined : children[0].place }];
  });
}

/** Adds the bookmarks that lead to copied pages after those `dest` already has. */
export function addBookmarks(dest, bookmarks, { isCopied, copyValue }) {
  const { catalog, context } = dest;
  const marks = thatStay(bookmarks, isCopied);
  if (!marks.length) return;

  /** Returns how many of them show while everything is as open as it was. */
  const write = (list, parent, parentRef) => {
    const refs = list.map(() => context.nextRef());
    let showing = list.length;
    for (const [i, { item, place, web, open, children }] of list.entries()) {
      const copy = context.obj({ Parent: parentRef });
      const title = item.lookup(TITLE);
      copy.set(TITLE, title ? copyValue(title) : PDFHexString.fromText(''));
      for (const key of LOOK) if (item.has(key)) copy.set(key, copyValue(item.get(key)));
      if (place) copy.set(DEST, copyValue(place));
      else if (web) copy.set(A, copyValue(web));
      if (i) copy.set(PREV, refs[i - 1]);
      if (i + 1 < refs.length) copy.set(NEXT, refs[i + 1]);
      if (children.length) {
        const inside = write(children, copy, refs[i]);
        copy.set(COUNT, context.obj(open ? inside : -inside));
        if (open) showing += inside;
      }
      context.assign(refs[i], copy);
    }
    // Behind the ones of the files before, if there are any.
    const last = parent.get(LAST);
    if (last) {
      parent.lookup(LAST).set(NEXT, refs[0]);
      context.lookup(refs[0]).set(PREV, last);
    } else parent.set(FIRST, refs[0]);
    parent.set(LAST, refs.at(-1));
    return showing;
  };

  let root = catalog.lookup(OUTLINES);
  if (!root) {
    root = context.obj({ Type: 'Outlines', Count: 0 });
    catalog.set(OUTLINES, context.register(root));
  }
  const before = root.lookup(COUNT).asNumber();
  root.set(COUNT, context.obj(before + write(marks, root, catalog.get(OUTLINES))));
}
