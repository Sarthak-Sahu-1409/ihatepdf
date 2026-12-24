import { isImage } from '../../lib/files';
import { AppError } from '../../lib/messages';

const JPEG = 'image/jpeg';
const PNG = 'image/png';
const THUMB = 480; // sharp at the largest size a sheet gets on the mat
const SAFE_AREA = 16_000_000; // iPhones give back nothing for a larger canvas

/**
 * Goes by the content, because names and types are often wrong. Returns null for anything but JPEG and PNG, the two
 * formats the engine takes as they are. It also reads EXIF, so a phone photo does not need a new copy to be upright.
 */
function kindOf(head) {
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return JPEG;
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return PNG;
  return null;
}

export const isHeic = (file) => /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);

/** Throws an AppError when the browser cannot open the file. The caller closes the bitmap. */
async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Every browser reads JPG, PNG and WebP, so one of those that fails is damaged, not unsupported.
    const unsupported = isHeic(file) || (/^image\//i.test(file.type) && !isImage(file));
    throw new AppError(unsupported ? 'IMAGE_UNSUPPORTED' : isImage(file) ? 'IMAGE_DAMAGED' : 'NOT_IMAGE', file.name);
  }
}

function paint(bitmap, { turn = 0, scale = 1, paper = false }) {
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const sideways = turn % 180 !== 0;
  const canvas = document.createElement('canvas');
  canvas.width = sideways ? h : w;
  canvas.height = sideways ? w : h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  if (paper) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
  return canvas;
}

async function encode(bitmap, type, options) {
  const canvas = paint(bitmap, { ...options, paper: type === JPEG });
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.92));
  canvas.width = 0; // hands the memory back now, not at the next clean-up
  return blob;
}

async function encodeSafely(bitmap, type, options = {}) {
  const blob = await encode(bitmap, type, options);
  if (blob) return blob;
  const scale = Math.min(options.scale ?? 1, Math.sqrt(SAFE_AREA / (bitmap.width * bitmap.height)));
  const smaller = await encode(bitmap, type, { ...options, scale });
  if (!smaller) throw new AppError('TOO_BIG');
  return smaller;
}

const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

const kindOfFile = async (file) => kindOf(await bytesOf(file.slice(0, 16)));

/**
 * Open an image once to prove it works, and keep only a small picture of it.
 * width and height are as seen, after any EXIF turn. The caller revokes `thumb`.
 */
export async function readImage(file) {
  const bitmap = await decode(file);
  try {
    const { width, height } = bitmap;
    const type = await kindOfFile(file);
    const blob = await encodeSafely(bitmap, JPEG, { scale: Math.min(1, THUMB / Math.max(width, height)) });
    return { type, width, height, thumb: URL.createObjectURL(blob) };
  } finally {
    bitmap.close();
  }
}

/** What the engine gets for one sheet: the original JPEG or PNG if it was not turned, otherwise a new copy. */
export async function imageForEngine({ file, type, turn }) {
  const { name } = file;
  if (type && turn % 360 === 0) return { name, type, bytes: await bytesOf(file) };
  const bitmap = await decode(file);
  try {
    // PNG stays PNG, so screenshots and drawings keep their crisp edges.
    const blob = await encodeSafely(bitmap, type ?? JPEG, { turn });
    return { name, type: blob.type, bytes: await bytesOf(blob) };
  } finally {
    bitmap.close();
  }
}

/** A stamp: PNG or JPEG, and never larger than a sharp print needs. The caller revokes `url`. */
export async function readStampImage(file, maxSide = 2000) {
  const bitmap = await decode(file);
  try {
    const type = await kindOfFile(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const blob = type && scale === 1 ? new Blob([file], { type }) : await encodeSafely(bitmap, type ?? PNG, { scale });
    const ratio = bitmap.width / bitmap.height;
    return { name: file.name, ratio, bytes: await bytesOf(blob), url: URL.createObjectURL(blob) };
  } finally {
    bitmap.close();
  }
}
