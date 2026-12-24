/**
 * A box is { x, y, w, h }: fractions of the page as it is displayed, origin at the top left.
 * A page size is { width, height } in points, also as displayed.
 */
const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

const SMALLEST = 0.03; // the longer side of a signature, as a fraction of the page

/** Move a box back onto the page. */
export const inside = (box) => ({ ...box, x: clamp(box.x, 0, 1 - box.w), y: clamp(box.y, 0, 1 - box.h) });

/** Move by a distance in points. */
export const moved = (box, page, dx, dy) => inside({ ...box, x: box.x + dx / page.width, y: box.y + dy / page.height });

/** Resize around the middle, proportions kept. */
export function scaled(box, factor) {
  const f = clamp(factor, SMALLEST / Math.max(box.w, box.h), Math.min(1 / box.w, 1 / box.h));
  return inside({ ...box, x: box.x + (box.w * (1 - f)) / 2, y: box.y + (box.h * (1 - f)) / 2, w: box.w * f, h: box.h * f });
}

/** Resize from the bottom right corner: the top left stays where it is, and the edge of the page is the limit. */
export function stretched(box, factor) {
  const f = clamp(factor, SMALLEST / Math.max(box.w, box.h), Math.min((1 - box.x) / box.w, (1 - box.y) / box.h));
  return inside({ ...box, w: box.w * f, h: box.h * f });
}

/**
 * Where a new signature lands: in the lower part of the page, at about the size people sign.
 * `ratio` is width / height, `spread` how much of the drawing pad the ink filled, `taken` the boxes already there.
 * A small signature is still made large enough to read, but a dot stays a dot.
 */
export function firstSpot({ ratio, spread = 1 }, page, taken) {
  const short = Math.min(page.width, page.height);
  const width = Math.min(0.28 * short * clamp(spread * 1.25, spread < 0.1 ? 0.08 : 0.35, 1), 0.1 * short * ratio);
  const w = width / page.width;
  const h = width / ratio / page.height;
  const spot = (across, down) => inside({ x: 0.5 - w / 2 + across, y: 0.74 - h / 2 + down, w, h });
  const covers = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  // Beside it first, the way two people sign, then higher up.
  for (const down of [0, 0.12, -0.12, -0.24, -0.36, -0.48, -0.6]) {
    for (const across of [0, w + 0.04, -w - 0.04]) {
      const box = spot(across, down);
      if (!taken.some((other) => covers(box, other))) return box;
    }
  }
  return spot(0.03 * taken.length, 0.03 * taken.length);
}

/** The same printed size and the same place on another page, which may have another size: a corner stays a corner. */
export function sameSpot(box, from, to) {
  const width = box.w * from.width;
  const height = box.h * from.height;
  const fit = Math.min(1, to.width / width, to.height / height);
  const w = (width * fit) / to.width;
  const h = (height * fit) / to.height;
  const place = (start, size, newSize) => (size < 1 ? (start / (1 - size)) * (1 - newSize) : 0);
  return inside({ x: place(box.x, box.w, w), y: place(box.y, box.h, h), w, h });
}

export async function pageSize(doc, number) {
  const page = await doc.getPage(number);
  const { width, height } = page.getViewport({ scale: 1 });
  return { page: number, width, height };
}
