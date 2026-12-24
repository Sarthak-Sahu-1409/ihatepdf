import { createCanvas } from '@napi-rs/canvas';

/** Red, with a blue top left quarter, so a turned or mirrored copy is recognisable. */
export function flag(width, height) {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ff0000';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#0000ff';
  context.fillRect(0, 0, width / 2, height / 2);
  return canvas;
}

export const png = (canvas) => new Uint8Array(canvas.toBuffer('image/png'));
export const jpeg = (canvas, quality = 92) => new Uint8Array(canvas.toBuffer('image/jpeg', quality));
export const webp = (canvas) => new Uint8Array(canvas.toBuffer('image/webp'));

/** The picture as a camera with the given EXIF orientation would store it, so that it displays as `flag`. */
export function phonePhoto(orientation, width, height, { bigEndian = false } = {}) {
  const turned = orientation > 4;
  const stored = createCanvas(turned ? height : width, turned ? width : height);
  const context = stored.getContext('2d');
  // Canvas matrices (y down) that undo what the orientation asks the viewer to do.
  const undo = {
    1: [1, 0, 0, 1, 0, 0],
    2: [-1, 0, 0, 1, width, 0],
    3: [-1, 0, 0, -1, width, height],
    4: [1, 0, 0, -1, 0, height],
    5: [0, 1, 1, 0, 0, 0],
    6: [0, -1, 1, 0, 0, width],
    7: [0, -1, -1, 0, height, width],
    8: [0, 1, -1, 0, height, 0],
  }[orientation];
  context.setTransform(...undo);
  context.drawImage(flag(width, height), 0, 0);
  const bytes = jpeg(stored);

  const tiff = Buffer.alloc(26);
  const u16 = (value, at) => (bigEndian ? tiff.writeUInt16BE(value, at) : tiff.writeUInt16LE(value, at));
  const u32 = (value, at) => (bigEndian ? tiff.writeUInt32BE(value, at) : tiff.writeUInt32LE(value, at));
  tiff.write(bigEndian ? 'MM' : 'II', 0, 'latin1');
  u16(42, 2);
  u32(8, 4);
  u16(1, 8);
  u16(0x0112, 10);
  u16(3, 12);
  u32(1, 14);
  u16(orientation, 18);
  const exif = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, exif.length + 2]);
  return new Uint8Array(Buffer.concat([bytes.subarray(0, 2), head, exif, bytes.subarray(2)]));
}

/** The same JPEG with a colour profile that swaps red and blue. PDF readers have to ignore it; anything that does not shows the wrong colours. */
export function withSwappedProfile(bytes) {
  const s15 = (...values) => {
    const out = Buffer.alloc(values.length * 4);
    values.forEach((value, i) => out.writeInt32BE(Math.round(value * 65536), i * 4));
    return out;
  };
  const xyz = (...values) => Buffer.concat([Buffer.from('XYZ \0\0\0\0', 'latin1'), s15(...values)]);
  const curve = Buffer.from('curv\0\0\0\0\0\0\0\x01\x02\x33\0\0', 'latin1'); // gamma 2.2
  const description = Buffer.concat([Buffer.from('desc\0\0\0\0\0\0\0\x08swapped\0', 'latin1'), Buffer.alloc(80)]);
  const tags = {
    desc: description,
    cprt: Buffer.from('text\0\0\0\0none\0\0\0\0', 'latin1'),
    wtpt: xyz(0.9642, 1, 0.8249),
    rXYZ: xyz(0.1431, 0.0606, 0.7141),
    gXYZ: xyz(0.3851, 0.7169, 0.0971),
    bXYZ: xyz(0.4361, 0.2225, 0.0139),
    rTRC: curve,
    gTRC: curve,
    bTRC: curve,
  };
  const list = Object.entries(tags);
  const table = Buffer.alloc(4 + list.length * 12);
  table.writeUInt32BE(list.length, 0);
  let at = 128 + table.length;
  list.forEach(([name, data], i) => {
    table.write(name, 4 + i * 12, 'latin1');
    table.writeUInt32BE(at, 8 + i * 12);
    table.writeUInt32BE(data.length, 12 + i * 12);
    at += data.length;
  });
  const header = Buffer.alloc(128);
  header.writeUInt32BE(at, 0);
  header.writeUInt32BE(0x02400000, 8);
  header.write('mntrRGB XYZ ', 12, 'latin1');
  header.write('acsp', 36, 'latin1');
  s15(0.9642, 1, 0.8249).copy(header, 68);
  const profile = Buffer.concat([Buffer.from('ICC_PROFILE\0\x01\x01', 'latin1'), header, table, ...Object.values(tags)]);
  const head = Buffer.from([0xff, 0xe2, 0, 0]);
  head.writeUInt16BE(profile.length + 2, 2);
  return new Uint8Array(Buffer.concat([bytes.subarray(0, 2), head, profile, bytes.subarray(2)]));
}
