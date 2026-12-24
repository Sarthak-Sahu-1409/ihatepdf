import { PDFArray, PDFDict, PDFHexString, PDFName, PDFRawStream, PDFRef, PDFString } from '@cantoo/pdf-lib';
import { zlibSync } from 'fflate';
import { inLanes } from '../lib/lanes.js';
import { filtersOf, inflate, numberIn } from './content.js';
import { readJpeg } from './images.js';
import { unpredict } from './lossless.js';
import { measureImages } from './measure.js';
import { openPdf, savePdf } from './open.js';
import { reencode } from './reencode.js';
import { dropUnused } from './unused.js';

/** `dpi` applies to the size an image is drawn at; `side` (pixels) to images whose drawn size is unknown. */
const LEVELS = {
  light: { dpi: 220, side: 3000, quality: 82 },
  balanced: { dpi: 150, side: 2000, quality: 68 },
  max: { dpi: 110, side: 1300, quality: 48 },
};

// Re-encoding costs a little quality, so it has to save at least this much.
const WORTH_IT = 0.95;
const TOO_SMALL = 1024; // bytes
const TOO_LARGE = 100_000_000; // pixels: decoding one would need 400 MB

const name = PDFName.of;
const IMAGE = name('Image');
const DCT = name('DCTDecode');
const DECODABLE = new Set(['FlateDecode', 'LZWDecode', 'ASCII85Decode', 'ASCIIHexDecode', 'RunLengthDecode'].map(name));

const isImage = (object) => object instanceof PDFRawStream && object.dict.get(name('Subtype')) === IMAGE;

/** @returns {{ channels: 1 | 3, palette?: Uint8Array, base?: PDFObject } | null} null: a colour space best left alone */
function readColorSpace(context, object) {
  const space = context.lookup(object);
  if (space instanceof PDFName) return { DeviceGray: { channels: 1 }, DeviceRGB: { channels: 3 } }[space.decodeText()] ?? null;
  if (!(space instanceof PDFArray)) return null;

  const kind = space.lookup(0);
  if (kind === name('CalGray')) return { channels: 1 };
  if (kind === name('CalRGB')) return { channels: 3 };
  if (kind === name('ICCBased')) {
    const profile = space.lookup(1);
    const channels = profile instanceof PDFRawStream ? numberIn(profile.dict, 'N') : 0;
    return channels === 1 || channels === 3 ? { channels } : null;
  }
  if (kind === name('Indexed')) {
    const base = readColorSpace(context, space.get(1));
    if (!base || base.palette) return null;
    const table = space.lookup(3);
    const palette = table instanceof PDFRawStream ? inflate(table) : table instanceof PDFString || table instanceof PDFHexString ? table.asBytes() : null;
    return palette && { channels: base.channels, palette, base: space.get(1) };
  }
  return null;
}

/** Look up each pixel's colour. Null if the palette is too short. */
function applyPalette(indexes, palette, channels) {
  const out = new Uint8Array(indexes.length * channels);
  for (let i = 0; i < indexes.length; i++) {
    const entry = indexes[i] * channels;
    if (entry + channels > palette.length) return null;
    for (let c = 0; c < channels; c++) out[i * channels + c] = palette[entry + c];
  }
  return out;
}

/** @returns the image as { width, height, stride } (stride: values per pixel) with its { jpeg } or its samples as { data }, or null to leave it alone */
function unpack(stream, space) {
  const { dict } = stream;
  const [width, height, bits] = ['Width', 'Height', 'BitsPerComponent'].map((key) => numberIn(dict, key));
  if (!width || !height || width * height > TOO_LARGE) return null;

  const filters = filtersOf(dict);
  const last = filters.at(-1);
  // Only the last step may use a predictor; the reverse is legal but never seen.
  if (filters.slice(0, -1).some((f) => !DECODABLE.has(f.name) || f.parms?.has(name('Predictor')))) return null;

  if (last?.name === DCT) {
    const bytes = inflate(stream, filters.slice(0, -1));
    const info = readJpeg(bytes);
    if (!info || info.bits !== 8 || info.components !== space.channels || space.palette) return null;
    if (info.width !== width || info.height !== height) return null;
    // RGB stored without the usual conversion, marked only in the PDF. The decoder would get the colours wrong.
    if (info.adobe === null && last.parms && numberIn(last.parms, 'ColorTransform') === 0 && info.components === 3) return null;
    return { jpeg: bytes, width, height, stride: 4 };
  }

  if (bits !== 8 || (last && !DECODABLE.has(last.name))) return null;
  const { parms } = last ?? {};
  const stored = space.palette ? 1 : space.channels;
  const layout = { predictor: 1, colors: 1, bits: 8, columns: 1 };
  if (parms) {
    for (const [key, entry] of [['predictor', 'Predictor'], ['colors', 'Colors'], ['bits', 'BitsPerComponent'], ['columns', 'Columns']]) {
      layout[key] = numberIn(parms, entry) ?? layout[key];
    }
  }
  const samples = unpredict(inflate(stream), layout);
  if (samples.length < width * height * stored) return null;
  const whole = samples.subarray(0, width * height * stored);
  const data = space.palette ? applyPalette(whole, space.palette, space.channels) : whole;
  return data && { data, width, height, stride: space.channels };
}

/** How many pixels are worth keeping. Never more than there are. */
function targetSize({ width, height }, drawn, { dpi, side }) {
  const scale = drawn ? Math.max((drawn.width * dpi) / width, (drawn.height * dpi) / height) : side / Math.max(width, height);
  if (scale > 0.9) return { width, height }; // a slight resize blurs more than it saves
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Swap in a smaller version of an image. Changes nothing and returns false if there is none at this level, null if there never is. */
async function shrinkImage(context, ref, drawn, level, codec, { isMask = false } = {}) {
  const stream = context.lookup(ref);
  const { dict } = stream;
  if (stream.contents.length < TOO_SMALL) return false;
  const space = readColorSpace(context, dict.get(name('ColorSpace')));
  if (!space || (isMask && (space.channels !== 1 || space.palette))) return null;
  if (space.palette && dict.has(name('Decode'))) return null;

  const pixels = unpack(stream, space);
  if (!pixels) return null;
  const size = targetSize(pixels, drawn, level);
  const resized = size.width < pixels.width || size.height < pixels.height;
  const lossless = isMask && pixels.stride === 1; // transparency has hard edges that JPEG would smudge
  if (lossless && !resized) return false;

  const job = { ...pixels, size, lossless, quality: isMask ? 85 : level.quality, gray: space.channels === 1 };
  const { bytes, dict: format } = await (codec.reencode ? codec.reencode(job) : reencode(job, codec));
  if (!lossless && readJpeg(bytes)?.components !== space.channels) return false;
  if (bytes.length > stream.contents.length * WORTH_IT) return false;

  const changed = PDFDict.fromMapWithContext(new Map(dict.entries()), context);
  changed.delete(name('DecodeParms'));
  const updates = { ...format, Width: size.width, Height: size.height, BitsPerComponent: 8, ...(space.palette && { ColorSpace: space.base }) };
  for (const [key, value] of Object.entries(updates)) changed.set(name(key), context.obj(value));
  context.assign(ref, PDFRawStream.of(changed, bytes));
  return true;
}

/** Text and drawings that were saved without any compression. Loses nothing. */
function deflatePlainStreams(context) {
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || object.contents.length < 100) continue;
    // Metadata stays readable for programs that search files for it.
    if (object.dict.has(name('Filter')) || object.dict.has(name('F')) || object.dict.get(name('Type')) === name('Metadata')) continue;
    const bytes = zlibSync(object.contents, { level: 9 });
    if (bytes.length > object.contents.length * WORTH_IT) continue;
    const dict = PDFDict.fromMapWithContext(new Map(object.dict.entries()), context);
    dict.delete(name('DecodeParms'));
    dict.set(name('Filter'), name('FlateDecode'));
    context.assign(ref, PDFRawStream.of(dict, bytes));
  }
}

/**
 * { bytes, password, level: 'light'|'balanced'|'max' }
 *   → { bytes, before, after, imagesFound, imagesShrunk, imagesSkipped, unchanged }
 *
 * Only images lose detail; text and drawings stay as they are. If nothing is gained, the original bytes come back with
 * `unchanged: true`, still protected if they were.
 */
export async function compress({ bytes, password, level }, { codec, progress = () => {} } = {}) {
  const settings = LEVELS[level];
  if (!settings) throw new Error(`Unknown level: ${level}`);

  const doc = await openPdf(bytes, password);
  const { context } = doc;
  dropUnused(doc);
  progress(10);

  const all = context.enumerateIndirectObjects().filter(([, object]) => isImage(object));
  const masks = new Set(all.flatMap(([, { dict }]) => [dict.get(name('SMask')), dict.get(name('Mask'))]).filter((mask) => mask instanceof PDFRef));
  // Stencils are one bit per pixel already.
  const images = all.filter(([ref, { dict }]) => !masks.has(ref) && String(dict.lookup(name('ImageMask'))) !== 'true');

  if (images.length) await codec.check();
  const drawn = images.length ? measureImages(doc) : new Map();

  // A mask covers the same area as its image, or as the largest of the images that share it.
  const maskSizes = new Map();
  for (const [ref, { dict }] of images) {
    const mask = dict.get(name('SMask'));
    const size = drawn.get(ref);
    const other = maskSizes.get(mask);
    if (!size || other === null) maskSizes.set(mask, null);
    else maskSizes.set(mask, { width: Math.max(size.width, other?.width ?? 0), height: Math.max(size.height, other?.height ?? 0) });
  }

  const shrunkMasks = new Map(); // as promises: images that share a mask may be worked on at the same time
  let imagesShrunk = 0;
  let imagesSkipped = 0; // of a kind that no level can shrink
  let finished = 0;
  const pixels = ([, { dict }]) => (numberIn(dict, 'Width') ?? 0) * (numberIn(dict, 'Height') ?? 0);
  await inLanes(images, { lanes: codec?.lanes ?? 1, pixels }, async ([ref, { dict }]) => {
    try {
      const maskRef = dict.get(name('SMask'));
      const mask = context.lookup(maskRef);
      const maskable = maskRef instanceof PDFRef && isImage(mask);
      // Two kinds of transparency depend on exact pixel values, which JPEG does not keep.
      const exact = dict.lookup(name('Mask')) instanceof PDFArray || (maskable && mask.dict.has(name('Matte')));
      if (exact) imagesSkipped++;
      else {
        const shrunk = await shrinkImage(context, ref, drawn.get(ref), settings, codec);
        if (maskable && !shrunkMasks.has(maskRef)) {
          shrunkMasks.set(maskRef, shrinkImage(context, maskRef, maskSizes.get(maskRef), settings, codec, { isMask: true }).catch(() => null));
        }
        const shrunkMask = maskable ? await shrunkMasks.get(maskRef) : null;
        if (shrunk || shrunkMask) imagesShrunk++;
        else if (shrunk === null && shrunkMask === null) imagesSkipped++;
      }
    } catch {
      // One odd image is no reason to give up on the rest: it stays as it was.
      imagesSkipped++;
    }
    progress(10 + (++finished / images.length) * 75);
  });

  deflatePlainStreams(context);
  progress(90);
  const out = await savePdf(doc, { compact: true });
  const before = bytes.length;
  if (out.length >= before) return { bytes, before, after: before, imagesFound: images.length, imagesShrunk: 0, imagesSkipped, unchanged: true };
  return { bytes: out, before, after: out.length, imagesFound: images.length, imagesShrunk, imagesSkipped, unchanged: false };
}
