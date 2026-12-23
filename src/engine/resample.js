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
  const down = shares(height, newHeight);
  const colors = Math.min(channels, 3);
  const out = new Uint8ClampedArray(newWidth * newHeight * channels).fill(255);
  const line = new Float32Array((newWidth + 1) * colors);
  let sum = new Float32Array(newWidth * colors);
  let next = new Float32Array(newWidth * colors);
  const area = across.step * down.step;

  for (let y = 0; y < height; y++) {
    line.fill(0);
    for (let x = 0, from = y * width * channels; x < width; x++, from += channels) {
      const to = across.target[x] * colors;
      const share = across.inside[x];
      for (let c = 0; c < colors; c++) {
        const value = data[from + c];
        line[to + c] += value * share;
        line[to + colors + c] += value * (1 - share);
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
