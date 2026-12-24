/**
 * What stands under each tool until a file is chosen: how it works, and what people ask.
 * Like the facts in tools.js, every line must stay true: change it if the tool changes.
 */
const UPLOADED = ['Is my file uploaded?', 'No. Your browser does all the work on your device. Give this page a few seconds to load, turn off your Wi-Fi, and it still works.'];
const LIMIT = 'There is no size limit in the app, only the memory of your device.';

export const GUIDES = {
  merge: {
    title: 'How to merge PDFs',
    steps: [
      ['Choose your PDFs', `Drop two or more on the mat, or pick them from this device. ${LIMIT}`],
      ['Put them in order', 'Drag them, or use the arrows. Open Pages to leave out the ones you do not need.'],
      ['Merge and download', 'You get one new PDF. The originals stay as they are.'],
    ],
    questions: [
      UPLOADED,
      ['What happens to bookmarks and form fields?', 'They come along, and so do links. Fields can still be filled in after merging.'],
      ['Can I merge a PDF that has a password?', 'Yes, if you know it. The merged PDF opens without one.'],
    ],
  },
  split: {
    title: 'How to split a PDF',
    steps: [
      ['Choose a PDF', `Drop it on the mat, or pick it from this device. ${LIMIT}`],
      ['Say how to split it', 'Take pages out into one new PDF, in the order you type them, cut it into parts, or save every page on its own.'],
      ['Download', 'Several files come packed in one ZIP. The original stays as it is.'],
    ],
    questions: [
      UPLOADED,
      ['How do I extract a single page?', 'Pick “Take pages out”, press that page on the mat, and save.'],
      ['What happens to bookmarks and form fields?', 'Each new PDF keeps the ones that belong to its pages.'],
    ],
  },
  compress: {
    title: 'How to compress a PDF',
    steps: [
      ['Choose a PDF', `Drop it on the mat, or pick it from this device. ${LIMIT}`],
      ['Pick a level', 'Light still prints well, Balanced is for screens, and Smallest is for email. Text stays sharp, unless the page is a scan.'],
      ['Compare and download', 'See the old and the new size, and switch between both versions of a page before you decide.'],
    ],
    questions: [
      UPLOADED,
      ['How much smaller will it get?', 'That depends on the pictures. A 58\u00a0MB PDF of scanned pages came down to 4.4\u00a0MB. One with only text hardly changes.'],
      ['Can I ask for an exact size, such as 200\u00a0KB?', 'No. Pick a level, see what comes out, and try a stronger one if it is still too big.'],
    ],
  },
  rotate: {
    title: 'How to rotate a PDF',
    steps: [
      ['Choose a PDF', `Drop it on the mat, or pick it from this device. ${LIMIT}`],
      ['Turn the pages', 'Use the arrows under a page, select a few, or turn them all at once.'],
      ['Save and download', 'The turn is saved in the file, so it opens the right way up in other apps too.'],
    ],
    questions: [
      UPLOADED,
      ['Does it lose quality?', 'No. Only the direction of the page changes, not what is on it.'],
      ['Can I turn just one page?', 'Yes. The others stay as they are.'],
    ],
  },
  sign: {
    title: 'How to sign a PDF',
    steps: [
      ['Choose a PDF', `Drop it on the mat, or pick it from this device. ${LIMIT}`],
      ['Make your signature', 'Draw it with a finger or mouse, type your name, or use a photo of it.'],
      ['Place it and save', 'Put it on any page, as many times as you need, then download the signed PDF.'],
    ],
    questions: [
      ['Is my document uploaded, or my signature kept?', 'Neither. Both stay on your device, and your signature is gone once you close the page.'],
      ['Is this a digital signature?', 'It is a picture of your signature on the page, not a signature with a certificate. If you are not sure which one is needed, ask whoever wants the document.'],
      ['The PDF has a digital signature already. Can I add mine?', 'You can, but any change makes the existing one invalid.'],
    ],
  },
  watermark: {
    title: 'How to add a watermark to a PDF',
    steps: [
      ['Choose a PDF', `Drop it on the mat, or pick it from this device. ${LIMIT}`],
      ['Make the mark', 'Type a text or choose an image, then set its size, strength and angle on your own page.'],
      ['Stamp and download', 'All pages, the odd or even ones, or a range such as 1-3, 8.'],
    ],
    questions: [
      UPLOADED,
      ['Does IHatePDF add a mark of its own?', 'No. The only watermark is the one you make.'],
      ['Can somebody take my watermark off again?', 'With the right software, yes. It marks a document, it does not lock it.'],
    ],
  },
  'pdf-to-jpg': {
    title: 'How to turn a PDF into JPG images',
    steps: [
      ['Choose a PDF', `Drop it on the mat, or pick it from this device. ${LIMIT}`],
      ['Pick a size and the pages', 'One page, a range, or all of them, at 96, 150 or 300 dpi.'],
      ['Download', 'One page is saved as a JPG. Several come packed in one ZIP.'],
    ],
    questions: [
      UPLOADED,
      ['Which size should I pick?', '96 dpi is enough for a screen, 150 dpi suits most things, and 300 dpi is for printing.'],
      ['Does it take the pictures out of a PDF?', 'No. It saves each whole page as one image.'],
    ],
  },
  'jpg-to-pdf': {
    title: 'How to turn JPGs into a PDF',
    steps: [
      ['Choose your pictures', `JPG, PNG or WebP, several at once if you like. ${LIMIT}`],
      ['Put them in order', 'Drag them, or use the arrows. Turn the ones that lie on their side.'],
      ['Pick a page size and download', 'The shape of each picture, A4 or Letter. Every picture gets a page of its own.'],
    ],
    questions: [
      UPLOADED,
      ['Do the pictures lose quality?', 'A JPG or PNG goes in as it is. One that you turn, and any other format, is saved again as a new copy.'],
      ['Can I use HEIC photos from an iPhone?', 'Only if your browser can open them. If it cannot, save them as JPG first.'],
    ],
  },
};
