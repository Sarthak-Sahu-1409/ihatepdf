import { PDFDocument, degrees } from '@cantoo/pdf-lib';
import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { choose, download, expectNoSidewaysScroll, openPdf, pdfFile, watchErrors } from './helpers.js';

/** A PDF whose pages can be told apart by their width: 201, 202 and so on. */
async function marked(pages, { rotate = 0, encrypt } = {}) {
  const doc = await PDFDocument.create();
  for (let i = 1; i <= pages; i++) doc.addPage([200 + i, 500]).setRotation(degrees(rotate));
  if (encrypt) doc.encrypt(encrypt);
  return Buffer.from(await doc.save());
}

/** Which pages of marked() a file holds. */
const pagesIn = async (bytes) => (await openPdf(bytes)).getPages().map((page) => page.getWidth() - 200);

const mainButton = (page) => page.locator('.tool-action .btn-main');
const sheet = (page, n) => page.getByRole('button', { name: `Page ${n}`, exact: true });

async function open(page, name, bytes) {
  await page.goto('/split');
  await choose(page, pdfFile(name, bytes));
}

test('pressing pages and typing them stay in step, and the typed order is kept', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'lease.pdf', await marked(12, { rotate: 90 }));
  const field = page.getByLabel('Pages to take out');
  await sheet(page, 3).click();
  await sheet(page, 9).click({ modifiers: ['Shift'] });
  await sheet(page, 5).click();
  await expect(field).toHaveValue('3-4, 6-9');

  await field.fill('8-6, 2');
  await expect(sheet(page, 7)).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet(page, 3)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('2, goes 4th')).toBeVisible();
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: /^4.pages taken out$/ })).toBeFocused();

  const { name, bytes } = await download(page);
  expect(name).toBe('lease-pages-8-6-and-2.pdf');
  expect(await pagesIn(bytes)).toEqual([8, 7, 6, 2]);
  expect((await openPdf(bytes)).getPage(0).getRotation().angle).toBe(90);
  expect(errors).toEqual([]);
});

test('page numbers that do not work are explained and cannot be saved', async ({ page }) => {
  await open(page, 'lease.pdf', await marked(5));
  const field = page.getByLabel('Pages to take out');
  const cases = {
    '1-': '"1-" is not a page or a range such as 1-3.',
    a: '"a" is not a page or a range such as 1-3.',
    0: '0 does not work, because pages start at 1.',
    99: '99 is past the last page (5).',
    '4-9': '4-9 goes past the last page (5).',
  };
  for (const [typed, why] of Object.entries(cases)) {
    await field.fill(typed);
    await expect(page.locator('.field-hint', { hasText: why })).toBeVisible();
    await expect(field).toHaveValue(typed);
    await expect(mainButton(page)).toBeDisabled();
  }
  // Double commas, spaces and long dashes are all fine.
  await field.fill(' 1 \u2013 2 ,, 5 ');
  await expect(mainButton(page)).toHaveText(/^Take out 3.pages$/);
  await mainButton(page).click();
  expect(await pagesIn((await download(page)).bytes)).toEqual([1, 2, 5]);
});

test('parts may overlap, and each becomes its own file in the ZIP', async ({ page }) => {
  await open(page, 'lease.pdf', await marked(5));
  await sheet(page, 2).click();
  await page.getByLabel('Cut into parts').check();
  const field = page.getByLabel('Pages in each part');
  await field.fill('1-3, 3-4, 1-3');
  await expect(page.getByText('Pages 1-3 are in more than one part.')).toBeVisible();
  await expect(page.getByText('Page 5 is not in any part, so left out.')).toBeVisible();
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: 'Cut into 3 parts' })).toBeFocused();
  await expectNoSidewaysScroll(page);

  const { name, bytes } = await download(page);
  expect(name).toBe('lease-parts.zip');
  const files = unzipSync(new Uint8Array(bytes));
  expect(Object.keys(files)).toEqual(['lease-pages-1-3.pdf', 'lease-pages-3-4.pdf', 'lease-pages-1-3 (2).pdf']);
  expect(await Promise.all(Object.values(files).map(pagesIn))).toEqual([[1, 2, 3], [3, 4], [1, 2, 3]]);

  // Each way of splitting remembers its own choice.
  await page.getByRole('button', { name: 'Make changes' }).click();
  await expect(field).toHaveValue('1-3, 3-4, 1-3');
  await page.getByLabel('Take pages out').check();
  await expect(mainButton(page)).toHaveText(/^Take out 1.page$/);
});

test('sixty single pages land in the ZIP under the right names', async ({ page }) => {
  await open(page, 'Résumé Müller 📄.pdf', await marked(60));
  await page.getByLabel('Every page on its own').check();
  await mainButton(page).click();
  const { name, bytes } = await download(page);
  expect(name).toBe('Résumé Müller 📄-pages.zip');
  const files = unzipSync(new Uint8Array(bytes));
  expect(Object.keys(files)).toHaveLength(60);
  for (let i = 1; i <= 60; i++) expect(await pagesIn(files[`Résumé Müller 📄-page-${i}.pdf`])).toEqual([i]);
});

test('a locked file opens with its password, and its copy needs none', async ({ page }) => {
  await open(page, 'locked.pdf', await marked(3, { encrypt: { userPassword: 'open sesame', ownerPassword: 'owner' } }));
  await page.getByLabel('Password').fill('wrong');
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByText(/^That password did not work/)).toBeVisible();
  await page.getByLabel('Password').fill('open sesame');
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await page.getByRole('button', { name: 'I have permission' }).click();
  await sheet(page, 2).click();
  await mainButton(page).click();
  expect(await pagesIn((await download(page)).bytes)).toEqual([2]);
});

test('a one-page PDF says there is nothing to split', async ({ page }) => {
  await open(page, 'single.pdf', await marked(1));
  await expect(page.getByText('This PDF has only one page')).toBeVisible();
  await expect(mainButton(page)).toBeDisabled();
  await page.getByRole('button', { name: 'Remove single.pdf' }).click();
  await expect(page.getByText('Drop a PDF here')).toBeVisible();
});

test('every page still has its picture after a shorter result was opened', async ({ page }) => {
  await open(page, 'lease.pdf', await marked(9));
  await page.getByLabel('Pages to take out').fill('9');
  await mainButton(page).click();
  await expect(page.getByAltText(/of the finished PDF$/)).toBeVisible();
  await page.goBack();
  await sheet(page, 9).scrollIntoViewIfNeeded();
  await expect(sheet(page, 9).locator('img')).toBeVisible();
  await expect(page.getByText('No preview for this page')).toHaveCount(0);
});

test('on phones a long file scrolls inside the mat, and the pinned button covers no control', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only');
  await open(page, 'long.pdf', await marked(60));
  await expect(sheet(page, 60)).toBeAttached();
  const mat = page.locator('.tool-stage');
  expect(await mat.evaluate((e) => e.scrollHeight > e.clientHeight && e.clientHeight < window.innerHeight * 0.7)).toBe(true);
  await expectNoSidewaysScroll(page);

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const [none, action] = await Promise.all([page.getByRole('button', { name: 'None' }).boundingBox(), page.locator('.tool-action').boundingBox()]);
  expect(none.y + none.height).toBeLessThanOrEqual(action.y);
});
