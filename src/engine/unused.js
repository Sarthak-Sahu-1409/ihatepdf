import { PDFArray, PDFDict, PDFInvalidObject, PDFName, PDFRef, PDFStream } from '@cantoo/pdf-lib';

/** Delete objects nothing refers to: leftovers of earlier edits, old encryption settings, cross-reference streams. */
export function dropUnused({ context }) {
  const { Root, Info, ID, Encrypt } = context.trailerInfo;
  const used = new Set();
  const stack = [Root, Info, ID, Encrypt];
  while (stack.length) {
    let object = stack.pop();
    if (object instanceof PDFRef) {
      if (used.has(object)) continue;
      used.add(object);
      object = context.lookup(object);
    }
    // The library keeps what it cannot parse as raw bytes, which may refer to anything.
    if (object instanceof PDFInvalidObject) return;
    if (object instanceof PDFStream) {
      // The length is written into the stream itself on saving.
      for (const [key, value] of object.dict.entries()) if (key !== PDFName.of('Length')) stack.push(value);
    } else if (object instanceof PDFDict) stack.push(...object.values());
    else if (object instanceof PDFArray) for (const value of object.asArray()) stack.push(value);
  }
  for (const [ref] of context.enumerateIndirectObjects()) if (!used.has(ref)) context.delete(ref);
}
