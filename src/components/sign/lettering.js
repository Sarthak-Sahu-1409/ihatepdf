import '@fontsource/dancing-script/400.css';
import '@fontsource/satisfy/400.css';
import '@fontsource/pinyon-script/400.css';
import { cropped, inkBox, newCanvas } from './canvas';

// Letters each font has. Satisfy stops at Western European; the other two add Central European and Vietnamese.
const WESTERN = /^[\u0020-\u00ff\u0131\u0152\u0153\u02c6\u02da\u02dc\u2000-\u206f]*$/;
const EXTENDED = /^[\u0300-\u0329\u0020-\u024f\u02bb-\u02dc\u1e00-\u1eff\u2000-\u206f]*$/;

const STYLES = [
  { id: 'relaxed', name: 'Relaxed', font: 'Dancing Script', covers: EXTENDED },
  { id: 'flowing', name: 'Flowing', font: 'Satisfy', covers: WESTERN },
  { id: 'formal', name: 'Formal', font: 'Pinyon Script', covers: EXTENDED },
];

const clean = (text) => text.trim().normalize('NFC');

/** The styles that can write this name. For other scripts that is one: the device's own handwriting or closest font. */
export function stylesFor(text) {
  const fitting = STYLES.filter((style) => style.covers.test(clean(text)));
  return fitting.length ? fitting : STYLES.slice(0, 1);
}

export const styleFor = (text, id) => stylesFor(text).find((style) => style.id === id) ?? stylesFor(text)[0];

/** The name in ink, cropped to what was really painted. `width` is the size to aim for in pixels. */
export async function nameToCanvas(text, style, color, width = 1400) {
  const name = clean(text);
  await document.fonts.load(`48px "${style.font}"`, name).catch(() => {}); // without the font, `cursive` still writes the name

  const family = `"${style.font}", cursive`;
  const ruler = newCanvas(1, 1).getContext('2d');
  ruler.font = `100px ${family}`;
  const perPixel = Math.max(ruler.measureText(name).width, 20) / 100;
  const size = Math.min(Math.max(width / perPixel, 40), width / 2.4, 6000 / perPixel);

  // Swashes reach past the letter's own box, so paint with room to spare and look at the pixels.
  for (let room = size; ; room *= 1.6) {
    const canvas = newCanvas(perPixel * size + 2 * room, size * 1.4 + 2 * room);
    const ctx = canvas.getContext('2d');
    ctx.font = `${size}px ${family}`;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, canvas.width / 2, canvas.height / 2);
    const box = inkBox(canvas);
    if (!box) return null;
    const touches = box.left === 0 || box.top === 0 || box.right === canvas.width || box.bottom === canvas.height;
    if (!touches || room > size * 4) return cropped(canvas, box);
  }
}
