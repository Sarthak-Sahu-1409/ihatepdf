export function newCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

/** A copy no larger than `longest` on either side. */
export function shrunk(source, longest) {
  const width = source.naturalWidth ?? source.width;
  const height = source.naturalHeight ?? source.height;
  const scale = Math.min(1, longest / Math.max(width, height));
  const canvas = newCanvas(width * scale, height * scale);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Finds the painted part of a canvas by looking at the pixels, so it does not depend on font metrics being right.
 * A row or column counts once it has `least` visible pixels, which lets a photo ignore specks of dust.
 * @returns {{ left, top, right, bottom } | null} null when nothing is painted
 */
export function inkBox(canvas, least = 1) {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
  const rows = new Uint32Array(height);
  const columns = new Uint32Array(width);
  for (let y = 0, i = 3; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (data[i] > 24) {
        rows[y]++;
        columns[x]++;
      }
    }
  }
  const painted = (count) => count >= least;
  const top = rows.findIndex(painted);
  const left = columns.findIndex(painted);
  if (top < 0 || left < 0) return null;
  return { left, top, right: columns.findLastIndex(painted) + 1, bottom: rows.findLastIndex(painted) + 1 };
}

/** The painted part, with a sliver of room so soft edges are not cut. */
export function cropped(canvas, { left, top, right, bottom }) {
  const room = Math.ceil(Math.max(right - left, bottom - top) * 0.01);
  const out = newCanvas(right - left + 2 * room, bottom - top + 2 * room);
  out.getContext('2d').drawImage(canvas, room - left, room - top);
  return out;
}

export async function toPng(canvas) {
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new RangeError('out of memory'))), 'image/png');
  });
  return { blob, bytes: new Uint8Array(await blob.arrayBuffer()) };
}
