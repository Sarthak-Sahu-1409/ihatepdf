import { isImage } from '../../lib/files';
import { AppError } from '../../lib/messages';
import { cropped, inkBox, newCanvas, shrunk } from './canvas';

const WORKING = 2000; // longest side while looking for ink
const STORED = 1400; // longest side of the result

const pixelsOf = (canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);

function isSeeThrough(canvas) {
  const { data } = pixelsOf(canvas);
  let count = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 200) count++;
  return count > data.length / 4 / 100;
}

/** Reads the picture the right way up: browsers apply a photo's own rotation when they draw an <img>. */
export async function openPhoto(file) {
  if (!isImage(file)) throw new AppError('NOT_IMAGE', file.name);
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new AppError('IMAGE_UNSUPPORTED', file.name);
    }
    const canvas = shrunk(image, WORKING);
    return { canvas, seeThrough: isSeeThrough(canvas) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Colour of the bare paper in each part of the picture, because a photo is never lit evenly. */
function paperColour({ data, width, height }) {
  const cell = Math.max(24, Math.ceil(Math.max(width, height) / 12));
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const raw = new Float32Array(cols * rows * 3);
  const bins = new Uint32Array(256);

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      for (let c = 0; c < 3; c++) {
        bins.fill(0);
        let total = 0;
        for (let y = row * cell; y < Math.min(height, (row + 1) * cell); y += 2) {
          for (let x = col * cell; x < Math.min(width, (col + 1) * cell); x += 2) {
            bins[data[(y * width + x) * 4 + c]]++;
            total++;
          }
        }
        let value = 255;
        for (let left = total * 0.2; value > 0 && (left -= bins[value]) > 0; value--);
        raw[(row * cols + col) * 3 + c] = value;
      }
    }
  }

  // A part that is mostly ink borrows the paper colour from its neighbours.
  const grid = new Float32Array(raw.length);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      for (let c = 0; c < 3; c++) {
        let best = 1;
        for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r++) {
          for (let k = Math.max(0, col - 1); k <= Math.min(cols - 1, col + 1); k++) best = Math.max(best, raw[(r * cols + k) * 3 + c]);
        }
        grid[(row * cols + col) * 3 + c] = best;
      }
    }
  }

  /** Blended between the middles of the parts, so no edges show. */
  return (x, y, out) => {
    const gx = Math.min(Math.max(x / cell - 0.5, 0), cols - 1);
    const gy = Math.min(Math.max(y / cell - 0.5, 0), rows - 1);
    const col = Math.min(Math.floor(gx), Math.max(0, cols - 2));
    const row = Math.min(Math.floor(gy), Math.max(0, rows - 2));
    const fx = gx - col;
    const fy = gy - row;
    const a = (row * cols + col) * 3;
    const b = cols > 1 ? a + 3 : a;
    const down = rows > 1 ? cols * 3 : 0;
    for (let c = 0; c < 3; c++) {
      out[c] = (grid[a + c] * (1 - fx) + grid[b + c] * fx) * (1 - fy) + (grid[a + down + c] * (1 - fx) + grid[b + down + c] * fx) * fy;
    }
  };
}

/** Keeps the ink and makes the paper see-through. Returns null when there is no ink to be found. */
function liftInk(source) {
  const canvas = newCanvas(source.width, source.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data, width, height } = pixels;
  const paperAt = paperColour(pixels);
  const paper = [0, 0, 0];

  // How bright each pixel is next to bare paper, by its darkest channel, so blue and red ink count as dark too.
  const brightness = new Float32Array(width * height);
  const bins = new Uint32Array(101);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      paperAt(x, y, paper);
      const value = Math.min(1, data[i * 4] / paper[0], data[i * 4 + 1] / paper[1], data[i * 4 + 2] / paper[2]);
      brightness[i] = value;
      bins[Math.round(value * 100)]++;
    }
  }

  /** The brightness that `share` of the pixels between two levels stay below. */
  const level = (from, to, share) => {
    let total = 0;
    for (let v = from; v <= to; v++) total += bins[v];
    let v = from;
    for (let left = total * share; v < to && (left -= bins[v]) > 0; v++);
    return v / 100;
  };

  // Set the cut halfway between this picture's own ink and paper, so pencil works as well as a marker.
  let dark = 0;
  for (let v = 0; v < 80; v++) dark += bins[v];
  if (dark < width * height * 0.0003) return null;
  const bare = level(80, 100, 0.5);
  const grain = bare - level(80, 100, 0.16);
  const cut = Math.min(bare - 0.12, Math.max(0.5, (level(0, 79, 0.15) + bare) / 2));
  const clear = Math.min(cut + 0.12, bare - 3 * grain - 0.02);
  const solid = Math.min(cut, clear) - 0.14;

  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const t = Math.min(1, Math.max(0, (clear - brightness[i]) / (clear - solid)));
      const alpha = t * t * (3 - 2 * t);
      const o = i * 4;
      if (alpha < 0.06) {
        data[o + 3] = 0;
        continue;
      }
      // Take the paper's share out of soft edges, or they would leave a pale halo.
      paperAt(x, y, paper);
      for (let c = 0; c < 3; c++) data[o + c] = (data[o + c] - (1 - alpha) * paper[c]) / alpha;
      data[o + 3] = alpha * 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

/**
 * The signature as it will be placed. `lift` removes the paper; the empty edges go too when there is anything see-through.
 * Returns null when no ink was found.
 */
export function photoToCanvas({ canvas, seeThrough }, lift) {
  if (!lift && !seeThrough) return shrunk(canvas, STORED);
  const inked = lift ? liftInk(canvas) : canvas;
  const box = inked && inkBox(inked, 3);
  return box ? shrunk(cropped(inked, box), STORED) : null;
}
