/**
 * Turns any failure into something a person can act on: what happened, then what to do.
 * Engine errors carry a `code`; pdf.js errors carry a `name`.
 */
const MESSAGES = {
  PASSWORD_REQUIRED: ['This PDF needs a password', 'Enter the password you use to open it.'],
  PASSWORD_WRONG: ['That password did not work', 'Check for typos and capital letters, then try again.'],
  CORRUPT: ['This PDF could not be read', 'The file looks damaged or incomplete. Open it in another app and save a new copy, then try that one.'],
  NOT_PDF: ['That is not a PDF', 'Choose a file that ends in .pdf.'],
  NOT_IMAGE: ['That is not an image we can use', 'Choose a JPG, PNG or WebP file.'],
  IMAGE_DAMAGED: ['That image could not be opened', 'It may be damaged. Save a new copy from another app and try that one.'],
  IMAGE_UNSUPPORTED: ['This browser cannot open that image', 'Save it as a JPG or PNG and add it again.'],
  EMPTY: ['There is nothing to work on', 'Select at least one page.'],
  TOO_BIG: ['This file is too big for this device', 'The browser ran out of memory. Close other tabs, or work on fewer pages at a time.'],
  NOT_LOADED: ['Part of the app did not load', 'Check your connection, reload this page and choose the file again.'],
  UNKNOWN: ['That did not work', 'Your original file is unchanged. Try again, or try another copy of the file.'],
};

function codeOf(error) {
  if (error?.code && MESSAGES[error.code]) return error.code;
  if (error?.name === 'InvalidPDFException' || error?.name === 'FormatError') return 'CORRUPT';
  if (error?.name === 'RangeError' || /out of memory|allocation failed|array buffer/i.test(error?.message ?? '')) return 'TOO_BIG';
  if (/dynamically imported module|importing a module|fake worker/i.test(error?.message ?? '')) return 'NOT_LOADED';
  return 'UNKNOWN';
}

export function explain(error) {
  const code = codeOf(error);
  const [title, fix] = MESSAGES[code];
  // An engine error may name the file or page it failed on.
  return { code, title, fix, detail: error?.detail ?? null };
}

export class AppError extends Error {
  constructor(code, detail) {
    super(code);
    this.name = 'AppError';
    this.code = code;
    this.detail = detail;
  }
}
