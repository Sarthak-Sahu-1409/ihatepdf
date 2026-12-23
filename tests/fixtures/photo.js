/** Soft shapes with a little grain, which is how a photo behaves when compressed. RGB, the same every time. */
export function photo(width, height, seed = 1) {
  const data = new Uint8Array(width * height * 3);
  let state = seed;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      const grain = ((state >> 16) % 13) - 6;
      const i = (y * width + x) * 3;
      const wave = Math.sin((x / width) * 9 + seed) * Math.cos((y / height) * 7);
      data[i] = Math.min(255, Math.max(0, 40 + (x / width) * 180 + grain));
      data[i + 1] = Math.min(255, Math.max(0, 120 + wave * 80 + grain));
      data[i + 2] = Math.min(255, Math.max(0, 220 - (y / height) * 180 + grain));
    }
  }
  return { data, width, height };
}

export function rgba({ data, width, height }) {
  const out = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let i = 0; i < width * height; i++) out.set(data.subarray(i * 3, i * 3 + 3), i * 4);
  return { data: out, width, height };
}

export const grayOf = ({ data, width, height }) => Uint8Array.from({ length: width * height }, (_, i) => data[i * 3 + 1]);
