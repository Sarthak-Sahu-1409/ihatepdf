/** The eight tools, in the order they appear everywhere. `takes` is what a tool accepts.
 *  `facts` fill the panel until a file is chosen, so they must stay true: change them if the tool changes. */
export const TOOLS = [
  {
    id: 'merge', path: '/merge', name: 'Merge', title: 'Merge PDFs', blurb: 'Put several PDFs into one, in the order you want', takes: 'pdf', many: true,
    facts: [
      'Drag files into order, or use the arrows',
      'Leave out any pages you do not need',
      'Fillable fields and bookmarks are not carried over',
    ],
  },
  {
    id: 'split', path: '/split', name: 'Split', title: 'Split a PDF', blurb: 'Pull out the pages you need, or cut it into pieces', takes: 'pdf',
    facts: [
      'Pick single pages, or type ranges such as 1-3, 8',
      'Keep them together in one PDF, or save one file for each',
      'Every page as its own file, packed in a ZIP',
      'Fillable fields and bookmarks are not carried over',
    ],
  },
  {
    id: 'compress', path: '/compress', name: 'Compress', title: 'Compress a PDF', blurb: 'Shrink the images inside so it fits in an email', takes: 'pdf',
    facts: [
      'Shrinks the pictures inside, usually the biggest part',
      'Text and drawings stay sharp',
      'A PDF with no pictures will barely change',
    ],
  },
  {
    id: 'rotate', path: '/rotate', name: 'Rotate', title: 'Rotate pages', blurb: 'Turn sideways pages the right way up', takes: 'pdf',
    facts: [
      'Turn one page, a few, or all of them',
      'See each page turn before you save',
      'Nothing else in the file changes',
    ],
  },
  {
    id: 'sign', path: '/sign', name: 'Sign', title: 'Sign a PDF', blurb: 'Draw, type or upload a signature and place it', takes: 'pdf',
    facts: [
      'Draw with a finger or mouse, type your name, or use a photo',
      'Put it on any page, as many times as you need',
      'It is a picture of your signature, not a digital certificate',
    ],
  },
  {
    id: 'watermark', path: '/watermark', name: 'Watermark', title: 'Watermark a PDF', blurb: 'Stamp text or a logo across the pages', takes: 'pdf',
    facts: [
      'Text in any language, or an image',
      'See it on your own page before you save',
      'Choose all pages, odd, even, or a range',
    ],
  },
  {
    id: 'pdf-to-jpg', path: '/pdf-to-jpg', name: 'PDF to JPG', title: 'PDF to JPG', blurb: 'Save each page as an image', takes: 'pdf',
    facts: [
      'Three sizes, from screen to print',
      'One page, a range, or all of them',
      'Several pages are saved as one ZIP',
    ],
  },
  {
    id: 'jpg-to-pdf', path: '/jpg-to-pdf', name: 'JPG to PDF', title: 'JPG to PDF', blurb: 'Turn photos and scans into one PDF', takes: 'image', many: true,
    facts: [
      'JPG, PNG and WebP. HEIC if your browser can open it',
      'Phone photos are turned the right way up',
      'Fit the page to the picture, or use A4 or Letter',
    ],
  },
];

export const toolById = (id) => TOOLS.find((t) => t.id === id);
