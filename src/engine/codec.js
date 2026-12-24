/** Safari on iPhone refuses canvases above this many pixels. */
const MAX_CANVAS = 4096 * 4096;
const MAX_SIDE = 4096;

/** Text is drawn at 4 pixels per point (288 dpi), unless that makes the picture too large. */
const DENSITY = 4;

/**
 * Everything the engine needs from the browser: a canvas, image decoding, and MozJPEG (loaded on first use).
 * Tests pass their own versions, so the rest of the engine runs in Node.
 */
export function makeCodec({
  createCanvas = (width, height) => new OffscreenCanvas(width, height),
  createBitmap = (bytes, type) => createImageBitmap(new Blob([bytes], { type })),
  loadEncoder = () => import('@jsquash/jpeg/encode.js'),
  loadDecoder = () => import('@jsquash/jpeg/decode.js'),
} = {}) {
  /** After a crash (usually out of memory) the WASM module is unusable, so the next call gets a new one. */
  const run = async (load, args) => {
    const { default: call, init } = await load();
    try {
      return await call(...args);
    } catch (error) {
      await init();
      throw error;
    }
  };

  const codec = {
    /** Rejects if MozJPEG cannot be loaded, for example when offline. */
    async check() {
      const pixels = { data: new Uint8ClampedArray(64 * 4).fill(255), width: 8, height: 8 };
      await codec.decodeJpeg(await codec.encodeJpeg(pixels, { quality: 75 }));
    },

    /** RGBA pixels as stored: EXIF orientation is ignored, as PDF readers do. */
    decodeJpeg: (bytes) => run(loadDecoder, [bytes, { preserveOrientation: false }]),

    /** @param {{ quality: number, gray?: boolean }} options gray stores a single channel */
    async encodeJpeg({ data, width, height }, { quality, gray = false }) {
      return new Uint8Array(await run(loadEncoder, [{ data, width, height }, { quality, color_space: gray ? 1 : 3 }]));
    },

    /** RGBA pixels of any image the browser can read, the right way up. Rejects if it cannot. */
    async decodeImage(bytes, type) {
      const bitmap = await createBitmap(bytes, type);
      const scale = Math.min(1, Math.sqrt(MAX_CANVAS / (bitmap.width * bitmap.height)));
      const width = Math.max(1, Math.floor(bitmap.width * scale));
      const height = Math.max(1, Math.floor(bitmap.height * scale));
      const context = createCanvas(width, height).getContext('2d');
      context.drawImage(bitmap, 0, 0, width, height);
      bitmap.close?.();
      return context.getImageData(0, 0, width, height);
    },

    /**
     * Draw text with the device's own fonts, trimmed to its ink.
     * @returns {{ pixels, width, height }} RGBA pixels, and the size in points at which the text has the given size
     */
    drawText(text, { size, color }) {
      const prepare = (context, pixels) => {
        context.font = `bold ${pixels}px Helvetica, Arial, sans-serif`;
        context.textBaseline = 'alphabetic';
        context.fillStyle = color;
        return context;
      };
      const ink = (context) => {
        const box = context.measureText(text);
        return { left: box.actualBoundingBoxLeft, up: box.actualBoundingBoxAscent, width: box.actualBoundingBoxLeft + box.actualBoundingBoxRight, height: box.actualBoundingBoxAscent + box.actualBoundingBoxDescent };
      };

      const points = ink(prepare(createCanvas(1, 1).getContext('2d'), size));
      const density = Math.min(DENSITY, MAX_SIDE / points.width, MAX_SIDE / points.height);
      const { left, up, width: inkWidth, height: inkHeight } = ink(prepare(createCanvas(1, 1).getContext('2d'), size * density));
      if (!(inkWidth > 0 && inkHeight > 0)) return null;

      const edge = 2; // room for smoothed edges
      const width = Math.ceil(inkWidth) + 2 * edge;
      const height = Math.ceil(inkHeight) + 2 * edge;
      const context = prepare(createCanvas(width, height).getContext('2d'), size * density);
      context.fillText(text, left + edge, up + edge);
      return { pixels: context.getImageData(0, 0, width, height), width: width / density, height: height / density };
    },
  };
  return codec;
}
