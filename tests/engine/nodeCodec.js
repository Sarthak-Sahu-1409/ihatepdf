import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import * as decoder from '@jsquash/jpeg/decode.js';
import * as encoder from '@jsquash/jpeg/encode.js';
import { makeCodec } from '../../src/engine/codec.js';
import { imageKind } from '../../src/engine/images.js';

// A font that comes with pdf.js, so the tests do not depend on the fonts of the computer they run on.
GlobalFonts.registerFromPath(fileURLToPath(new URL('../../node_modules/pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf', import.meta.url)), 'Helvetica');

const compile = async (path) =>
  WebAssembly.compile(await readFile(new URL(`../../node_modules/@jsquash/jpeg/codec/${path}`, import.meta.url)));

/** The real MozJPEG, handed its WASM file directly because Node cannot fetch it. */
function lazily(module, path) {
  let ready;
  const init = () => (ready = compile(path).then((wasm) => module.init(wasm)));
  return async () => {
    await (ready ?? init());
    return { default: module.default, init };
  };
}

/** Node's canvas library crashes or hangs on damaged files instead of rejecting them as a browser does. */
async function createBitmap(bytes) {
  if (imageKind(bytes) !== 'webp') throw new Error('The source image could not be decoded.');
  return loadImage(Buffer.from(bytes));
}

/** The engine's own codec, with a Node canvas in place of the browser's. */
export const codec = makeCodec({
  createCanvas,
  createBitmap,
  loadEncoder: lazily(encoder, 'enc/mozjpeg_enc.wasm'),
  loadDecoder: lazily(decoder, 'dec/mozjpeg_dec.wasm'),
});
