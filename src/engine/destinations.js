import { PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFString } from '@cantoo/pdf-lib';

const [D, DESTS, KIDS, NAMES] = ['D', 'Dests', 'Kids', 'Names'].map((name) => PDFName.of(name));

const isText = (value) => value instanceof PDFString || value instanceof PDFHexString;
const keyOf = (name) => (name instanceof PDFName ? name.decodeText() : String.fromCharCode(...name.asBytes()));

/** Every place in the file that has a name: name → where it is. */
function namedPlaces({ catalog, context }) {
  const places = new Map();
  const old = catalog.lookup(DESTS);
  if (old instanceof PDFDict) for (const [name, place] of old.entries()) places.set(keyOf(name), place);

  const names = catalog.lookup(NAMES);
  const stack = [names instanceof PDFDict ? names.lookup(DESTS) : undefined];
  const seen = new Set();
  while (stack.length) {
    const node = stack.pop();
    if (!(node instanceof PDFDict) || seen.has(node)) continue;
    seen.add(node);
    const pairs = node.lookup(NAMES);
    if (pairs instanceof PDFArray) {
      for (let i = 0; i + 1 < pairs.size(); i += 2) {
        const name = pairs.lookup(i);
        if (isText(name)) places.set(keyOf(name), pairs.get(i + 1));
      }
    }
    const kids = node.lookup(KIDS);
    if (kids instanceof PDFArray) for (const kid of kids.asArray()) stack.push(context.lookup(kid));
  }
  return places;
}

/**
 * Links and bookmarks lead to [page, ...view], or to a name that stands for it. The names stay behind when pages are
 * copied, so this looks up what they stand for.
 * @returns {(value) => PDFArray | undefined}
 */
export function destinationsOf(doc) {
  let places;
  return (value) => {
    let place = doc.context.lookup(value);
    if (place instanceof PDFName || isText(place)) {
      places ??= namedPlaces(doc);
      place = doc.context.lookup(places.get(keyOf(place)));
    }
    if (place instanceof PDFDict) place = place.lookup(D);
    if (!(place instanceof PDFArray) || !place.size()) return undefined;
    const page = place.get(0);
    if (!(page instanceof PDFNumber)) return place;
    // Some writers count pages instead of pointing at them.
    const ref = doc.getPages()[page.asNumber()]?.ref;
    return ref && doc.context.obj([ref, ...place.asArray().slice(1)]);
  };
}
