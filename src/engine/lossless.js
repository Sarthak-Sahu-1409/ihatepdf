import { zlibSync } from 'fflate';

const paeth = (left, up, corner) => {
  const guess = left + up - corner;
  const a = Math.abs(guess - left);
  const b = Math.abs(guess - up);
  const c = Math.abs(guess - corner);
  if (a <= b && a <= c) return left;
  return b <= c ? up : corner;
};

const PREDICT = [() => 0, (left) => left, (_, up) => up, (left, up) => (left + up) >> 1, paeth];

/**
 * Undo a PNG (10-15) or TIFF (2) predictor. The library's stream decoder leaves this step out.
 * @param {{ predictor, colors, bits, columns }} layout
 */
export function unpredict(bytes, { predictor, colors, bits, columns }) {
  if (predictor < 2) return bytes;
  const step = Math.max(1, (colors * bits) >> 3);
  const stride = Math.ceil((columns * colors * bits) / 8);

  if (predictor === 2) {
    if (bits !== 8) throw new Error('Unsupported predictor');
    const out = bytes.slice();
    for (let i = 0; i < out.length; i++) if (i % stride >= step) out[i] += out[i - step];
    return out;
  }

  const rows = Math.floor(bytes.length / (stride + 1));
  const out = new Uint8Array(rows * stride);
  for (let y = 0; y < rows; y++) {
    const source = y * (stride + 1);
    const target = y * stride;
    const predict = PREDICT[bytes[source]];
    if (!predict) throw new Error('Unknown PNG filter');
    for (let x = 0; x < stride; x++) {
      const left = x >= step ? out[target + x - step] : 0;
      const up = y ? out[target + x - stride] : 0;
      const corner = y && x >= step ? out[target + x - stride - step] : 0;
      out[target + x] = bytes[source + 1 + x] + predict(left, up, corner);
    }
  }
  return out;
}

/** Lossless image compression as PNG does it: per row, store differences from whichever neighbour fits best. */
export function deflatePixels(pixels, width, height, colors) {
  const stride = width * colors;
  const out = new Uint8Array((stride + 1) * height);
  const above = new Uint8Array(stride); // stays empty for the first row
  const [plain, left, up, near] = [0, 1, 2, 4].map((filter) => ({ filter, row: new Uint8Array(stride), cost: 0 }));
  const size = (difference) => (difference < 128 ? difference : 256 - difference);

  for (let y = 0; y < height; y++) {
    const row = pixels.subarray(y * stride, (y + 1) * stride);
    const previous = y ? pixels.subarray((y - 1) * stride, y * stride) : above;
    plain.cost = left.cost = up.cost = near.cost = 0;
    for (let x = 0; x < stride; x++) {
      const value = row[x];
      const a = x >= colors ? row[x - colors] : 0;
      const b = previous[x];
      const c = x >= colors ? previous[x - colors] : 0;
      plain.row[x] = value;
      left.row[x] = value - a;
      up.row[x] = value - b;
      near.row[x] = value - paeth(a, b, c);
      plain.cost += size(value);
      left.cost += size(left.row[x]);
      up.cost += size(up.row[x]);
      near.cost += size(near.row[x]);
    }
    const best = [plain, left, up, near].reduce((a, b) => (b.cost < a.cost ? b : a));
    out[y * (stride + 1)] = best.filter;
    out.set(best.row, y * (stride + 1) + 1);
  }
  return {
    bytes: zlibSync(out, { level: 6 }),
    dict: { Filter: 'FlateDecode', DecodeParms: { Predictor: 15, Colors: colors, BitsPerComponent: 8, Columns: width } },
  };
}
