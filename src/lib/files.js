import { zip } from 'fflate';

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes}\u00a0B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}\u00a0KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}\u00a0MB`;
}

export const plural = (n, one, many = `${one}s`) => `${n}\u00a0${n === 1 ? one : many}`;

/** File name without its extension. */
export const baseName = (name) => (name || 'document').replace(/\.[^./\\]+$/, '') || 'document';

const PDF = { mime: /^application\/pdf$/i, ext: /\.pdf$/i };
const IMAGE = { mime: /^image\/(jpeg|png|webp|heic|heif)$/i, ext: /\.(jpe?g|png|webp|heic|heif)$/i };

export const isPdf = (file) => PDF.mime.test(file.type) || PDF.ext.test(file.name);
export const isImage = (file) => IMAGE.mime.test(file.type) || IMAGE.ext.test(file.name);

export const ACCEPT = {
  pdf: { attr: '.pdf,application/pdf', test: isPdf, noun: 'PDF' },
  image: { attr: '.jpg,.jpeg,.png,.webp,.heic,.heif,image/*', test: isImage, noun: 'image' },
};

export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Safari needs the URL to outlive the click by a while for large files.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Give repeated names a number, so nothing in a ZIP overwrites anything else. */
export function uniqueNames(names) {
  const seen = new Set();
  return names.map((name) => {
    let candidate = name;
    for (let n = 2; seen.has(candidate.toLowerCase()); n++) {
      candidate = name.replace(/(\.[^.]+)?$/, (ext) => ` (${n})${ext}`);
    }
    seen.add(candidate.toLowerCase());
    return candidate;
  });
}

/** Windows refuses to unpack names with these characters, and a slash would make a folder. */
const safeName = (name) => name.replace(/[<>:"/\\|?*\p{Cc}]/gu, '_');

/** Bundle [{ name, blob }] into one ZIP blob. PDFs and JPGs are already compressed, so just store them. */
export async function zipFiles(files) {
  const names = uniqueNames(files.map((f) => safeName(f.name)));
  const entries = {};
  for (let i = 0; i < files.length; i++) {
    entries[names[i]] = [new Uint8Array(await files[i].blob.arrayBuffer()), { level: 0 }];
  }
  const data = await new Promise((resolve, reject) => {
    zip(entries, (err, out) => (err ? reject(err) : resolve(out)));
  });
  return new Blob([data], { type: 'application/zip' });
}
