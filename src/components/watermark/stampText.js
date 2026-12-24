// The characters the engine writes with the PDF's own Helvetica. Anything else it draws with the device's fonts.
const PLAIN = /^[\x20-\x7e\xa1-\xff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]*$/;
const DEVICE = 'Helvetica, Arial, sans-serif';

// Phones have neither Helvetica nor Arial, so bring a font of the same widths. The browser fetches it only if it must.
const face = import.meta.env.SSR ? null : new FontFace('Stamp', 'local("Arial Bold"), local("Arial-BoldMT"), url("/pdfjs/standard_fonts/LiberationSans-Bold.ttf")', { weight: '700' });
if (face) document.fonts.add(face);

/** Resolves once text can be measured. A failure only means the next font in the list is used. */
export const stampFontReady = () => face.load().catch(() => {});

/**
 * Where to put a line of bold text so that its visible ink, not its line box, is centred on 0,0.
 * x and y are the start of the baseline; everything is in the unit of `size`.
 */
export function placeText(text, size) {
  const plain = PLAIN.test(text);
  const family = plain ? `Stamp, ${DEVICE}` : DEVICE;
  const kerning = plain ? 'none' : 'auto'; // PDF readers do not kern
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = `bold 200px ${family}`;
  ctx.fontKerning = kerning;
  const ink = ctx.measureText(text);
  const k = size / 200;
  return {
    family,
    kerning,
    x: ((ink.actualBoundingBoxLeft - ink.actualBoundingBoxRight) / 2) * k,
    y: ((ink.actualBoundingBoxAscent - ink.actualBoundingBoxDescent) / 2) * k,
    width: (ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight) * k,
    height: (ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent) * k,
  };
}

/** Does a mark of this size, turned by this angle, stick out of the page? */
export function runsOff({ width, height }, angle, page) {
  const cos = Math.abs(Math.cos((angle * Math.PI) / 180));
  const sin = Math.abs(Math.sin((angle * Math.PI) / 180));
  return width * cos + height * sin > page.width || width * sin + height * cos > page.height;
}
