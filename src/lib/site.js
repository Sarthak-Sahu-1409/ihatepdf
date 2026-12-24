import { TOOLS } from './tools';

/** Where the site lives. Search engines and link previews need full addresses, so change this together with the domain. */
export const SITE = 'https://ihatepdf-taupe.vercel.app';
export const NAME = 'IHatePDF';

/** What a search engine shows of each page: a title of up to about 60 characters, and a description of up to about 155. */
const HEADS = {
  '/': {
    title: `${NAME}: free PDF tools that never upload your files`,
    description: 'Merge, split, compress, rotate, sign, watermark and convert PDFs on your own device. Free, no account, nothing is uploaded, and it works offline.',
  },
  '/merge': {
    title: `Merge PDF files without uploading | ${NAME}`,
    description: 'Put several PDFs into one, in the order you want, and leave out the pages you do not need. Free and in your browser: no upload, no account, no watermark.',
  },
  '/split': {
    title: `Split a PDF or extract pages, no upload | ${NAME}`,
    description: 'Take pages out of a PDF, cut it into parts, or save every page on its own. Free and in your browser: no upload, no account, no watermark.',
  },
  '/compress': {
    title: `Compress a PDF without uploading | ${NAME}`,
    description: 'Make a PDF smaller at three levels and compare the result before you download it. Text stays sharp. Free and in your browser: no upload, no account.',
  },
  '/rotate': {
    title: `Rotate PDF pages and save them, no upload | ${NAME}`,
    description: 'Turn one page, a few, or a whole PDF the right way up and save it that way. Free and in your browser: no upload, no account, no loss of quality.',
  },
  '/sign': {
    title: `Sign a PDF offline, without uploading | ${NAME}`,
    description: 'Draw, type or photograph your signature and put it on any page of a PDF. Free and in your browser: your document and your signature stay on your device.',
  },
  '/watermark': {
    title: `Add a watermark to a PDF, no upload | ${NAME}`,
    description: 'Stamp text or a logo across the pages of a PDF and see it on your own page first. Free and in your browser: no upload, no account.',
  },
  '/pdf-to-jpg': {
    title: `PDF to JPG converter, no upload | ${NAME}`,
    description: 'Save the pages of a PDF as JPG images at 96, 150 or 300 dpi. One page, a range, or all of them in a ZIP. Free and in your browser: no upload, no account.',
  },
  '/jpg-to-pdf': {
    title: `JPG to PDF converter, no upload | ${NAME}`,
    description: 'Turn photos and scans into one PDF, in the order you want. JPG, PNG and WebP, on A4, Letter or their own size. Free and in your browser: no upload.',
  },
};

/** The addresses search engines should list. */
export const PATHS = ['/', ...TOOLS.map((tool) => tool.path)];

/** @returns {{ title: string, description: string, url: string | null }} url is null for a page that does not exist */
export function headOf(path) {
  const head = HEADS[path];
  if (!head) return { title: `Page not found | ${NAME}`, description: HEADS['/'].description, url: null };
  return { ...head, url: SITE + path };
}
