import { createHash } from 'node:crypto';
import { PDFDocument, PDFName, StandardFonts } from '@cantoo/pdf-lib';

/** One page per entry: a label, or { label, size, rotate, crop }. */
export async function makePdf(pages, { password, ownerPassword, objectStreams = false } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const entry of pages) {
    const { label, size = [612, 792], rotate, crop, unit } = typeof entry === 'string' ? { label: entry } : entry;
    const page = doc.addPage(size);
    if (label) page.drawText(label, { font, size: 24, x: 150, y: 350 });
    if (rotate) page.node.set(PDFName.of('Rotate'), doc.context.obj(rotate));
    if (crop) page.node.set(PDFName.of('CropBox'), doc.context.obj(crop));
    if (unit) page.node.set(PDFName.of('UserUnit'), doc.context.obj(unit));
  }
  if (password !== undefined || ownerPassword) {
    doc.encrypt({ userPassword: password ?? '', ownerPassword: ownerPassword ?? 'owner', permissions: {} });
  }
  return doc.save({ useObjectStreams: objectStreams });
}

const md5 = (...parts) => createHash('md5').update(Buffer.concat(parts)).digest();

function rc4(key, data) {
  const s = [...Array(256).keys()];
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  let i = 0;
  let j = 0;
  return Buffer.from(data).map((byte) => {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    return byte ^ s[(s[i] + s[j]) & 255];
  });
}

/** A file from outside our own library: old 40-bit RC4 protection, written by hand. */
export function lockedPdf({ user = '', owner = 'owner', text = 'HELLO WORLD' } = {}) {
  const pad = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');
  const padded = (password) => Buffer.concat([Buffer.from(password), pad]).subarray(0, 32);
  const id = Buffer.alloc(16, 7);
  const permissions = Buffer.alloc(4);
  permissions.writeInt32LE(-44);
  const O = rc4(md5(padded(owner)).subarray(0, 5), padded(user));
  const key = md5(padded(user), O, permissions, id).subarray(0, 5);
  const U = rc4(key, pad);
  const content = rc4(md5(key, Buffer.from([4, 0, 0, 0, 0])).subarray(0, 10), Buffer.from(`BT /F1 24 Tf 72 700 Td (${text}) Tj ET`));
  const hex = (buffer) => `<${buffer.toString('hex')}>`;
  return rawPdf(
    [
      '<</Type/Catalog/Pages 2 0 R>>',
      '<</Type/Pages/Kids[3 0 R]/Count 1>>',
      '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
      [`<</Length ${content.length}>>`, content],
      '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
      `<</Filter/Standard/V 1/R 2/P -44/O${hex(O)}/U${hex(U)}>>`,
    ],
    `/Encrypt 6 0 R/ID[${hex(id)}${hex(id)}]`,
  );
}

/** Build a PDF from object bodies: a string, or [dictionary, stream bytes]. Object 1 is the catalog. */
export function rawPdf(objects, trailer = '') {
  const parts = [Buffer.from('%PDF-1.4\n')];
  const offsets = [];
  let length = parts[0].length;
  const add = (part) => {
    const buffer = Buffer.from(part);
    parts.push(buffer);
    length += buffer.length;
  };
  objects.forEach((object, i) => {
    offsets.push(length);
    add(`${i + 1} 0 obj\n`);
    if (Array.isArray(object)) {
      add(`${object[0]}\nstream\n`);
      add(object[1]);
      add('\nendstream');
    } else add(object);
    add('\nendobj\n');
  });
  const start = length;
  add(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (const offset of offsets) add(`${String(offset).padStart(10, '0')} 00000 n \n`);
  add(`trailer\n<</Size ${objects.length + 1}/Root 1 0 R${trailer}>>\nstartxref\n${start}\n%%EOF`);
  return new Uint8Array(Buffer.concat(parts));
}
