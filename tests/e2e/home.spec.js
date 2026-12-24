import { expect, test } from '@playwright/test';
import { png } from '../fixtures/images.js';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument } from '@cantoo/pdf-lib';
import { lockedPdf } from '../fixtures/pdfs.js';
import { choose, expectNoSidewaysScroll, makePdf, pdfFile, watchErrors } from './helpers.js';

const TOOLS = ['merge', 'split', 'compress', 'rotate', 'sign', 'watermark', 'pdf-to-jpg', 'jpg-to-pdf'];
const picture = (name) => ({ name, mimeType: 'image/png', buffer: Buffer.from(png(createCanvas(60, 40))) });
const notes = { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') };
const asked = (page) => page.getByRole('heading', { level: 1, name: 'What do you want to do with it?' });

/** Drop files the way a desktop does. `over` runs while they hang above the page. */
async function drop(page, files, over = async () => {}) {
  const data = files.map(({ name, mimeType, buffer }) => ({ name, mimeType, text: buffer.toString('base64') }));
  const dataTransfer = await page.evaluateHandle((list) => {
    const transfer = new DataTransfer();
    for (const { name, mimeType, text } of list) transfer.items.add(new File([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))], name, { type: mimeType }));
    return transfer;
  }, data);
  const target = page.locator('.hero');
  await target.dispatchEvent('dragenter', { dataTransfer });
  await over();
  await target.dispatchEvent('drop', { dataTransfer });
}

test('one PDF can be chosen, taken off again, and given to a tool', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await choose(page, pdfFile('letter.pdf', await makePdf({ pages: 2 })));
  await expect(asked(page)).toBeVisible();
  await expect(asked(page)).toBeFocused();
  await expect(page.getByText(/^2.pages, .*KB$/)).toBeVisible();
  await expect(page.getByRole('img', { name: 'Its first page' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Choose a tool' }).getByRole('link')).toHaveCount(7); // JPG to PDF takes no PDF
  await expectNoSidewaysScroll(page);

  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: /^Fix the PDF/ })).toBeVisible();
  await page.locator('main a[href="/watermark"]').click();
  await expect(page.getByText('Drop a PDF here')).toBeVisible(); // it does not come back

  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: /^Fix the PDF/ })).toBeVisible();
  await choose(page, pdfFile('letter.pdf', await makePdf({ pages: 2 })));
  await page.locator('main a[href="/watermark"]').click();
  await expect(page.getByText('letter.pdf', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Stamp 2.pages$/ })).toBeVisible();

  // Back asks again, with the PDF still there, and one more leads to the start.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(asked(page)).toBeVisible();
  await page.getByRole('link', { name: 'Privacy' }).or(page.locator('main a[href="/split"]')).first().click();
  await page.goBack();
  await expect(asked(page)).toBeVisible();
  await choose(page, pdfFile('other.pdf', await makePdf({ pages: 1 })));
  await expect(page.getByText('other.pdf')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: /^Fix the PDF/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the chosen PDF lines up with the buttons, whether its pages are tall or wide', async ({ page, isMobile }) => {
  test.skip(isMobile, 'On a phone it lies above them');
  for (const size of [[595, 842], [960, 540], [300, 1500]]) {
    const doc = await PDFDocument.create();
    doc.addPage(size).drawText('Hello', { x: 40, y: 40, size: 40 });
    await page.goto('/');
    await choose(page, pdfFile('A_file_with_quite_a_long_name_in_it.pdf', Buffer.from(await doc.save())));
    const picture = page.getByRole('img', { name: 'Its first page' });
    await expect.poll(async () => { const { width, height } = await picture.boundingBox(); return Math.abs(width / height - size[0] / size[1]); }).toBeLessThan(0.03);
    const [panel, buttons, view, sheet] = await Promise.all(['.pick-file', '.jobs', '.pick-view', '.pick-page'].map((name) => page.locator(name).boundingBox()));
    expect(Math.abs(panel.y - buttons.y)).toBeLessThan(1.5);
    expect(Math.abs(panel.y + panel.height - buttons.y - buttons.height)).toBeLessThan(1.5);
    expect(Math.abs(view.y + view.height / 2 - sheet.y - sheet.height / 2)).toBeLessThan(1.5);
    expect(sheet.height).toBeLessThanOrEqual(view.height + 1);
  }
});

test('a locked PDF says so, and a broken one is refused before a tool is picked', async ({ page }) => {
  await page.goto('/');
  await choose(page, pdfFile('locked.pdf', Buffer.from(await lockedPdf({ user: 'secret' }))));
  await expect(page.getByText(/Locked, so the tool will ask for its password/)).toBeVisible();
  await page.locator('main a[href="/rotate"]').click();
  await expect(page.getByLabel('Password')).toBeVisible();
  await page.goBack();
  await expect(asked(page)).toBeVisible();
  await choose(page, pdfFile('broken.pdf', Buffer.from('%PDF-1.4\nnot really')));
  await expect(page.getByRole('alert')).toContainText('This PDF could not be read');
  await expect(page.getByRole('navigation', { name: 'Choose a tool' })).toHaveCount(0);
});

test('several PDFs go to Merge and pictures go to JPG to PDF, all of them and in order', async ({ page }) => {
  await page.goto('/');
  await choose(page, [pdfFile('one.pdf', await makePdf({ pages: 1 })), pdfFile('two.pdf', await makePdf({ pages: 2 }))]);
  await expect(page).toHaveURL('/merge');
  await expect(page.getByRole('button', { name: /^Merge 2.PDFs$/ })).toBeVisible();

  await page.goto('/');
  await drop(page, [picture('a.png'), picture('b.png')], () => expect(page.getByRole('heading', { level: 1, name: 'Let go.' })).toBeVisible());
  await expect(page).toHaveURL('/jpg-to-pdf');
  await expect(page.getByRole('list', { name: 'Images, in page order' }).getByRole('img')).toHaveCount(2);
  await expect(page.getByRole('list', { name: 'Images, in page order' }).getByRole('img').first()).toHaveAttribute('alt', 'a.png');
});

test('a file of the wrong type is refused with a reason, until a good one comes', async ({ page }) => {
  await page.goto('/');
  await drop(page, [notes]);
  await expect(page.getByRole('alert')).toContainText('notes.txt cannot be opened here');
  await expect(page).toHaveURL('/');
  await drop(page, [pdfFile('letter.pdf', await makePdf({ pages: 1 }))]);
  await expect(asked(page)).toBeVisible();
  await expect(page.getByRole('alert')).toBeHidden();
});

test('no sideways scrolling and no large empty areas below the tools, at any width', async ({ page, isMobile }) => {
  test.skip(isMobile, 'covers the phone widths too');
  await page.goto('/');
  for (const [width, height] of [[360, 740], [375, 780], [768, 1024], [1024, 768], [1366, 768], [1920, 1080], [2560, 1440]]) {
    await page.setViewportSize({ width, height });
    await expectNoSidewaysScroll(page);
    // Line up everything with words in it, and look for the tallest gap from the end of the mat to the end of the page.
    const gap = await page.evaluate(() => {
      const start = document.querySelector('.hero').getBoundingClientRect().bottom;
      const words = [...document.querySelectorAll('main > section:last-of-type :is(h2, h3, p, dt, dd, li), footer :is(p, a, button)')];
      const boxes = words.map((el) => el.getBoundingClientRect()).sort((a, b) => a.top - b.top);
      let reached = start;
      let tallest = 0;
      for (const { top, bottom } of boxes) {
        tallest = Math.max(tallest, top - reached);
        reached = Math.max(reached, bottom);
      }
      return Math.max(tallest, document.documentElement.getBoundingClientRect().bottom - reached);
    });
    expect(gap, `at ${width} pixels wide`).toBeLessThan(100);
    if (width > 1024) { // Firefox can be a fraction of a pixel short of the 1024 where the second column starts
      // The two columns end at about the same height.
      const ends = await page.locator('#privacy dl, #how-it-works ul').evaluateAll((lists) => lists.map((el) => el.getBoundingClientRect().bottom));
      expect(Math.abs(ends[0] - ends[1]), `at ${width} pixels wide`).toBeLessThan(100);
    }
  }
});

test('the bar does not repeat the tools, the name has no line, and every link leads somewhere', async ({ page }) => {
  await page.goto('/');
  for (const id of TOOLS) await expect(page.locator(`header a[href="/${id}"], footer a[href="/${id}"]`)).toHaveCount(0);

  const name = page.getByRole('link', { name: 'IHatePDF home' });
  await expect(name).toHaveText('IHatePDF');
  const lines = await name.evaluate((link) =>
    [link, ...link.querySelectorAll('*')].flatMap((el) => [
      getComputedStyle(el).textDecorationLine,
      getComputedStyle(el).borderBottomWidth,
      getComputedStyle(el, '::before').content,
      getComputedStyle(el, '::after').content,
    ]),
  );
  expect(lines.filter((value) => !['none', '0px', 'normal'].includes(value))).toEqual([]);

  for (const link of await page.locator('header a[href*="#"]:not([href="#main"])').all()) {
    await expect(page.locator((await link.getAttribute('href')).replace(/^.*#/, '#'))).toHaveCount(1);
  }
  await expect(page.locator('a[href^="http"]')).toHaveCount(0); // nothing leads out of the app
});

for (const id of TOOLS) {
  test(`the ${id} tile opens its tool, and Back returns to the tools`, async ({ page }) => {
    await page.goto('/');
    await page.locator(`main a[href="/${id}"]`).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/${id}`);
    await expect(page.locator('.tool-head h1')).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: /^Fix the PDF/ })).toBeVisible();
  });
}

test('a link straight to the privacy part opens there', async ({ page }) => {
  await page.goto('/#privacy');
  await expect(page.getByRole('heading', { name: /^Private/ })).toBeInViewport();
});

test('pictures dropped together with a PDF are not left out without a word', async ({ page }) => {
  await page.goto('/');
  await drop(page, [pdfFile('letter.pdf', await makePdf({ pages: 1 })), picture('photo.png')]);
  await expect(page.getByText('photo.png')).toBeVisible();
});
