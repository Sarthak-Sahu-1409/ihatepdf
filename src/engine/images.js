import { PngEmbedder } from '@cantoo/pdf-lib';
import { unzlibSync } from 'fflate';
import { AppError, isOutOfMemory } from './errors.js';
import { multiply } from './geometry.js';
import { deflatePixels } from './lossless.js';
import { concat } from './stamp.js';

const ascii = (bytes, start, end) => String.fromCharCode(...bytes.subarray(start, end));

/** Look at the content, not the file name: people rename WebP files to .jpg all the time. */
export function imageKind(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (ascii(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'webp';
  if (ascii(bytes, 4, 8) === 'ftyp') return /^(hei|hev|mif1|msf1)/.test(ascii(bytes, 8, 12)) ? 'heic' : 'other';
  if (/^(GIF8|BM|II\*\0|MM\0\*)/.test(ascii(bytes, 0, 4))) return 'other';
  return null;
}

const ORIENTATION = 0x0112;

function exifOrientation(bytes, start, end) {
  if (ascii(bytes, start, start + 6) !== 'Exif\0\0') return 1;
  const tiff = new DataView(bytes.buffer, bytes.byteOffset + start + 6, end - start - 6);
  const little = tiff.getUint16(0) === 0x4949;
  const directory = tiff.getUint32(4, little);
  const count = tiff.getUint16(directory, little);
  for (let i = 0; i < count; i++) {
    const entry = directory + 2 + i * 12;
    if (tiff.getUint16(entry, little) !== ORIENTATION) continue;
    const value = tiff.getUint16(entry + 8, little);
    return value >= 1 && value <= 8 ? value : 1;
  }
  return 1;
}

/** @returns {{ width, height, bits, components, orientation, adobe: number | null } | null} null: not a usable JPEG */
export function readJpeg(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let orientation = 1;
  let adobe = null;
  let i = 2;
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === 0xff) {
      i++; // padding
      continue;
    }
    const start = i + 4;
    const end = i + 2 + view.getUint16(i + 2);
    if (end > bytes.length) return null;
    if (marker === 0xe1 && orientation === 1) {
      try {
        orientation = exifOrientation(bytes, start, end);
      } catch {
        // A damaged EXIF block says nothing about the picture itself.
      }
    } else if (marker === 0xee && ascii(bytes, start, start + 5) === 'Adobe') {
      adobe = bytes[start + 11];
    } else if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const [height, width] = [view.getUint16(start + 1), view.getUint16(start + 3)];
      if (!width || !height) return null;
      return { width, height, bits: bytes[start], components: bytes[start + 5], orientation, adobe, coding: marker };
    }
    i = end;
  }
  return null;
}

/**
 * Where the stored picture's unit square has to go to be the right way up, per EXIF orientation 1-8.
 * Drawing it turned keeps the original JPEG data, so nothing is lost to re-encoding.
 */
export const UPRIGHT = [
  null,
  [1, 0, 0, 1, 0, 0],
  [-1, 0, 0, 1, 1, 0],
  [-1, 0, 0, -1, 1, 1],
  [1, 0, 0, -1, 0, 1],
  [0, -1, -1, 0, 1, 1],
  [0, -1, 1, 0, 0, 1],
  [0, 1, 1, 0, 0, 0],
  [0, 1, -1, 0, 1, 0],
];

const addImage = ({ context }, bytes, dict) =>
  context.register(context.stream(bytes, { Type: 'XObject', Subtype: 'Image', BitsPerComponent: 8, ...dict }));

const SPACE = { 1: 'DeviceGray', 3: 'DeviceRGB', 4: 'DeviceCMYK' };
// Baseline, extended and progressive Huffman coding: the kinds a PDF reader has to support.
const READABLE = [0xc0, 0xc1, 0xc2];

function embedJpeg(doc, bytes) {
  const info = readJpeg(bytes);
  if (!info || info.bits !== 8 || !SPACE[info.components] || !READABLE.includes(info.coding)) return null;
  const { width, height, components, orientation } = info;
  const ref = addImage(doc, bytes, {
    Width: width,
    Height: height,
    ColorSpace: SPACE[components],
    Filter: 'DCTDecode',
    // CMYK is stored upside down by Adobe programs, and browsers read all of it that way. So this matches what was seen on screen.
    ...(components === 4 && { Decode: [1, 0, 1, 0, 1, 0, 1, 0] }),
  });
  const turned = orientation > 4;
  return { ref, width: turned ? height : width, height: turned ? width : height, matrix: UPRIGHT[orientation] };
}

/** PDF readers understand PNG's own compression, so a PNG without transparency can go in as it is. */
function embedPlainPng(doc, bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const [width, height] = [view.getUint32(16), view.getUint32(20)];
  const [bits, type, , , interlaced] = bytes.subarray(24, 29);
  const colors = { 0: 1, 2: 3, 3: 1 }[type];
  if (!colors || interlaced || !width || !height) return null;

  const parts = [];
  let palette = null;
  for (let i = 8; i + 8 <= bytes.length; ) {
    const length = view.getUint32(i);
    const name = ascii(bytes, i + 4, i + 8);
    const data = bytes.subarray(i + 8, i + 8 + length);
    if (name === 'tRNS') return null;
    if (name === 'PLTE') palette = data;
    if (name === 'IDAT') parts.push(data);
    i += length + 12;
  }
  if (type === 3 && !palette) return null;

  const data = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  parts.reduce((offset, part) => (data.set(part, offset), offset + part.length), 0);
  // Make sure it is whole: a reader would show a broken one as a blank page.
  if (unzlibSync(data).length < (Math.ceil((width * colors * bits) / 8) + 1) * height) return null;

  const { context } = doc;
  const space = { 0: 'DeviceGray', 2: 'DeviceRGB' }[type] ?? ['Indexed', 'DeviceRGB', palette.length / 3 - 1, context.register(context.flateStream(palette))];
  const ref = addImage(doc, data, {
    Width: width,
    Height: height,
    BitsPerComponent: bits,
    ColorSpace: space,
    Filter: 'FlateDecode',
    DecodeParms: { Predictor: 15, Colors: colors, BitsPerComponent: bits, Columns: width },
  });
  return { ref, width, height, matrix: UPRIGHT[1] };
}

function embedLossless(doc, { rgb, alpha, width, height }) {
  const size = { Width: width, Height: height };
  let mask;
  if (alpha) {
    const { bytes, dict } = deflatePixels(alpha, width, height, 1);
    mask = addImage(doc, bytes, { ...size, ColorSpace: 'DeviceGray', ...dict });
  }
  const { bytes, dict } = deflatePixels(rgb, width, height, 3);
  const ref = addImage(doc, bytes, { ...size, ColorSpace: 'DeviceRGB', ...dict, SMask: mask });
  return { ref, width, height, matrix: UPRIGHT[1] };
}

async function embedPng(doc, bytes) {
  try {
    const plain = embedPlainPng(doc, bytes);
    if (plain) return plain;
    // `image` is private in the library's types, but holds exactly the split channels needed here.
    const { image } = await PngEmbedder.for(bytes);
    return embedLossless(doc, { rgb: image.rgbChannel, alpha: image.alphaChannel, width: image.width, height: image.height });
  } catch (error) {
    if (isOutOfMemory(error)) throw error;
    return null;
  }
}

/** @param {{ data, width, height }} pixels RGBA */
export async function embedPixels(doc, pixels, codec) {
  const { data, width, height } = pixels;
  const count = width * height;
  let clear = false;
  for (let i = 3; i < data.length && !clear; i += 4) clear = data[i] < 255;
  if (!clear) return embedJpeg(doc, await codec.encodeJpeg(pixels, { quality: 92 }));

  const rgb = new Uint8Array(count * 3);
  const alpha = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    rgb.set(data.subarray(i * 4, i * 4 + 3), i * 3);
    alpha[i] = data[i * 4 + 3];
  }
  return embedLossless(doc, { rgb, alpha, width, height });
}

/**
 * Add a picture to the document. JPEG and PNG go in directly; anything else, and anything unusual, is first decoded by
 * the browser.
 * @returns {{ ref, width, height, matrix }} size in pixels once upright; draw it with drawImage()
 * @throws {AppError} NOT_IMAGE | IMAGE_UNSUPPORTED
 */
export async function embedImage(doc, bytes, codec, type = '') {
  const kind = imageKind(bytes);
  const direct = kind === 'jpeg' ? embedJpeg(doc, bytes) : kind === 'png' ? await embedPng(doc, bytes) : null;
  if (direct) return direct;

  let pixels;
  try {
    pixels = await codec.decodeImage(bytes, type);
  } catch (error) {
    if (isOutOfMemory(error)) throw error;
    // Every browser reads JPEG, PNG and WebP, so one that fails is damaged rather than unsupported.
    throw new AppError(kind === 'heic' || kind === 'other' ? 'IMAGE_UNSUPPORTED' : 'NOT_IMAGE');
  }
  return embedPixels(doc, pixels, codec);
}

/** Instructions that draw an embedded image upright, filling the given box. */
export const drawImage = (name, { matrix }, x, y, width, height) =>
  `q ${concat(multiply([width, 0, 0, height, x, y], matrix))} /${name} Do Q`;
