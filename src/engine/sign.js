import { AppError } from './errors.js';
import { drawImage, embedImage } from './images.js';
import { checkPages, openPdf, savePdf } from './open.js';
import { opacityState, stampPage } from './stamp.js';

const sameBytes = (a, b) => a === b || (a.length === b.length && a.every((byte, i) => byte === b[i]));

/**
 * { bytes, password, placements:[{ page, png, x, y, w, h, opacity }] } → { bytes }
 * x, y, w and h are fractions of the page as displayed, from its top left corner.
 */
export async function sign({ bytes, password, placements }, { codec, progress = () => {} } = {}) {
  if (!placements.length) throw new AppError('EMPTY');

  const doc = await openPdf(bytes, password);
  const pages = checkPages(doc, [...new Set(placements.map((placement) => placement.page))]);
  progress(30);

  // The same signature on every page is stored once.
  const stored = [];
  const imageFor = async (png) => {
    let entry = stored.find((other) => sameBytes(other.png, png));
    if (!entry) stored.push((entry = { png, image: await embedImage(doc, png, codec) }));
    return entry.image;
  };

  let done = 0;
  for (const index of pages) {
    const here = [];
    for (const placement of placements) {
      if (placement.page === index) here.push({ ...placement, image: await imageFor(placement.png) });
    }
    stampPage(doc, doc.getPage(index), ({ width, height, resource }) =>
      here
        .map(({ image, x, y, w, h, opacity }) => {
          const state = resource('ExtGState', opacityState(doc, opacity));
          const box = [x * width, (1 - y - h) * height, w * width, h * height];
          return `/${state} gs\n${drawImage(resource('XObject', image.ref), image, ...box)}`;
        })
        .join('\n'),
    );
    progress(30 + (++done / pages.length) * 50);
  }
  return { bytes: await savePdf(doc) };
}
