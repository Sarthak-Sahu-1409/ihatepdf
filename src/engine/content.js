import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, decodePDFRawStream } from '@cantoo/pdf-lib';
import { unzlibSync } from 'fflate';

const FILTER = PDFName.of('Filter');
const PARMS = PDFName.of('DecodeParms');
const FLATE = PDFName.of('FlateDecode');

/** The filters of a stream as [{ name, parms }], in the order they are undone. */
export function filtersOf(dict) {
  const filter = dict.lookup(FILTER);
  const parms = dict.lookup(PARMS);
  if (filter instanceof PDFName) return [{ name: filter, parms: parms instanceof PDFDict ? parms : null }];
  if (!(filter instanceof PDFArray)) return [];
  return filter.asArray().map((_, i) => {
    const own = parms instanceof PDFArray ? parms.lookup(i) : null;
    return { name: filter.lookup(i), parms: own instanceof PDFDict ? own : null };
  });
}

/** Undo the given filters, without predictors. Throws on a filter the library does not know, such as an image codec. */
export function inflate(stream, filters = filtersOf(stream.dict)) {
  if (!filters.length) return stream.contents;
  if (filters.length === 1 && filters[0].name === FLATE) {
    try {
      return unzlibSync(stream.contents);
    } catch {
      // Damaged streams are common. The library's slower decoder saves what it can.
    }
  }
  const { context } = stream.dict;
  const dict = context.obj({ Filter: filters.map((f) => f.name), DecodeParms: filters.map((f) => f.parms ?? context.obj({})) });
  return decodePDFRawStream(PDFRawStream.of(dict, stream.contents)).decode();
}

/** A page's drawing instructions as one byte array, or null if part of it cannot be read. */
export function pageContent(page) {
  const contents = page.node.lookup(PDFName.of('Contents'));
  const streams = contents instanceof PDFArray ? contents.asArray().map((_, i) => contents.lookup(i)) : [contents];
  try {
    const parts = streams.filter((stream) => stream instanceof PDFRawStream).map((stream) => inflate(stream));
    const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length + 1, 0));
    let offset = 0;
    for (const part of parts) {
      joined.set(part, offset);
      offset += part.length;
      joined[offset++] = 10; // streams are separate words
    }
    return joined;
  } catch {
    return null;
  }
}

const WHITE = new Set([0, 9, 10, 12, 13, 32]);
const DELIMITER = new Set([...'()<>[]{}/%'].map((char) => char.charCodeAt(0)));
const isRegular = (byte) => byte !== undefined && !WHITE.has(byte) && !DELIMITER.has(byte);
const code = (char) => char.charCodeAt(0);

/**
 * Walk through drawing instructions, calling visit(operator, operands) for each.
 * Operands are numbers and names ('/Im1'). Strings are skipped, and arrays are flattened.
 */
export function scanContent(bytes, visit) {
  let i = 0;
  let operands = [];

  const word = () => {
    const start = i;
    while (isRegular(bytes[i])) i++;
    return String.fromCharCode(...bytes.subarray(start, Math.min(i, start + 1000)));
  };

  const skipString = () => {
    for (let depth = 0; i < bytes.length; i++) {
      if (bytes[i] === code('\\')) i++;
      else if (bytes[i] === code('(')) depth++;
      else if (bytes[i] === code(')') && --depth === 0) break;
    }
    i++;
  };

  // Inline image data can contain anything, so EI only counts between spaces and with plain text after it.
  const skipInlineImage = () => {
    for (; i < bytes.length; i++) {
      if (bytes[i] !== code('E') || bytes[i + 1] !== code('I') || !WHITE.has(bytes[i - 1]) || isRegular(bytes[i + 2])) continue;
      if (bytes.subarray(i + 2, i + 12).every((byte) => WHITE.has(byte) || (byte >= 32 && byte < 127))) break;
    }
    i += 2;
  };

  while (i < bytes.length) {
    const byte = bytes[i];
    if (WHITE.has(byte)) i++;
    else if (byte === code('%')) while (i < bytes.length && bytes[i] !== 10 && bytes[i] !== 13) i++;
    else if (byte === code('(')) skipString();
    else if (byte === code('<') && bytes[i + 1] !== code('<')) {
      while (i < bytes.length && bytes[i] !== code('>')) i++;
      i++;
    } else if (byte === code('/')) {
      i++;
      operands.push(`/${word().replace(/#([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))}`);
    } else if (DELIMITER.has(byte)) i++;
    else {
      const text = word();
      const number = Number(text);
      if (!Number.isNaN(number)) operands.push(number);
      else {
        if (text === 'ID') skipInlineImage();
        else visit(text, operands);
        operands = [];
      }
    }
  }
}

/**
 * How far a page's instructions leave the graphics state from where it started.
 * `missing`: Q without a q before it. `open`: q that is never closed.
 */
export function graphicsBalance(bytes) {
  let depth = 0;
  let missing = 0;
  scanContent(bytes, (operator) => {
    if (operator === 'q') depth++;
    else if (operator === 'Q') {
      if (depth) depth--;
      else missing++;
    }
  });
  return { missing, open: depth };
}

export const numberIn = (dict, key) => {
  const value = dict.lookup(PDFName.of(key));
  return value instanceof PDFNumber ? value.asNumber() : undefined;
};
