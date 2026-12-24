import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument, StandardFonts, degrees } from '@cantoo/pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { expect, test } from '@playwright/test';
import { choose, download, expectNoSidewaysScroll, makePdf, pdfFile, watchErrors } from './helpers.js';

const SQUIGGLE = [[0.1, 0.4], [0.2, 0.08], [0.3, 0.4], [0.45, 0.15], [0.6, 0.35], [0.9, 0.2]]; // fractions of the pad's width
const pad = (page) => page.getByRole('img', { name: /^Drawing pad/ });
const main = (page) => page.locator('.tool-action .btn-main');
const placed = (page) => page.locator('.placed');
const signedTitle = (page) => page.getByRole('heading', { name: 'Signed', exact: true });

async function openToSign(page, buffer, name = 'lease.pdf') {
  await page.goto('/sign');
  await choose(page, pdfFile(name, buffer));
  await expect(page.getByRole('img', { name: 'Page 1', exact: true })).toBeVisible();
}

async function drawSignature(page, points = SQUIGGLE) {
  await pad(page).evaluate((el) => el.scrollIntoView({ block: 'center' })); // clear of the pinned button on phones
  const box = await pad(page).boundingBox();
  const at = ([x, y]) => [box.x + x * box.width, box.y + y * box.width];
  await page.mouse.move(...at(points[0]));
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(...at(point), { steps: 3 });
  await page.mouse.up();
}

/** The main button places the first signature. Wait until it stops ignoring the second half of a double click. */
async function placeFirst(page) {
  await main(page).click();
  await expect(placed(page)).toHaveCount(1);
  await page.waitForTimeout(650);
}

const middle = ({ x, y, width, height }) => [x + width / 2, y + height / 2];

async function dragTo(page, across, down) {
  await placed(page).last().evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const sheet = await page.locator('.sign-sheet').boundingBox();
  await page.mouse.move(...middle(await placed(page).last().boundingBox()));
  await page.mouse.down();
  // Firefox does not tell a test about a mouse that is let go outside the window.
  const { width, height } = page.viewportSize();
  await page.mouse.move(Math.min(sheet.x + sheet.width * across, width - 1), Math.min(sheet.y + sheet.height * down, height - 1), { steps: 5 });
  await page.mouse.up();
}

/** Where a placed signature is on the screen, as fractions of the page. */
const onScreen = (page) =>
  placed(page).evaluateAll((all) =>
    all.map((el) => {
      const sheet = el.closest('.sign-sheet').getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return [(box.left - sheet.left) / sheet.width, (box.top - sheet.top) / sheet.height, (box.right - sheet.left) / sheet.width, (box.bottom - sheet.top) / sheet.height];
    }),
  );

/** The part of a placed signature's picture that has ink, as fractions of that picture. */
const inkInPicture = (page) =>
  placed(page).locator('img').first().evaluate(async (image) => {
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const { width, height } = canvas;
    const { data } = context.getImageData(0, 0, width, height);
    let [left, top, right, bottom] = [width, height, 0, 0];
    for (let i = 0; i < width * height; i++) {
      if (data[i * 4 + 3] < 60) continue;
      const [x, y] = [i % width, Math.floor(i / width)];
      [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x + 1), Math.max(bottom, y + 1)];
    }
    return [left / width, top / height, right / width, bottom / height];
  });

async function save(page) {
  await page.getByRole('button', { name: 'Save signed PDF' }).click();
  await expect(signedTitle(page)).toBeFocused({ timeout: 20_000 });
  return download(page);
}

/** Reads pages one after the other: pdf.js keeps one page count for all open documents. */
async function readPages(bytes, scale = 2) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
    const context = canvas.getContext('2d');
    await page.render({ canvasContext: context, viewport, background: '#ffffff' }).promise;
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const text = (await page.getTextContent()).items.map((item) => item.str).join('');
    pages.push({ data, text, width: canvas.width, height: canvas.height, points: [viewport.width / scale, viewport.height / scale] });
  }
  await doc.loadingTask.destroy();
  return pages;
}

/** The box around the red ink, as fractions of the page as a reader shows it. null without ink. */
function redInk({ data, width, height }) {
  let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];
  for (let i = 0; i < width * height; i++) {
    if (data[i * 4] - Math.max(data[i * 4 + 1], data[i * 4 + 2]) < 40) continue;
    const [x, y] = [i % width, Math.floor(i / width)];
    [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x + 1), Math.max(bottom, y + 1)];
  }
  return right < 0 ? null : [left / width, top / height, right / width, bottom / height];
}

/** Four pages with text, turned 0, 90, 180 and 270 degrees. `crop` shows only a part of each. */
async function turnedPages(crop) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const turn of [0, 90, 180, 270]) {
    const page = doc.addPage([420, 595]);
    page.drawText(`Turned ${turn}`, { x: 120, y: 300, size: 14, font });
    if (crop) page.setCropBox(...crop);
    page.setRotation(degrees(turn));
  }
  return Buffer.from(await doc.save());
}

for (const [name, crop] of [['turned pages', null], ['turned pages that are also cropped', [70, 110, 260, 380]]]) {
  test(`the ink in the file is where it was on the screen: ${name}`, async ({ page }) => {
    const errors = watchErrors(page);
    await openToSign(page, await turnedPages(crop));
    await page.getByRole('radio', { name: 'Red' }).check({ force: true });
    await drawSignature(page);
    const shown = [];
    for (const [i, spot] of [[0.3, 0.15], [0.7, 0.3], [0.5, 0.9], [0.2, 0.6]].entries()) {
      if (i) await page.getByRole('button', { name: 'Next page' }).click();
      await expect(page.getByRole('img', { name: `Page ${i + 1}`, exact: true })).toBeVisible();
      await expect(placed(page)).toHaveCount(0);
      if (i) await page.locator('.tool-body').getByRole('button', { name: `Put it on page ${i + 1}` }).click();
      else await placeFirst(page);
      await expect(placed(page)).toHaveCount(1);
      await dragTo(page, ...spot);
      const [box] = await onScreen(page);
      const ink = await inkInPicture(page);
      shown.push(ink.map((edge, k) => box[k % 2] + edge * (box[(k % 2) + 2] - box[k % 2])));
    }
    await page.waitForTimeout(650);
    const { name: fileName, bytes } = await save(page);
    expect(fileName).toBe('lease-signed.pdf');

    const pages = await readPages(bytes, 3);
    pages.forEach((sheet, i) => {
      const ink = redInk(sheet);
      expect(ink, `ink on page ${i + 1}`).not.toBeNull();
      ink.forEach((edge, k) => expect(Math.abs(edge - shown[i][k]) * sheet.points[k % 2], `page ${i + 1}, edge ${k}, in points`).toBeLessThan(2));
      // Upright and not mirrored: this drawing starts at the bottom left and its right half is empty at the top.
      const [left, top, right, bottom] = ink;
      const part = (x0, y0, x1, y1) => {
        let count = 0;
        const at = (f, from, to, size) => Math.round((from + f * (to - from)) * size);
        for (let y = at(y0, top, bottom, sheet.height); y < at(y1, top, bottom, sheet.height); y++) {
          for (let x = at(x0, left, right, sheet.width); x < at(x1, left, right, sheet.width); x++) {
            const o = (y * sheet.width + x) * 4;
            if (sheet.data[o] - Math.max(sheet.data[o + 1], sheet.data[o + 2]) > 40) count++;
          }
        }
        return count;
      };
      expect(part(0, 0.75, 0.1, 1), `page ${i + 1} is upright`).toBeGreaterThan(0);
      expect(part(0.75, 0, 1, 0.2), `page ${i + 1} is not mirrored`).toBe(0);
    });
    expect(errors).toEqual([]);
  });
}

test('pages without a signature stay the same, and the text on the signed page can still be selected', async ({ page }) => {
  const original = await makePdf({ pages: 3 });
  await openToSign(page, original);
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByRole('img', { name: 'Page 2', exact: true })).toBeVisible();
  await drawSignature(page);
  await expect(main(page)).toHaveText('Put it on page 2');
  await placeFirst(page);
  const after = await readPages((await save(page)).bytes);
  const before = await readPages(original);
  expect(after.map((p) => p.text)).toEqual(['Page 1', 'Page 2', 'Page 3']);
  expect(Buffer.compare(Buffer.from(after[0].data), Buffer.from(before[0].data))).toBe(0);
  expect(Buffer.compare(Buffer.from(after[1].data), Buffer.from(before[1].data))).not.toBe(0);
  expect(Buffer.compare(Buffer.from(after[2].data), Buffer.from(before[2].data))).toBe(0);
});

test('the result shows the first signed page, not always page 1', async ({ page }) => {
  await openToSign(page, await makePdf({ pages: 4 }));
  await page.getByRole('button', { name: 'Go to last page' }).click();
  await drawSignature(page);
  await placeFirst(page);
  await page.getByRole('button', { name: 'Save signed PDF' }).click();
  await expect(page.getByRole('img', { name: 'Page 4 of the finished PDF' })).toBeVisible();
  await expect(page.getByText(/^1.signature on 1.page,/)).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('the main button places first and then saves, and a double click does not do both', async ({ page }) => {
  await openToSign(page, await makePdf({ pages: 2 }));
  await expect(main(page)).toHaveText('Draw a signature to continue');
  await expect(main(page)).toBeDisabled();
  await drawSignature(page);
  await expect(main(page)).toHaveText('Put it on page 1');
  await main(page).dblclick();
  await page.waitForTimeout(700);
  await expect(placed(page)).toHaveCount(1);
  await expect(main(page)).toHaveText('Save signed PDF');
  await expect(signedTitle(page)).toHaveCount(0);
});

test('an earlier signature can be used again after everything was removed', async ({ page }) => {
  await openToSign(page, await makePdf({ pages: 1 }));
  await drawSignature(page);
  await placeFirst(page);
  await page.getByRole('button', { name: 'Clear' }).click();
  await drawSignature(page, [[0.2, 0.2], [0.8, 0.3]]);
  await placed(page).getByRole('button').focus();
  await page.keyboard.press('Delete');
  await expect(placed(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Put earlier signature 1 on page 1' }).click();
  await expect(placed(page)).toHaveCount(1);
});

test('signing works with the keyboard alone and stays on the page', async ({ page }) => {
  await openToSign(page, await makePdf({ pages: 1 }));
  await page.getByRole('radio', { name: 'Draw' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.getByLabel('Your name').focus();
  await page.keyboard.type('Zoë Fjord-Quigley');
  await expect(page.getByRole('radio', { name: 'Formal' })).toBeAttached();
  await main(page).focus();
  await page.keyboard.press('Enter');
  await expect(placed(page).getByRole('button')).toBeFocused();
  const [start] = await onScreen(page);
  await page.keyboard.press('ArrowRight');
  expect(((await onScreen(page))[0][0] - start[0]) * 420).toBeCloseTo(2, 0);
  for (let i = 0; i < 20; i++) await page.keyboard.press('Shift+ArrowRight');
  for (let i = 0; i < 12; i++) await page.keyboard.press('Shift+ArrowDown');
  const [corner] = await onScreen(page);
  expect(corner[2]).toBeCloseTo(1, 2);
  expect(corner[3]).toBeCloseTo(1, 2);
  for (let i = 0; i < 40; i++) await page.keyboard.press('+');
  const [large] = await onScreen(page);
  expect(Math.min(large[0], large[1])).toBeGreaterThan(-0.001);
  expect(Math.max(large[2], large[3])).toBeLessThan(1.001);
  await page.waitForTimeout(650);
  await main(page).focus();
  await page.keyboard.press('Enter');
  await expect(signedTitle(page)).toBeFocused();
});

test('a long typed name is not cut off', async ({ page }) => {
  await openToSign(page, await makePdf({ pages: 1 }));
  await page.getByText('Type', { exact: true }).click();
  for (const name of ['Christopher Alexander Johnson-Smith', 'jJgQfyÅÇ', 'محمد بن سلمان']) {
    await page.getByLabel('Your name').fill(name);
    await expect(main(page)).toHaveText('Put it on page 1');
    await placeFirst(page);
    const [left, top, right, bottom] = await inkInPicture(page);
    expect(Math.min(left, top, 1 - right, 1 - bottom), `${name}: room around the ink`).toBeGreaterThan(0);
    await page.keyboard.press('Delete');
    await expect(placed(page)).toHaveCount(0);
  }
});

test('every page gets the signature in the same corner, and it can be undone', async ({ page }) => {
  const doc = await PDFDocument.create();
  for (const [i, size] of [[595, 842], [842, 595], [300, 300], [595, 842]].entries()) doc.addPage(size).setRotation(degrees(i * 90));
  await openToSign(page, Buffer.from(await doc.save()));
  await page.getByRole('radio', { name: 'Red' }).check({ force: true });
  await drawSignature(page);
  await placeFirst(page);
  await dragTo(page, 1.5, 1.5);
  await page.getByRole('button', { name: 'Put on every page' }).click();
  await page.getByRole('button', { name: 'Undo every page' }).click();
  await expect(page.getByRole('button', { name: /^Remove signature from page/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Put on every page' }).click();
  await expect(page.getByRole('button', { name: /^Remove signature from page/ })).toHaveCount(4);
  const pages = await readPages((await save(page)).bytes);
  for (const [i, sheet] of pages.entries()) {
    const [, , right, bottom] = redInk(sheet);
    expect((1 - right) * sheet.points[0], `page ${i + 1}, points from the right edge`).toBeLessThan(6);
    expect((1 - bottom) * sheet.points[1], `page ${i + 1}, points from the bottom edge`).toBeLessThan(6);
  }
});

test('opacity on the slider is the opacity in the file', async ({ page }) => {
  await openToSign(page, await makePdf({ pages: 1 }));
  await page.getByRole('radio', { name: 'Red' }).check({ force: true });
  await drawSignature(page);
  await placeFirst(page);
  await page.getByRole('slider', { name: /^Opacity/ }).fill('40');
  const [sheet] = await readPages((await save(page)).bytes, 3);
  let darkest = 255;
  for (let i = 0; i < sheet.data.length; i += 4) if (sheet.data[i] - sheet.data[i + 1] > 20) darkest = Math.min(darkest, sheet.data[i + 1]);
  expect(Math.abs(darkest - (255 - 0.4 * (255 - 32)))).toBeLessThan(6); // the red ink has 32 of green
});

test('Make changes keeps the work, another signature can be added, and the next PDF starts clean', async ({ page }) => {
  await openToSign(page, await makePdf({ pages: 2 }));
  await drawSignature(page);
  await placeFirst(page);
  await save(page);
  await page.getByRole('button', { name: 'Make changes' }).click();
  await expect(placed(page)).toHaveCount(1);
  await page.locator('.tool-body').getByRole('button', { name: 'Put it on page 1' }).click();
  await expect(placed(page)).toHaveCount(2);
  await page.waitForTimeout(650);
  await save(page);
  await expect(page.getByText(/^2.signatures on 1.page,/)).toBeVisible();
  await page.getByRole('button', { name: 'Sign another' }).click();
  await choose(page, pdfFile('second.pdf', await makePdf({ pages: 1 })));
  await expect(page.getByText('second.pdf')).toBeVisible();
  await expect(placed(page)).toHaveCount(0);
  await expect(main(page)).toHaveText('Put it on page 1'); // the drawing is kept for the next PDF
});

test('closing the tab asks first only while something would be lost', async ({ page }) => {
  const asks = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  await openToSign(page, await makePdf({ pages: 1 }));
  await drawSignature(page);
  expect(await asks()).toBe(false);
  await placeFirst(page);
  expect(await asks()).toBe(true);
  await save(page);
  expect(await asks()).toBe(false);
  await page.getByRole('button', { name: 'Make changes' }).click();
  await expect(placed(page)).toHaveCount(1);
  expect(await asks()).toBe(false);
  await placed(page).getByRole('button').focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(asks).toBe(true);
});

test('drawing and dragging with a finger do not scroll the page', async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile || browserName !== 'chromium', 'phones only, and only Chromium lets a test use a finger');
  await openToSign(page, await makePdf({ pages: 1 }));
  const client = await page.context().newCDPSession(page);
  const touch = (type, ...points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const swipe = async (from, to) => {
    await touch('touchStart', from);
    for (let i = 1; i <= 8; i++) await touch('touchMove', [from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8]);
    await touch('touchEnd');
  };
  const scrolled = () => page.evaluate(() => window.scrollY);

  await page.getByRole('button', { name: 'Make a signature' }).click();
  await page.waitForTimeout(600); // the page glides to the pad
  const box = await pad(page).boundingBox();
  const bar = await page.locator('.tool-action').boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
  let before = await scrolled();
  await swipe([box.x + 30, box.y + 20], [box.x + box.width - 30, box.y + box.height - 20]);
  await expect(pad(page)).toHaveAccessibleName('Drawing pad with 1 stroke');
  expect(await scrolled()).toBe(before);

  await placeFirst(page);
  await page.waitForTimeout(600);
  before = await scrolled();
  const from = await placed(page).boundingBox();
  await swipe(middle(from), [middle(from)[0] - 60, middle(from)[1] - 120]);
  await expect.poll(async () => Math.round((await placed(page).boundingBox()).y - from.y)).toBe(-120);
  expect(await scrolled()).toBe(before);
  await expectNoSidewaysScroll(page);
});

test('pressing Save twice does not cancel the work', async ({ page }) => {
  await openToSign(page, await makePdf({ pages: 1 }));
  await drawSignature(page);
  await placeFirst(page);
  await page.getByRole('button', { name: 'Save signed PDF' }).dblclick();
  await expect(signedTitle(page)).toBeVisible();
});

test('initials can be dragged by their middle on a phone', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'on a wide screen they are larger than the corner handle');
  await openToSign(page, await makePdf({ pages: 1 }));
  await page.getByText('Type', { exact: true }).click();
  await page.getByLabel('Your name').fill('J');
  await placeFirst(page);
  const before = await placed(page).boundingBox();
  await dragTo(page, 0.2, 0.6);
  const after = await placed(page).boundingBox();
  expect(Math.abs(after.width - before.width)).toBeLessThan(1);
  expect(after.x).toBeLessThan(before.x - 20);
});

test('leaving the page through the app does not throw signatures away without asking', async ({ page }) => {
  await openToSign(page, await makePdf({ pages: 1 }));
  await drawSignature(page);
  await placeFirst(page);
  let asked = false;
  page.on('dialog', (dialog) => {
    asked = true;
    dialog.dismiss();
  });
  await page.getByRole('link', { name: 'All tools' }).click();
  await expect.poll(async () => asked || (await page.getByRole('dialog').or(page.getByRole('alertdialog')).count()) > 0).toBe(true);
});

test('leaving asks first, until the signed file has been downloaded', async ({ page }) => {
  await page.goto('/');
  await page.locator('main a[href="/sign"]').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sign a PDF' })).toBeVisible();
  await choose(page, pdfFile('letter.pdf', await makePdf({ pages: 1 })));
  await drawSignature(page);
  await placeFirst(page);
  const question = page.getByRole('dialog');

  await page.goBack();
  await expect(question).toContainText('Your signatures are not saved yet');
  await question.getByRole('button', { name: 'Stay here' }).click();
  await expect(question).toBeHidden();
  await expect(page).toHaveURL('/sign');
  await expect(placed(page)).toBeVisible();

  await page.getByRole('button', { name: 'Remove letter.pdf' }).click();
  await expect(question).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(placed(page)).toBeVisible();

  await page.waitForTimeout(750);
  await page.getByRole('button', { name: 'Save signed PDF' }).click();
  await expect(signedTitle(page)).toBeVisible();
  await page.waitForTimeout(750);
  await page.getByRole('button', { name: 'Sign another' }).click();
  await expect(question).toContainText('The signed PDF is not downloaded yet');
  await question.getByRole('button', { name: 'Stay here' }).click();
  await expect(signedTitle(page)).toBeVisible();

  await page.waitForTimeout(750);
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download', exact: true }).click()]);
  await page.getByRole('link', { name: 'All tools' }).click();
  await expect(page).toHaveURL('/');
  await expect(question).toHaveCount(0);
});

test('undoing "every page" keeps the signature that was placed first', async ({ page }) => {
  await openToSign(page, await makePdf({ pages: 4 }));
  await drawSignature(page);
  await placeFirst(page);
  await page.getByRole('button', { name: 'Put on every page' }).click();
  await expect(page.getByRole('button', { name: 'Undo every page' })).toBeVisible();
  await page.getByRole('button', { name: 'Next page' }).click();
  await placed(page).click();
  await page.getByRole('button', { name: 'Undo every page' }).click();
  await expect(page.getByLabel('Page number, 1 to 4')).toHaveValue('1');
  await expect(placed(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(placed(page)).toHaveCount(0);
});
