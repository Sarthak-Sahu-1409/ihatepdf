import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef } from '@cantoo/pdf-lib';
import { inflate, pageContent, scanContent } from './content.js';
import { multiply, userUnit } from './geometry.js';

const XOBJECT = PDFName.of('XObject');
const RESOURCES = PDFName.of('Resources');
const SUBTYPE = PDFName.of('Subtype');
const IDENTITY = [1, 0, 0, 1, 0, 0];
const MOST_DRAWS = 1_000_000;
const MOST_CONTENT = 30 * 1024 * 1024;

const isStream = (object, subtype) => object instanceof PDFRawStream && object.dict.get(SUBTYPE) === PDFName.of(subtype);

function matrixOf(dict) {
  const array = dict.lookup(PDFName.of('Matrix'));
  if (!(array instanceof PDFArray) || array.size() !== 6) return IDENTITY;
  const n = array.asArray().map((_, i) => array.lookup(i));
  return n.every((item) => item instanceof PDFNumber) ? n.map((item) => item.asNumber()) : IDENTITY;
}

/**
 * How large each image is drawn, in inches: Map<ref, { width, height }>, the largest use of each.
 * An image is left out if any use of it cannot be measured, such as in a pattern or an annotation. One unreadable page
 * could be drawing any of them, so then nothing is measured.
 */
export function measureImages(doc) {
  const { context } = doc;
  const sizes = new Map();
  const visited = new Set(); // XObject dictionaries whose use has been measured
  const forms = new Map();
  let draws = 0;

  /** Every image drawn by these instructions, as [ref, matrix]. Null if that cannot be worked out. */
  const drawn = (content, resources) => {
    if (!content || content.length > MOST_CONTENT) return null;
    const xobjects = resources?.lookup(XOBJECT);
    if (!(xobjects instanceof PDFDict)) return [];
    const found = [];
    const stack = [];
    let matrix = IDENTITY;
    let whole = true;
    const add = (ref, place) => {
      if (++draws > MOST_DRAWS) whole = false;
      else found.push([ref, place]);
    };
    scanContent(content, (operator, operands) => {
      if (operator === 'q') stack.push(matrix);
      else if (operator === 'Q') matrix = stack.pop() ?? matrix;
      else if (operator === 'cm' && operands.length >= 6) matrix = multiply(matrix, operands.slice(-6));
      else if (operator === 'Do' && whole) {
        const ref = xobjects.get(PDFName.of(String(operands.at(-1)).slice(1)));
        const object = context.lookup(ref);
        if (isStream(object, 'Image')) add(ref, matrix);
        else if (isStream(object, 'Form')) {
          const inner = insideForm(object, resources);
          if (!inner) whole = false;
          else for (const [image, place] of inner) add(image, multiply(matrix, place));
        }
      }
    });
    if (!whole) return null;
    visited.add(xobjects);
    return found;
  };

  const insideForm = (form, outer) => {
    if (!forms.has(form)) {
      forms.set(form, null); // a form that draws itself is broken: give up on it
      const own = form.dict.lookup(RESOURCES);
      const inner = drawn(inflate(form), own instanceof PDFDict ? own : outer);
      const base = matrixOf(form.dict);
      forms.set(form, inner && inner.map(([ref, matrix]) => [ref, multiply(base, matrix)]));
    }
    return forms.get(form);
  };

  for (const page of doc.getPages()) {
    let found = null;
    try {
      const resources = context.lookup(page.node.getInheritableAttribute(RESOURCES));
      found = drawn(pageContent(page), resources instanceof PDFDict ? resources : null);
    } catch {
      // An unreadable form, for example.
    }
    if (!found) return new Map();
    const inch = userUnit(page) / 72;
    for (const [ref, [a, b, c, d]] of found) {
      const size = sizes.get(ref) ?? { width: 0, height: 0 };
      sizes.set(ref, { width: Math.max(size.width, Math.hypot(a, b) * inch), height: Math.max(size.height, Math.hypot(c, d) * inch) });
    }
  }

  // Images that something else can draw as well: a pattern, an annotation, a form no page uses.
  for (const xobjects of allXObjects(context)) {
    if (!visited.has(xobjects)) for (const ref of xobjects.values()) sizes.delete(ref);
  }
  return sizes;
}

function* allXObjects(context) {
  const stack = context.enumerateIndirectObjects().map(([, object]) => object);
  while (stack.length) {
    const object = stack.pop();
    const dict = object instanceof PDFRawStream ? object.dict : object;
    if (dict instanceof PDFDict) {
      const xobjects = dict.has(XOBJECT) && dict.lookup(XOBJECT);
      if (xobjects instanceof PDFDict) yield xobjects;
      stack.push(...dict.values().filter((value) => !(value instanceof PDFRef)));
    } else if (dict instanceof PDFArray) stack.push(...dict.asArray().filter((value) => !(value instanceof PDFRef)));
  }
}
