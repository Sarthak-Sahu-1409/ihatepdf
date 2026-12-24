import { readFile } from 'node:fs/promises';
import { PDFDocument, PDFString } from '@cantoo/pdf-lib';
import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { flag, jpeg, withSwappedProfile } from '../fixtures/images.js';
import { choose, download, expectNoSidewaysScroll, makePdf, pause, pdfFile, savedName, watchErrors } from './helpers.js';

/** What a JPG file says about itself. */
function readJpg(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(view.getUint16(0)).toBe(0xffd8);
  const dpi = String.fromCharCode(...bytes.subarray(6, 10)) === 'JFIF' && bytes[13] === 1 ? view.getUint16(14) : null;
  for (let i = 2; ; i += 2 + view.getUint16(i + 2)) {
    if ([0xffc0, 0xffc1, 0xffc2].includes(view.getUint16(i))) return { width: view.getUint16(i + 7), height: view.getUint16(i + 5), dpi };
  }
}

/** Share of the picture that is not white. A page that failed to draw gives 0. */
const inkIn = (page, jpg) =>
  page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
    const pen = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height }).getContext('2d');
    pen.drawImage(bitmap, 0, 0);
    const { data } = pen.getImageData(0, 0, bitmap.width, bitmap.height);
    let ink = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 600) ink++;
    return ink / (data.length / 4);
  }, Buffer.from(jpg).toString('base64'));

const mainButton = (page) => page.locator('.tool-action .btn-main');
const box = (page) => page.getByRole('textbox', { name: 'Pages' });
const tick = (page, number) => page.getByRole('button', { name: `Select page ${number}`, exact: true });
const ticked = (page) => page.locator('main [aria-pressed="true"]').evaluateAll((all) => all.map((sheet) => Number(sheet.getAttribute('aria-label').match(/\d+/)[0])));

async function open(page, bytes, name = 'letter.pdf') {
  await page.goto('/pdf-to-jpg');
  await choose(page, pdfFile(name, bytes));
}

test('a one-page PDF becomes one JPG, with the pixels and dpi the page promises', async ({ page }) => {
  await open(page, await makePdf({ pages: 1 }));
  for (const [dpi, width, height] of [[96, 560, 793], [150, 875, 1239], [300, 1750, 2479]]) {
    const option = page.getByRole('radio', { name: new RegExp(`${dpi} dpi`) });
    await option.check();
    const promised = `${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')} px`;
    await expect(page.locator('.option', { has: option })).toContainText(promised);
    await mainButton(page).click();
    await expect(page.getByRole('heading', { name: /^1.JPG made$/ })).toBeFocused();
    await expect(page.locator('.tool-stage')).toContainText(promised);
    const { name, bytes } = await download(page);
    expect(name).toBe('letter.jpg');
    expect(readJpg(bytes)).toEqual({ width, height, dpi });
    expect(await inkIn(page, bytes)).toBeGreaterThan(0.002);
    await page.getByRole('button', { name: 'Make changes' }).click();
  }
});

test('ticking pages and typing them stay in step, and wrong numbers stop the job', async ({ page }) => {
  await open(page, await makePdf({ pages: 5 }));
  await expect(mainButton(page)).toHaveText(/^Make 5.JPGs$/);
  for (const number of [2, 4, 3]) await tick(page, number).click();
  await expect(box(page)).toHaveValue('2-4');
  await tick(page, 3).click();
  await expect(box(page)).toHaveValue('2, 4');

  await box(page).fill('5-3, 1');
  expect(await ticked(page)).toEqual([1, 3, 4, 5]);
  await expect(mainButton(page)).toHaveText(/^Make 4.JPGs$/);

  for (const [wrong, reason] of [['1-3, 8', '8 is past the last page (5)'], ['0', 'pages start at 1'], ['two', '"two" is not a page']]) {
    await box(page).fill(wrong);
    await expect(page.getByText(reason)).toBeVisible();
    await expect(mainButton(page)).toBeDisabled();
    await expect(box(page)).toHaveValue(wrong); // it never rewrites what is typed
  }
  await page.getByRole('button', { name: 'Use all pages' }).click();
  await expect(mainButton(page)).toHaveText(/^Make 5.JPGs$/);
});

test('several pages come as one ZIP, and each one can be saved on its own', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, await makePdf({ pages: 4, rotate: [0, 90, 0, 270] }), 'Zoë 2026.pdf');
  await box(page).fill('4, 1-2');
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: /^3.JPGs made$/ })).toBeFocused();
  await expectNoSidewaysScroll(page);

  const { name, bytes } = await download(page);
  expect(name).toBe('Zoë 2026-jpg.zip');
  const files = unzipSync(bytes);
  expect(Object.keys(files)).toEqual(['Zoë 2026-page-01.jpg', 'Zoë 2026-page-02.jpg', 'Zoë 2026-page-04.jpg']);
  const sizes = Object.values(files).map((file) => readJpg(file)).map(({ width, height }) => [width, height]);
  expect(sizes).toEqual([[875, 1239], [1239, 875], [1239, 875]]); // sideways pages come out sideways, as they are shown

  const [single] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download Zoë 2026-page-02.jpg' }).click()]);
  expect(savedName(page, single)).toBe('Zoë 2026-page-02.jpg');
  expect(Buffer.from(files['Zoë 2026-page-02.jpg']).equals(await readFile(await single.path()))).toBe(true);
  expect(errors).toEqual([]);
});

test('Chinese text without its font, and JPEG 2000 pictures, are not blank', async ({ page }) => {
  const doc = await PDFDocument.create();
  const { context } = doc;
  const chinese = doc.addPage([300, 200]);
  const base = context.register(
    context.obj({ Type: 'Font', Subtype: 'CIDFontType0', BaseFont: 'STSong-Light', CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('GB1'), Supplement: 2 } }),
  );
  const font = context.register(context.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'STSong-Light', Encoding: 'UniGB-UCS2-H', DescendantFonts: [base] }));
  const fontName = chinese.node.newFontDictionary('Song', font);
  chinese.node.addContentStream(context.register(context.stream(`BT ${fontName} 60 Tf 40 80 Td <4F60597D> Tj ET`)));

  // 32 × 32 pixels of orange
  const jpx =
    'AAAADGpQICANCocKAAAAFGZ0eXBqcDIgAAAAAGpwMiAAAAAtanAyaAAAABZpaGRyAAAAIAAAACAAAwcHAAAAAAAPY29scgEAAAAAABAAAACyanAyY/9P/1EALwAAAAAAIAAAACAAAAAAAAAAAAAAACAAAAAgAAAAAAAAAAAAAwcBAQcBAQcBAf9SAAwAAAABAAUEBAAB/1wAE0BASEhQSEhQSEhQSEhQSEhQ/2QAJQABQ3JlYXRlZCBieSBPcGVuSlBFRyB2ZXJzaW9uIDIuNS4y/5AACgAAAAAAKwAB/5PPtAgBw8HyAQfPtAgIH4CAgICAgICAgICAgICAgP/Z';
  const scan = doc.addPage([300, 200]);
  const picture = context.register(
    context.stream(Buffer.from(jpx, 'base64'), { Type: 'XObject', Subtype: 'Image', Width: 32, Height: 32, BitsPerComponent: 8, ColorSpace: 'DeviceRGB', Filter: 'JPXDecode' }),
  );
  scan.node.addContentStream(context.register(context.stream(`q 150 0 0 200 0 0 cm ${scan.node.newXObject('Scan', picture)} Do Q`)));

  await open(page, Buffer.from(await doc.save()));
  await mainButton(page).click();
  const [text, scanned] = Object.values(unzipSync((await download(page)).bytes));
  expect(await inkIn(page, text)).toBeGreaterThan(0.01);
  expect(await inkIn(page, scanned)).toBeGreaterThan(0.45); // it fills half the page
});

test('a long job can be cancelled and started again straight away', async ({ page }) => {
  await open(page, await makePdf({ pages: 60 }));
  await page.getByRole('radio', { name: /300 dpi/ }).check();
  await mainButton(page).click();
  await pause(page);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('radio', { name: /96 dpi/ }).check();
  await box(page).fill('59-60');
  await pause(page);
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: /^2.JPGs made$/ })).toBeVisible();
  const files = unzipSync((await download(page)).bytes);
  expect(Object.keys(files)).toEqual(['letter-page-59.jpg', 'letter-page-60.jpg']);
  expect(readJpg(files['letter-page-60.jpg']).dpi).toBe(96);
});

test('the large view works from the keyboard and gives focus back', async ({ page }) => {
  await open(page, await makePdf({ pages: 3 }));
  await mainButton(page).click();
  const opener = page.getByRole('button', { name: 'Open letter-page-02.jpg' });
  await opener.press('Enter');
  const viewer = page.getByRole('dialog');
  await expect(viewer.getByRole('img', { name: 'Page 2' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight'); // already at the last page
  await expect(viewer.getByRole('img', { name: 'Page 3' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('pressing the button twice does not cancel the work', async ({ page }) => {
  await open(page, await makePdf({ pages: 5 }));
  await mainButton(page).dblclick();
  await expect(page.getByRole('heading', { name: /^5.JPGs made$/ })).toBeVisible();
});

test('a photo keeps its colours, whatever colour profile it carries', async ({ page }) => {
  const doc = await PDFDocument.create();
  for (const picture of [jpeg(flag(600, 400)), withSwappedProfile(jpeg(flag(600, 400)))]) {
    doc.addPage([600, 400]).drawImage(await doc.embedJpg(picture), { x: 0, y: 0, width: 600, height: 400 });
  }
  await open(page, Buffer.from(await doc.save()), 'photos.pdf');
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: /^2.JPGs made$/ })).toBeVisible();
  const files = unzipSync((await download(page)).bytes);
  expect(Object.keys(files)).toEqual(['photos-page-01.jpg', 'photos-page-02.jpg']);
  for (const file of Object.values(files)) {
    const [blue, red] = await page.evaluate(async (base64) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }));
      const pen = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height }).getContext('2d');
      pen.drawImage(bitmap, 0, 0);
      return [0.25, 0.75].map((at) => [...pen.getImageData(bitmap.width * at, bitmap.height * at, 1, 1).data]);
    }, Buffer.from(file).toString('base64'));
    expect(red[0] - red[2]).toBeGreaterThan(200);
    expect(blue[2] - blue[0]).toBeGreaterThan(200);
  }
});
