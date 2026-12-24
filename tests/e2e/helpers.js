import { readFile } from 'node:fs/promises';
import { PDFDocument, StandardFonts, degrees } from '@cantoo/pdf-lib';
import { expect } from '@playwright/test';

/** A small PDF whose pages say "Page 1", "Page 2" and so on. `rotate` sets each page's own rotation. */
export async function makePdf({ pages = 3, title = 'Page', rotate = [] } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage([420, 595]);
    page.drawText(`${title} ${i}`, { x: 40, y: 520, size: 32, font });
    if (rotate[i - 1]) page.setRotation(degrees(rotate[i - 1]));
  }
  return Buffer.from(await doc.save());
}

export const pdfFile = (name, buffer) => ({ name, mimeType: 'application/pdf', buffer });

/** Put files on the mat of a tool page. */
export async function choose(page, files) {
  await page.locator('main input[type="file"]').first().setInputFiles(files);
}

/** The page ignores a press that follows another one in the same spot too fast for a person: the second half of a double click. */
export const pause = (page) => page.waitForTimeout(750);

/** The name a file was saved under. WebKit for Linux turns spaces into underscores, which Safari does not. */
export function savedName(page, file) {
  const isLinuxWebkit = process.platform === 'linux' && page.context().browser().browserType().name() === 'webkit';
  return isLinuxWebkit ? file.suggestedFilename().replaceAll('_', ' ') : file.suggestedFilename();
}

/** Press the button and return what was downloaded: { name, bytes }. */
export async function download(page, button = /^Download/) {
  await pause(page);
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('.tool-action').getByRole('button', { name: button }).click()]);
  return { name: savedName(page, file), bytes: await readFile(await file.path()) };
}

export const openPdf = (bytes) => PDFDocument.load(bytes);

/** On an emulated phone innerWidth grows with whatever sticks out, so compare with the real screen width. */
export async function expectNoSidewaysScroll(page) {
  const wide = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, window.innerWidth));
  expect(wide).toBeLessThanOrEqual(page.viewportSize().width);
}

/** Collects errors the page logs, to be checked at the end of a test. */
export function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}
