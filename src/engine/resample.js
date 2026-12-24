/**
 * For each old pixel along one side: the first new pixel it falls in, and how much of it does. The rest belongs to the
 * next one, because a new pixel is never smaller than an old one.
 */
function shares(oldSize, newSize) {
  const step = oldSize / newSize;
  const target = new Uint32Array(oldSize);
  const inside = new Float32Array(oldSize);
  for (let i = 0; i < oldSize; i++) {
    target[i] = Math.min(newSize - 1, Math.floor(i / step));
    inside[i] = target[i] === newSize - 1 ? 1 : Math.min(1, (target[i] + 1) * step - i);
  }
  return { target, inside, step };
}

/**
 * Make a picture smaller by averaging every pixel that falls inside each new one. Keeps thin lines and text readable,
 * where picking single pixels would break them up. Only for shrinking. With 4 channels the last is taken as opaque.
 */
export function shrinkPixels({ data, width, height }, newWidth, newHeight, channels) {
  const across = shares(width, newWidth);
  const { target, inside } = across;
  const down = shares(height, newHeight);
  const colors = Math.min(channels, 3);
  const out = new Uint8ClampedArray(newWidth * newHeight * channels).fill(255);
  const line = new Float32Array((newWidth + 1) * colors);
  let sum = new Float32Array(newWidth * colors);
  let next = new Float32Array(newWidth * colors);
  const area = across.step * down.step;

  for (let y = 0; y < height; y++) {
    line.fill(0);
    // Written out per number of colours: this runs for every pixel, and a loop inside it takes twice as long.
    if (colors === 1) {
      for (let x = 0, from = y * width; x < width; x++, from++) {
        const to = target[x];
        const value = data[from];
        const part = value * inside[x];
        line[to] += part;
        line[to + 1] += value - part;
      }
    } else {
      for (let x = 0, from = y * width * channels; x < width; x++, from += channels) {
        const to = target[x] * 3;
        const share = inside[x];
        const red = data[from];
        const green = data[from + 1];
        const blue = data[from + 2];
        const r = red * share;
        const g = green * share;
        const b = blue * share;
        line[to] += r;
        line[to + 1] += g;
        line[to + 2] += b;
        line[to + 3] += red - r;
        line[to + 4] += green - g;
        line[to + 5] += blue - b;
      }
    }

    const row = down.target[y];
    const share = down.inside[y];
    for (let i = 0; i < sum.length; i++) {
      sum[i] += line[i] * share;
      next[i] += line[i] * (1 - share);
    }
    if (y + 1 < height && down.target[y + 1] === row) continue;
    for (let x = 0; x < newWidth; x++) {
      for (let c = 0; c < colors; c++) out[(row * newWidth + x) * channels + c] = sum[x * colors + c] / area;
    }
    [sum, next] = [next, sum.fill(0)];
  }
  return { data: out, width: newWidth, height: newHeight };
}
