import 'pdfjs-dist/legacy/build/pdf.worker.min.mjs';

/**
 * pdf.js's own worker, with one correction. A photo in a PDF may carry a colour profile, which a PDF reader has to
 * ignore. Browsers apply it when they decode the photo, and the colours come out wrong.
 */
const { ImageDecoder } = self;
if (ImageDecoder) {
  self.ImageDecoder = class extends ImageDecoder {
    constructor(init) {
      super({ ...init, colorSpaceConversion: 'none' });
    }
  };
}
