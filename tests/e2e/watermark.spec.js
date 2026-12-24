import { createCanvas, loadImage } from '@napi-rs/canvas';
import { PDFDocument, StandardFonts, degrees } from '@cantoo/pdf-lib';
import { expect, test } from '@playwright/test';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { phonePhoto, png, webp } from '../fixtures/images.js';
import { choose, download, expectNoSidewaysScroll, makePdf, openPdf, pdfFile, watchErrors } from './helpers.js';

const stampButton = (page) => page.locator('.tool-action .btn-main');
const slider = (page, name) => page.getByRole('slider', { name });
const option = (page, name) => page.locator('label.segment', { hasText: name });
const imageFile = (name, bytes, mimeType = 'image/png') => ({ name, mimeType, buffer: Buffer.from(bytes) });

/** Blank pages, so that every dark pixel belongs to the stamp. */
async function blankPages(...pages) {
  const doc = await PDFDocument.create();
  for (const { size = [500, 700], turn = 0, crop } of pages) {
    const page = doc.addPage(size);
    page.setRotation(degrees(turn));
    if (crop) page.setCropBox(...crop);
  }
  return Buffer.from(await doc.save());
}

async function open(page, file) {
  await page.goto('/watermark');
  await choose(page, file);
  await expect(page.getByRole('img', { name: 'Page 1' })).toBeVisible();
}

async function stamp(page) {
  await stampButton(page).click();
  await expect(page.getByRole('heading', { name: /stamped$/ })).toBeFocused();
  return (await download(page)).bytes;
}

/** The box around everything that is not white, as fractions of the page. The outer pixels are the sheet's rounded edge. */
function inkBox(context, width, height, edge = 0) {
  const { data } = context.getImageData(0, 0, width, height);
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let y = edge; y < height - edge; y++) {
    for (let x = edge; x < width - edge; x++) {
      const i = (y * width + x) * 4;
      if (Math.min(data[i], data[i + 1], data[i + 2]) > 150) continue;
      [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x + 1), Math.max(bottom, y + 1)];
    }
  }
  return [left / width, top / height, right / width, bottom / height];
}

async function previewInk(page) {
  const picture = await loadImage(await page.locator('.stamp-page .sheet').screenshot());
  const canvas = createCanvas(picture.width, picture.height);
  const context = canvas.getContext('2d');
  context.drawImage(picture, 0, 0);
  return inkBox(context, picture.width, picture.height, 6);
}

const read = (bytes) => pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0, standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/', disableFontFace: true }).promise;

async function draw(doc, number) {
  const page = await doc.getPage(number);
  const viewport = page.getViewport({ scale: 500 / Math.max(...page.view) });
  const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
  const context = canvas.getContext('2d');
  await page.render({ canvasContext: context, viewport, background: '#ffffff' }).promise;
  return { context, width: canvas.width, height: canvas.height };
}

async function savedInk(doc, number) {
  const { context, width, height } = await draw(doc, number);
  return inkBox(context, width, height);
}

async function textOf(bytes) {
  const doc = await read(bytes);
  const pages = Array.from({ length: doc.numPages }, async (_, i) => (await (await doc.getPage(i + 1)).getTextContent()).items.map((item) => item.str).join(' ').replace(/\s+/g, ' ').trim());
  return Promise.all(pages);
}

function expectSamePlace(saved, shown, what) {
  saved.forEach((side, i) => expect(Math.abs(side - shown[i]), `${what}: ${['left', 'top', 'right', 'bottom'][i]}`).toBeLessThan(0.02));
}

/** Looks at every page on the mat, stamps, and compares each with the page in the saved file. */
async function expectSavedAsShown(page, count) {
  const shown = [];
  for (let n = 1; n <= count; n++) {
    if (count > 1) await page.getByLabel('Page on the mat').selectOption(String(n));
    await expect(page.getByRole('img', { name: `Page ${n}` })).toBeVisible();
    shown.push(await previewInk(page));
  }
  const saved = await read(await stamp(page));
  for (let n = 1; n <= count; n++) expectSamePlace(await savedInk(saved, n), shown[n - 1], `page ${n}`);
}

// A turned page and a cropped one each go wrong in their own way, and so does the combination.
const PAGES = [{}, { turn: 90 }, { crop: [60, 150, 300, 400] }, { turn: 180, crop: [60, 150, 300, 400] }, { turn: 270, crop: [60, 150, 300, 400] }];
const CASES = [
  { text: 'Confidential', angle: 45 },
  { text: 'gypsy Draft', angle: -30, size: 40 },
  { text: 'Copy', angle: 90 },
  { text: 'गोपनीय 机密 🔒', angle: 20, size: 36 }, // drawn as a picture, because Helvetica has none of these
];

for (const { text, angle, size } of CASES) {
  test(`"${text}" at ${angle} degrees lands where the preview shows it, on turned and cropped pages`, async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, pdfFile('blank.pdf', await blankPages(...PAGES)));
    const canDraw = await page.evaluate(() => 'OffscreenCanvas' in window);
    test.skip(!canDraw && /[^ -~]/.test(text), 'Safari can draw text in a worker since 16.4, but WebKit for Windows cannot');
    await page.getByLabel('What it says').fill(text);
    await slider(page, 'Strength').fill('100');
    await slider(page, 'Angle').fill(String(angle));
    if (size) await slider(page, 'Size').fill(String(size));
    await expectSavedAsShown(page, PAGES.length);
    expect(errors).toEqual([]);
  });
}

test('only the chosen pages are stamped, and the rest of the file stays as it was', async ({ page }) => {
  await open(page, pdfFile('five.pdf', await makePdf({ pages: 5, rotate: [0, 90] })));
  await option(page, 'Even').click();
  await expect(stampButton(page)).toHaveText(/^Stamp 2.pages$/);
  await expect(page.getByText('Page 1 will not be stamped.')).toBeVisible();

  await option(page, 'Range').click();
  const range = page.getByLabel('Page range');
  await expect(stampButton(page)).toBeDisabled();
  for (const [typed, says] of [['0', 'pages start at 1'], ['4-9', 'goes past the last page (5)'], ['one', 'is not a page or a range']]) {
    await range.fill(typed);
    await expect(page.getByText(says)).toBeVisible();
    await expect(range).toHaveAttribute('aria-invalid', 'true');
    await expect(stampButton(page)).toBeDisabled();
  }
  await range.fill('5, 1-2');
  const bytes = await stamp(page);
  await expect(page.getByText(/^5.pages in total/)).toBeVisible();
  expect((await textOf(bytes)).map((text) => text.includes('Confidential'))).toEqual([true, true, false, false, true]);
  expect((await textOf(bytes)).map((text) => text.slice(0, 6))).toEqual(['Page 1', 'Page 2', 'Page 3', 'Page 4', 'Page 5']);
  expect((await openPdf(bytes)).getPages().map((p) => p.getRotation().angle)).toEqual([0, 90, 0, 0, 0]);
});

test('it never says a file is stamped when nothing would be', async ({ page }) => {
  await open(page, pdfFile('one.pdf', await makePdf({ pages: 1 })));
  await option(page, 'Even').click();
  await expect(page.getByText('This PDF has one page, so it has no even pages')).toBeVisible();
  await expect(stampButton(page)).toBeDisabled();
  await option(page, 'All').click();
  await page.getByLabel('What it says').fill('   ');
  await expect(stampButton(page)).toBeDisabled();
  await expect(stampButton(page)).toHaveText('Type the text to stamp');
  await option(page, 'Image').click();
  await expect(stampButton(page)).toHaveText('Choose an image to stamp');
});

/** Dark blue on a clear background: a box in the top left corner of an otherwise empty picture. */
function clearLogo() {
  const canvas = createCanvas(400, 300);
  const context = canvas.getContext('2d');
  context.fillStyle = '#102a80';
  context.fillRect(0, 0, 200, 100);
  return canvas;
}

test('picture stamps keep their place, their proportions and their clear background', async ({ page }) => {
  await open(page, pdfFile('blank.pdf', await blankPages({}, { turn: 90 }, { crop: [60, 150, 300, 400] })));
  await option(page, 'Image').click();
  const picker = page.locator('.tool-body input[type="file"]');
  for (const [name, bytes, type] of [
    ['logo.png', png(clearLogo()), 'image/png'],
    ['logo.webp', webp(clearLogo()), 'image/webp'],
  ]) {
    await picker.setInputFiles(imageFile(name, bytes, type));
    await slider(page, 'Strength').fill('100');
    await slider(page, 'Size').fill('60');
    await expectSavedAsShown(page, 3);
    await page.getByRole('button', { name: 'Make changes' }).click();
    await page.getByRole('button', { name: `Remove ${name}` }).click();
  }
});

test('a phone photo is stamped upright, and a broken picture is named', async ({ page }) => {
  await open(page, pdfFile('blank.pdf', await blankPages({})));
  await option(page, 'Image').click();
  const picker = page.locator('.tool-body input[type="file"]');
  await picker.setInputFiles(imageFile('broken.jpg', Buffer.from('nothing like a picture'), 'image/jpeg'));
  await expect(page.getByRole('alert')).toContainText('broken.jpg');
  await expect(stampButton(page)).toBeDisabled();

  await picker.setInputFiles(imageFile('phone.jpg', phonePhoto(6, 400, 200), 'image/jpeg'));
  await expect(page.getByRole('alert')).toBeHidden();
  await slider(page, 'Strength').fill('100');
  await slider(page, 'Size').fill('80');
  const { context, width, height } = await draw(await read(await stamp(page)), 1);
  const at = (x, y) => [...context.getImageData(Math.round(width * x), Math.round(height * y), 1, 1).data.subarray(0, 3)].map((v) => v > 128);
  // 80% of 500 points wide and half as high, with the blue corner at the top left.
  expect(at(0.2, 0.44)).toEqual([false, false, true]);
  expect(at(0.8, 0.44)).toEqual([true, false, false]);
  expect(at(0.2, 0.56)).toEqual([true, false, false]);
});

test('a locked PDF asks for its password, and the stamped file opens without one', async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.addPage([420, 595]).drawText('Private', { x: 40, y: 500, font: await doc.embedFont(StandardFonts.Helvetica) });
  doc.encrypt({ userPassword: 'secret', ownerPassword: 'owner', permissions: { modifying: true, documentAssembly: true } });
  await page.goto('/watermark');
  await choose(page, pdfFile('locked.pdf', Buffer.from(await doc.save())));
  const password = page.getByLabel('Password');
  await password.fill('wrong');
  await password.press('Enter');
  await expect(page.getByText('That password did not work')).toBeVisible({ timeout: 15_000 }); // checking one is slow on purpose
  await password.fill('secret');
  await password.press('Enter');
  await expect(stampButton(page)).toBeEnabled({ timeout: 15_000 });
  expect((await textOf(await stamp(page)))[0]).toMatch(/Private.*Confidential/);
});

test('"Make changes" and Back keep every setting, and saving again uses the new ones', async ({ page }) => {
  await open(page, pdfFile('letter.pdf', await makePdf({ pages: 3 })));
  await page.getByLabel('What it says').fill('First');
  await slider(page, 'Angle').fill('-15');
  await page.locator('label[title="Red"]').click();
  await option(page, 'Odd').click();
  expect(await textOf(await stamp(page))).toEqual(['Page 1 First', 'Page 2', 'Page 3 First']);

  await page.getByRole('button', { name: 'Make changes' }).click();
  await expect(page.getByLabel('What it says')).toHaveValue('First');
  await expect(slider(page, 'Angle')).toHaveValue('-15');
  await expect(page.getByRole('radio', { name: 'Red' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Odd' })).toBeChecked();
  await page.getByLabel('What it says').fill('Second');
  expect((await textOf(await stamp(page)))[0]).toBe('Page 1 Second');
  await page.goBack();
  await expect(page.getByLabel('What it says')).toHaveValue('Second');
});

test('on a phone every slider can be used while the page stays in view', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'only the phone layout pins the page');
  await open(page, pdfFile('letter.pdf', await makePdf({ pages: 2 })));
  await expectNoSidewaysScroll(page);
  for (const name of ['Size', 'Strength', 'Angle']) {
    await slider(page, name).evaluate((element) => element.scrollIntoView({ block: 'end' }));
    await page.evaluate(() => window.scrollBy(0, 120)); // out from under the pinned button
    await expect(page.getByRole('img', { name: 'Page 1' })).toBeInViewport({ ratio: 0.95 });
    const box = await slider(page, name).boundingBox();
    const before = await slider(page, name).inputValue();
    await page.touchscreen.tap(box.x + box.width * 0.9, box.y + box.height / 2);
    await expect(slider(page, name)).not.toHaveValue(before);
  }
});

test('pressing the button twice does not cancel the work or throw it away', async ({ page }) => {
  await open(page, pdfFile('letter.pdf', await makePdf({ pages: 3 })));
  await stampButton(page).dblclick();
  await expect(page.getByRole('heading', { name: /stamped$/ })).toBeVisible();
});

test('the finished picture shows a page that was stamped', async ({ page }) => {
  await open(page, pdfFile('letter.pdf', await makePdf({ pages: 4 })));
  await option(page, 'Even').click();
  await stamp(page);
  await expect(page.getByRole('img', { name: 'Page 2 of the finished PDF' })).toBeVisible();
});

test('Back from the next tool leads to the stamped file, not to an empty mat', async ({ page }) => {
  await open(page, pdfFile('letter.pdf', await makePdf({ pages: 1 })));
  await stamp(page);
  await page.getByRole('button', { name: 'Compress it' }).click();
  await expect(page).toHaveURL('/compress');
  await page.goBack();
  await expect(page.getByText('letter-watermarked.pdf')).toBeVisible();
});
