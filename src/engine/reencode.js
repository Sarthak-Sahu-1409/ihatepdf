import { deflatePixels } from './lossless.js';
import { shrinkPixels } from './resample.js';

function toRgba({ data, width, height }, stride) {
  if (stride === 4) return data;
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 3; c++) out[i * 4 + c] = data[i * stride + (stride === 1 ? 0 : c)];
    out[i * 4 + 3] = 255;
  }
  return out;
}

/**
 * The slow part of compressing one picture. Knows nothing about PDFs, so it can run in a worker of its own.
 *
 * @param {object} job { jpeg } or { data, stride } (stride: values per pixel), its { width, height }, the { size } it should
 *   get, and { quality, gray } for a JPEG or { lossless: true } for a single channel with hard edges
 * @returns {Promise<{ bytes: Uint8Array, dict: object }>} dict: what a PDF has to know to read them
 */
export async function reencode({ jpeg, data, stride = 4, width, height, size, quality, gray, lossless }, codec) {
  const pixels = { data: jpeg ? (await codec.decodeJpeg(jpeg)).data : data, width, height };
  const small = size.width < width || size.height < height ? shrinkPixels(pixels, size.width, size.height, stride) : pixels;
  if (lossless) return deflatePixels(small.data, small.width, small.height, 1);
  const bytes = await codec.encodeJpeg({ data: toRgba(small, stride), width: small.width, height: small.height }, { quality, gray });
  return { bytes, dict: { Filter: 'DCTDecode' } };
}
