import { newCanvas } from './canvas';

/**
 * A drawing is a list of strokes, a stroke is a list of [x, y] points.
 * Both numbers are fractions of the pad's WIDTH, so the drawing looks the same at any size and pixel density.
 */
export const PAD_RATIO = 2; // width / height
const PEN = 0.0085;
const LONGEST = 1400; // pixels; over 400 dpi at the size people sign

export function drawStrokes(ctx, strokes, scale, color) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = PEN * scale;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const points of strokes) {
    const at = (i) => [points[i][0] * scale, points[i][1] * scale];
    ctx.beginPath();
    if (points.length === 1) {
      ctx.arc(...at(0), PEN * scale * 0.75, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    // Curves that run through the middle of each pair of points: smooth, and never further out than the points.
    ctx.moveTo(...at(0));
    for (let i = 1; i < points.length - 1; i++) {
      const [x, y] = at(i);
      const [nextX, nextY] = at(i + 1);
      ctx.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
    }
    ctx.lineTo(...at(points.length - 1));
    ctx.stroke();
  }
}

/** What was drawn, cropped to the ink and big enough to print. Ink that ran off the pad was never visible, so it is left out. */
export function strokesToCanvas(strokes, color) {
  const xs = strokes.flat().map((p) => p[0]);
  const ys = strokes.flat().map((p) => p[1]);
  const smallest = (list) => list.reduce((a, b) => Math.min(a, b));
  const largest = (list) => list.reduce((a, b) => Math.max(a, b));
  const left = Math.max(0, smallest(xs) - PEN);
  const top = Math.max(0, smallest(ys) - PEN);
  const right = Math.min(1, largest(xs) + PEN);
  const bottom = Math.min(1 / PAD_RATIO, largest(ys) + PEN);
  const scale = LONGEST / Math.max(right - left, bottom - top);
  const canvas = newCanvas((right - left) * scale, (bottom - top) * scale);
  const ctx = canvas.getContext('2d');
  ctx.translate(-left * scale, -top * scale);
  drawStrokes(ctx, strokes, scale, color);
  return { canvas, spread: right - left };
}
