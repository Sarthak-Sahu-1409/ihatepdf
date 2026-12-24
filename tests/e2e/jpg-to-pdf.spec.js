import { createCanvas } from '@napi-rs/canvas';
import { expect, test } from '@playwright/test';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { flag, jpeg, phonePhoto, png, webp } from '../fixtures/images.js';
import { choose, download, expectNoSidewaysScroll, watchErrors } from './helpers.js';

const A4 = [595.28, 841.89];
const LETTER = [612, 792];
const makeButton = (page) => page.locator('.tool-action .btn-main');
const sheets = (page) => page.getByRole('list', { name: 'Images, in page order' }).getByRole('listitem');
const file = (name, bytes) => ({ name, mimeType: /png$/.test(name) ? 'image/png' : /webp$/.test(name) ? 'image/webp' : 'image/jpeg', buffer: Buffer.from(bytes) });

/** A plain grey picture. Its width tells it apart in the finished file: 150 pixels make 72 points. */
const plain = (name, width, height = 300) => file(name, png(filled(width, height, '#777777')));

function filled(width, height, color) {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = color;
  context.fillRect(0, 0, width, height);
  return canvas;
}

async function open(page, files) {
  await page.goto('/jpg-to-pdf');
  await choose(page, files);
  await expect(sheets(page)).toHaveCount(files.length, { timeout: 15_000 });
  await expect(makeButton(page)).toBeEnabled();
}

async function make(page) {
  await makeButton(page).click();
  await expect(page.getByRole('heading', { name: 'PDF made' })).toBeFocused();
  return download(page);
}

async function pagesOf(bytes) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  return Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc.getPage(i + 1)));
}

const sizeOf = (page) => page.view.slice(2).map((side) => Math.round(side * 100) / 100);

/** at(x, y): the colour at a place given in fractions of the page. box: the smallest one around everything that is not white, in points. */
async function draw(page) {
  const viewport = page.getViewport({ scale: 1 });
  const [width, height] = [Math.round(viewport.width), Math.round(viewport.height)];
  const context = createCanvas(width, height).getContext('2d');
  await page.render({ canvasContext: context, viewport, background: '#ffffff' }).promise;
  const { data } = context.getImageData(0, 0, width, height);
  const box = [width, height, 0, 0];
  for (let i = 0; i < width * height; i++) {
    if (Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) > 235) continue;
    const [x, y] = [i % width, Math.floor(i / width)];
    [box[0], box[1], box[2], box[3]] = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x + 1), Math.max(box[3], y + 1)];
  }
  const at = (x, y) => {
    const i = (Math.floor(y * height) * width + Math.floor(x * width)) * 4;
    return [data[i], data[i + 1], data[i + 2]].map((v) => (v > 200 ? 1 : v < 60 ? 0 : 0.5)).join('');
  };
  return { at, box };
}
const [RED, BLUE, WHITE] = ['100', '001', '111'];

test('the pages follow the order on the mat, by arrows and by dragging', async ({ page, isMobile, browserName, context }) => {
  const errors = watchErrors(page);
  await open(page, [plain('a.png', 150), plain('b.png', 200), plain('c.png', 250)]);
  await expect(makeButton(page)).toHaveText(/^Make a PDF from 3.images$/);
  const names = () => sheets(page).getByRole('img').evaluateAll((images) => images.map((image) => image.alt[0]).join(''));

  const later = page.getByRole('button', { name: 'Move a.png later' });
  await later.focus();
  await page.keyboard.press('Enter');
  await expect(later).toBeFocused();
  await expect.poll(names).toBe('bac');
  await page.waitForTimeout(300); // the sheets slide to their places

  // Drag the first one behind the last one, by its grip with a finger on phones.
  const grips = page.locator('[data-grip]');
  await grips.last().scrollIntoViewIfNeeded();
  const [from, to] = await Promise.all([grips.first().boundingBox(), sheets(page).last().boundingBox()]);
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const end = { x: to.x + to.width * 0.8, y: to.y + to.height / 2 };
  const between = (i) => ({ x: start.x + ((end.x - start.x) * i) / 10, y: start.y + ((end.y - start.y) * i) / 10 });
  if (isMobile && browserName === 'chromium') {
    const cdp = await context.newCDPSession(page);
    const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', start);
    for (let i = 1; i <= 10; i++) await touch('touchMove', between(i));
    await page.waitForTimeout(50);
    await touch('touchEnd');
  } else {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 10 });
    await page.waitForTimeout(50);
    await page.mouse.up();
  }
  await expect.poll(names).toBe('acb');

  const { name, bytes } = await make(page);
  expect(name).toBe('a.pdf');
  expect((await pagesOf(bytes)).map((p) => sizeOf(p)[0])).toEqual([72, 120, 96]);
  expect(errors).toEqual([]);
});

test('phone photos come out upright, whichever way the phone was held', async ({ page }) => {
  await open(page, Array.from({ length: 8 }, (_, i) => file(`photo-${i + 1}.jpg`, phonePhoto(i + 1, 300, 150, { bigEndian: i % 2 === 1 }))));
  const pages = await pagesOf((await make(page)).bytes);
  for (const [i, p] of pages.entries()) {
    expect(sizeOf(p), `orientation ${i + 1}`).toEqual([144, 72]);
    const { at } = await draw(p);
    expect([at(0.2, 0.2), at(0.8, 0.2), at(0.2, 0.8), at(0.8, 0.8)], `orientation ${i + 1}`).toEqual([BLUE, RED, RED, RED]);
  }
});

test('A4 and Letter pages have the right size and margin, and never stretch a picture', async ({ page }) => {
  await open(page, [file('wide.jpg', jpeg(filled(600, 300, '#777777'))), file('tall.webp', webp(filled(200, 500, '#777777'))), plain('square.png', 300)]);
  const ratios = [2, 0.4, 1];
  for (const [paper, size, marginName, margin] of [
    [/^A4/, A4, 'None', 0],
    [/^A4/, A4, 'Large', 56.7],
    [/^Letter/, LETTER, 'Small', 28.35],
  ]) {
    await page.getByRole('radio', { name: paper }).check();
    await page.locator('label.segment', { hasText: marginName }).click();
    const pages = await pagesOf((await make(page)).bytes);
    expect(pages.map(sizeOf)).toEqual([[...size].reverse(), size, size]);
    for (const [i, p] of pages.entries()) {
      const { box } = await draw(p);
      const [width, height] = [box[2] - box[0], box[3] - box[1]];
      const [w, h] = sizeOf(p);
      const what = `${marginName} margin, picture ${i + 1}`;
      expect(Math.abs(width / height / ratios[i] - 1), `${what}: proportions`).toBeLessThan(0.02);
      const edge = Math.min(box[0], box[1], w - box[2], h - box[3]);
      expect(Math.abs(edge - margin), `${what}: edge of ${edge}`).toBeLessThan(2);
      expect(Math.abs(box[0] - (w - box[2])), `${what}: centred`).toBeLessThan(2);
    }
    await page.getByRole('button', { name: 'Make changes' }).click();
    await expect(page.getByRole('radio', { name: paper })).toBeChecked();
  }
});

test('a turned picture turns its page too', async ({ page }) => {
  await open(page, [file('one.png', png(flag(300, 150))), file('two.jpg', jpeg(flag(300, 150)))]);
  await page.getByRole('button', { name: 'Turn one.png right' }).click();
  await page.getByRole('button', { name: 'Turn two.jpg left' }).click();
  const pages = await pagesOf((await make(page)).bytes);
  expect(pages.map(sizeOf)).toEqual([[72, 144], [72, 144]]);
  const corners = async (p) => {
    const { at } = await draw(p);
    return [at(0.2, 0.2), at(0.8, 0.2), at(0.2, 0.8), at(0.8, 0.8)];
  };
  expect(await corners(pages[0])).toEqual([RED, BLUE, RED, RED]); // the blue corner started at the top left
  expect(await corners(pages[1])).toEqual([RED, RED, BLUE, RED]);
});

test('clear parts of a PNG or WebP become white, not black', async ({ page }) => {
  const canvas = createCanvas(300, 300);
  const context = canvas.getContext('2d');
  context.fillStyle = '#0000ff';
  context.fillRect(0, 0, 150, 300);
  await open(page, [file('clear.png', png(canvas)), file('clear.webp', webp(canvas))]);
  for (const p of await pagesOf((await make(page)).bytes)) {
    const { at } = await draw(p);
    expect([at(0.25, 0.5), at(0.75, 0.5)]).toEqual([BLUE, WHITE]);
  }
});

test('files that cannot be used are named, and the rest still become a PDF', async ({ page }) => {
  await page.goto('/jpg-to-pdf');
  const whole = jpeg(filled(300, 300, '#777777'));
  await choose(page, [plain('good.png', 150), file('broken.jpg', whole.subarray(0, 200)), { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') }, plain('also good.png', 200)]);
  await expect(sheets(page)).toHaveCount(2);
  const notice = page.getByRole('alert');
  await expect(notice).toContainText(/2.files left out/);
  await expect(notice).toContainText('broken.jpg: It could not be opened');
  await expect(notice).toContainText('notes.txt: It is not an image');
  const { name, bytes } = await make(page);
  expect(name).toBe('good.pdf');
  expect((await pagesOf(bytes)).map((p) => sizeOf(p)[0])).toEqual([72, 96]);
});

test('the same picture can be used twice, and more can be added later', async ({ page }) => {
  await open(page, [plain('Été, à la mer 🌊.png', 150)]);
  await page.locator('.tool-body input[type="file"]').setInputFiles([plain('Été, à la mer 🌊.png', 150), plain('last.png', 200)]);
  await expect(sheets(page)).toHaveCount(3);
  await page.getByRole('button', { name: /^Turn Été/ }).nth(3).click(); // the second one to the right
  await page.getByRole('button', { name: 'Remove last.png' }).click();
  const { name, bytes } = await make(page);
  expect(name).toBe('Été, à la mer 🌊.pdf');
  expect((await pagesOf(bytes)).map(sizeOf)).toEqual([[72, 144], [144, 72]]);
});

test('thirty pictures fit the screen, and the PDF goes on to the next tool', async ({ page }) => {
  await open(page, Array.from({ length: 30 }, (_, i) => plain(`${i + 1}.png`, 151 + i)));
  await expectNoSidewaysScroll(page);
  const { bytes } = await make(page);
  await expectNoSidewaysScroll(page);
  expect((await pagesOf(bytes)).map((p) => Math.round((sizeOf(p)[0] * 150) / 72))).toEqual(Array.from({ length: 30 }, (_, i) => 151 + i));
  await page.getByRole('button', { name: 'Turn its pages' }).click();
  await expect(page).toHaveURL('/rotate');
  await expect(page.getByText('1.pdf')).toBeVisible();
  await expect(page.getByText(/^30.pages/)).toBeVisible();
});

test('Back leads from the result to the pictures, in the order they were left', async ({ page }) => {
  await open(page, [plain('a.png', 150), plain('b.png', 200)]);
  await page.getByRole('button', { name: 'Move b.png earlier' }).click();
  await page.getByRole('radio', { name: /^Letter/ }).check();
  await make(page);
  await page.goBack();
  await expect(sheets(page).first().getByRole('img')).toHaveAttribute('alt', 'b.png');
  await expect(page.getByRole('radio', { name: /^Letter/ })).toBeChecked();
  await make(page);
  await page.getByRole('button', { name: 'Make another' }).click();
  await expect(page.getByText('Drop images here')).toBeVisible();
});

test('with many pictures on a phone the settings stay close, and a finger can still move a sheet', async ({ page, isMobile, browserName, context }) => {
  test.skip(!isMobile || browserName !== 'chromium', 'phones only, and only Chromium lets a test use a finger');
  await open(page, Array.from({ length: 12 }, (_, i) => plain(`p${i + 1}.png`, 150 + i * 10)));
  const settings = await page.getByText('Page size', { exact: true }).evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  expect(settings).toBeLessThan(page.viewportSize().height * 1.3);

  const grip = page.locator('[data-grip]').first();
  await grip.scrollIntoViewIfNeeded();
  const from = await grip.boundingBox();
  const mat = await page.locator('.tool-stage').boundingBox();
  const cdp = await context.newCDPSession(page);
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  const low = Math.min(mat.y + mat.height, page.viewportSize().height - 80) - 20;
  await touch('touchStart', { x, y });
  for (let i = 1; i <= 8; i++) await touch('touchMove', { x, y: y + ((low - y) * i) / 8 });
  await page.waitForTimeout(700); // held at the edge, the mat scrolls on
  await touch('touchMove', { x: x + 1, y: low });
  await touch('touchEnd');
  await expect(sheets(page).first()).not.toContainText('p1.png');
  expect(await page.locator('.tool-stage').evaluate((el) => el.scrollTop)).toBeGreaterThan(40);
  await expect(sheets(page)).toHaveCount(12);
});
