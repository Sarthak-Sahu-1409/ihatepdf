import { deflateSync } from 'node:zlib';
import { PDFDocument, PDFName, PDFRawStream, StandardFonts } from '@cantoo/pdf-lib';
import { expect, test } from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { choose, download, expectNoSidewaysScroll, makePdf, openPdf, pause, pdfFile, watchErrors } from './helpers.js';

const WIDTH = 600;
const HEIGHT = 400;
const COLOUR = [200, 90, 40]; // what the picture averages out to

/** Grainy, like a photo, so it does not pack into nothing. `noise` 0-255. */
function grain(channels, noise) {
  const data = Buffer.alloc(WIDTH * HEIGHT * channels);
  let seed = 7;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    const middle = channels === 1 ? 128 : COLOUR[i % 3];
    data[i] = middle + ((seed >> 16) % (noise + 1)) - noise / 2;
  }
  return data;
}

/** `pages` pages of text that all show one and the same picture. */
async function photoPdf({ pages = 1, transparent = false, encrypt } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const add = (data, dict) =>
    doc.context.register(doc.context.stream(deflateSync(data), { Type: 'XObject', Subtype: 'Image', Width: WIDTH, Height: HEIGHT, BitsPerComponent: 8, Filter: 'FlateDecode', ...dict }));
  const mask = transparent ? add(grain(1, 60), { ColorSpace: 'DeviceGray' }) : undefined;
  const picture = add(grain(3, 60), { ColorSpace: 'DeviceRGB', ...(mask && { SMask: mask }) });
  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage([420, 595]);
    page.drawText(`Text on page ${i}`, { x: 40, y: 540, size: 20, font });
    const name = page.node.newXObject('Photo', picture);
    page.node.addContentStream(doc.context.register(doc.context.stream(`q 240 0 0 160 40 300 cm ${name} Do Q`)));
  }
  if (encrypt) doc.encrypt(encrypt);
  return Buffer.from(await doc.save());
}

async function textOf(bytes) {
  const doc = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) pages.push((await (await doc.getPage(i)).getTextContent()).items.map((item) => item.str).join(' '));
  return pages;
}

const key = (name) => PDFName.of(name);
async function picturesIn(bytes) {
  const { context } = await openPdf(bytes);
  return context
    .enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter((object) => object instanceof PDFRawStream && object.dict.get(key('Subtype')) === key('Image'));
}

/** Average colour of a JPEG, worked out by the browser. */
const averageColour = (page, jpeg) =>
  page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
    const pen = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height }).getContext('2d');
    pen.drawImage(bitmap, 0, 0);
    const { data } = pen.getImageData(0, 0, bitmap.width, bitmap.height);
    const sum = [0, 0, 0];
    for (let i = 0; i < data.length; i++) if (i % 4 < 3) sum[i % 4] += data[i];
    return sum.map((value) => (value * 4) / data.length);
  }, Buffer.from(jpeg).toString('base64'));

const shownSize = (bytes) => (bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)}\u00a0KB` : `${(bytes / 1024 / 1024).toFixed(1)}\u00a0MB`);
const SLOW = { timeout: 20_000 }; // the encoder has to load first, and test machines are busy
const mainButton = (page) => page.locator('.tool-action .btn-main');
const start = (page) => page.getByRole('button', { name: 'Compress this PDF' });

async function open(page, bytes, name = 'report.pdf') {
  await page.goto('/compress');
  await choose(page, pdfFile(name, bytes));
}

test('each level makes a smaller file than the one before, with the same text and colours', async ({ page }) => {
  const errors = watchErrors(page);
  const original = await photoPdf({ pages: 2 });
  await open(page, original);
  await page.getByRole('radio', { name: /^Light/ }).check();
  await start(page).click();

  const sizes = [original.length];
  for (const level of ['Light', 'Balanced', 'Smallest']) {
    if (level !== 'Light') await page.locator('.tool-body').getByRole('button', { name: new RegExp(`^${level}`) }).click();
    await expect(page.getByText(`smaller at ${level}, 1\u00a0picture shrunk`)).toBeVisible(SLOW);
    const { name, bytes } = await download(page);
    expect(name).toBe('report-compressed.pdf');
    expect(bytes.length).toBeLessThan(sizes.at(-1));
    sizes.push(bytes.length);

    await expect(page.locator('main h2').first()).toHaveText(`${shownSize(original.length)} is now ${shownSize(bytes.length)}`);
    await expect(page.getByText(`${Math.floor((1 - bytes.length / original.length) * 100)}% smaller at ${level}`)).toBeVisible();
    expect(await textOf(bytes)).toEqual(['Text on page 1', 'Text on page 2']);
    const [picture, ...rest] = await picturesIn(bytes);
    expect(rest).toEqual([]); // both pages still share it
    const colour = await averageColour(page, picture.contents);
    colour.forEach((value, i) => expect(Math.abs(value - COLOUR[i])).toBeLessThan(4));
  }
  await expectNoSidewaysScroll(page);
  expect(errors).toEqual([]);
});

test('a transparent picture stays transparent', async ({ page }) => {
  await open(page, await photoPdf({ transparent: true }));
  await page.getByRole('radio', { name: /^Smallest/ }).check();
  await start(page).click();
  const pictures = await picturesIn((await download(page)).bytes);
  expect(pictures).toHaveLength(2);
  const [photo] = pictures.filter(({ dict }) => dict.has(key('SMask')));
  expect(photo.dict.lookup(key('SMask')).dict.get(key('ColorSpace'))).toBe(key('DeviceGray'));
});

test('a PDF without pictures is told so, and is not dressed up as a success', async ({ page }) => {
  await open(page, await makePdf());
  await start(page).click();
  await expect(page.getByRole('heading', { name: 'No pictures to shrink' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toHaveCount(0);
  await pause(page);
  await page.getByRole('button', { name: 'Make changes' }).click();
  await expect(start(page)).toBeVisible();
});

test('compressing the result again at the same level says it does not help', async ({ page }) => {
  await open(page, await photoPdf());
  await start(page).click();
  const { bytes } = await download(page);
  await page.getByRole('button', { name: 'Another PDF' }).click();
  await choose(page, pdfFile('again.pdf', bytes));
  await start(page).click();
  await expect(page.getByRole('heading', { name: /^Balanced (hardly|does not) help/ })).toBeVisible(SLOW);
  await expect(mainButton(page)).toHaveText('Try Smallest');
});

test('a locked PDF asks for its password, and the copy opens without one', async ({ page }) => {
  await open(page, await photoPdf({ encrypt: { userPassword: 'secret', ownerPassword: 'owner' } }), 'locked.pdf');
  await page.getByLabel('Password').fill('wrong');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByText('That password did not work')).toBeVisible();
  await page.getByLabel('Password').fill('secret');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await start(page).or(page.getByRole('button', { name: 'I have permission' })).click();
  if (await start(page).isVisible()) await start(page).click();
  await expect(page.getByText('The smaller copy opens without a password')).toBeVisible(SLOW);
  expect(await textOf((await download(page)).bytes)).toEqual(['Text on page 1']);
});

test('the original and the copy can be compared, page by page and close up', async ({ page }) => {
  await open(page, await photoPdf({ pages: 2 }));
  await start(page).click();
  const original = page.getByRole('img', { name: /of the original$/ });
  const copy = page.getByRole('img', { name: /of the compressed copy$/ });
  await expect(copy).toBeVisible(SLOW);
  await expect(original).toBeHidden();
  await page.getByRole('radio', { name: 'Original' }).check();
  await expect(original).toBeVisible();
  await expect(copy).toBeHidden();
  const small = await original.locator('canvas').evaluate((canvas) => canvas.getBoundingClientRect().width);
  await page.getByRole('button', { name: 'Close up' }).click();
  await expect(page.getByRole('button', { name: 'Whole page' })).toBeVisible();
  await expect.poll(() => original.locator('canvas').evaluate((canvas) => canvas.getBoundingClientRect().width)).toBeGreaterThan(small * 2);
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByRole('img', { name: 'Page 2 of the original' })).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('text that packs much smaller counts as a success, also without pictures', async ({ page }) => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont('Helvetica');
  for (let p = 0; p < 3; p++) {
    const sheet = doc.addPage([595, 842]);
    sheet.node.setFontDictionary(key('F'), font.ref);
    const lines = Array.from({ length: 50 }, (_, i) => `(Line ${i + 1} of page ${p + 1}: the rent is due on the first day.) Tj 0 -15 Td`).join('\n');
    sheet.node.set(key('Contents'), doc.context.register(doc.context.stream(`BT /F 11 Tf 50 790 Td ${lines} ET`)));
  }
  await open(page, Buffer.from(await doc.save({ useObjectStreams: false })));
  await start(page).click();
  await expect(page.getByRole('heading', { name: /KB is now .*KB$/ })).toBeFocused();
  await expect(page.getByText(/No pictures were shrunk/)).toBeVisible();
  const { bytes } = await download(page);
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(3);
});

test('Back leads from "No pictures to shrink" to the work, not out of the tool', async ({ page }) => {
  await page.goto('/');
  await page.locator('main a[href="/compress"]').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Compress a PDF' })).toBeVisible();
  await choose(page, pdfFile('text.pdf', await makePdf()));
  await start(page).click();
  await expect(page.getByRole('heading', { name: 'No pictures to shrink' })).toBeVisible();
  await page.goBack();
  await expect(start(page)).toBeVisible();
});

test('after trying several levels, Back still takes one step to the work and one more to leave', async ({ page }) => {
  await page.goto('/');
  await page.locator('main a[href="/compress"]').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Compress a PDF' })).toBeVisible();
  await choose(page, pdfFile('photo.pdf', await photoPdf()));
  await start(page).click();
  for (const level of ['Light', 'Smallest']) {
    await page.locator('.tool-body').getByRole('button', { name: new RegExp(`^${level}`) }).click();
    await expect(page.getByText(`smaller at ${level}`)).toBeVisible(SLOW);
  }
  await page.goBack();
  await expect(start(page)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/');
});

test('pressing the button twice does not cancel the work', async ({ page }) => {
  await open(page, await photoPdf());
  await start(page).dblclick();
  await expect(page.getByText(/smaller at Balanced/)).toBeVisible(SLOW);
});
