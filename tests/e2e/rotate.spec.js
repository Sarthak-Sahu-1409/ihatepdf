import { PDFDocument } from '@cantoo/pdf-lib';
import { expect, test } from '@playwright/test';
import { choose, download, expectNoSidewaysScroll, makePdf, openPdf, pdfFile } from './helpers.js';

const mainButton = (page) => page.locator('.tool-action .btn-main');
const right = (page) => page.getByRole('button', { name: 'Right', exact: true });
const left = (page) => page.getByRole('button', { name: 'Left', exact: true });

async function open(page, bytes, name = 'scan.pdf') {
  await page.goto('/rotate');
  await choose(page, pdfFile(name, bytes));
  await expect(right(page)).toBeVisible();
}

async function saved(page) {
  await mainButton(page).click();
  const { bytes } = await download(page);
  return (await openPdf(bytes)).getPages().map((sheet) => sheet.getRotation().angle);
}

test('turning every page adds to the rotation a page already has', async ({ page }) => {
  await open(page, await makePdf({ pages: 4, rotate: [0, 90, 180, 270] }));
  await right(page).click();
  await expect(mainButton(page)).toHaveText(/^Save 4.turned pages$/);
  expect(await saved(page)).toEqual([90, 180, 270, 0]);
});

test('with pages selected, only those turn, and changes can be added to later', async ({ page }) => {
  await open(page, await makePdf({ pages: 5 }));
  await page.getByRole('button', { name: 'Select page 2' }).click();
  await page.getByRole('button', { name: 'Select page 5' }).click();
  await expect(page.getByRole('heading', { name: /^Turn 2.selected pages$/ })).toBeVisible();
  await left(page).click();
  expect(await saved(page)).toEqual([0, 270, 0, 0, 270]);

  await page.getByRole('button', { name: 'Make changes' }).click();
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await right(page).click();
  expect(await saved(page)).toEqual([90, 0, 90, 90, 0]);
});

test('four turns are no turn, and there is nothing to save', async ({ page }) => {
  await open(page, await makePdf({ pages: 2 }));
  await expect(mainButton(page)).toHaveText('Turn a page to continue');
  for (let i = 0; i < 4; i++) await right(page).click();
  await expect(mainButton(page)).toHaveText('Turn a page to continue');
  await expect(mainButton(page)).toBeDisabled();
  await page.getByRole('button', { name: 'Turn page 2 left' }).click();
  await expect(mainButton(page)).toHaveText(/^Save 1.turned page$/);
  await page.getByRole('button', { name: 'Undo all turns' }).click();
  await expect(mainButton(page)).toBeDisabled();
});

test('a locked PDF is turned, and opens without its password', async ({ page }) => {
  const doc = await PDFDocument.load(await makePdf({ pages: 2 }));
  doc.encrypt({ userPassword: 'secret', ownerPassword: 'owner' });
  await page.goto('/rotate');
  await choose(page, pdfFile('locked.pdf', Buffer.from(await doc.save())));
  await page.getByLabel('Password').fill('Secret');
  await page.keyboard.press('Enter');
  await expect(page.getByText('That password did not work')).toBeVisible();
  await page.getByLabel('Password').fill('secret');
  await page.keyboard.press('Enter');
  const permission = page.getByRole('button', { name: 'I have permission' });
  await expect(right(page).or(permission)).toBeVisible();
  if (await permission.isVisible()) await permission.click();
  await right(page).click();
  expect(await saved(page)).toEqual([90, 90]);
});

test('a turned sheet never covers its neighbours or sticks out of the mat, whatever its shape', async ({ page }) => {
  const doc = await PDFDocument.create();
  // A4, a wide slide, a till receipt, a banner, a phone screenshot
  for (const size of [[595, 842], [960, 540], [226, 1100], [900, 300], [390, 844], [595, 842]]) doc.addPage(size);
  await open(page, Buffer.from(await doc.save()));
  await page.locator('main li').last().scrollIntoViewIfNeeded(); // it is drawn once it comes near
  await expect(page.locator('main li img')).toHaveCount(6);
  await right(page).click();
  await expectNoSidewaysScroll(page);
  const problems = () =>
    page.evaluate(() => {
      const box = (element) => element.getBoundingClientRect();
      const mat = box(document.querySelector('.tool-stage'));
      const cells = [...document.querySelectorAll('.tool-stage li')].map((li) => ({ sheet: box(li.querySelector('.sheet')), buttons: [...li.querySelectorAll('.btn-icon')].map(box) }));
      const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      const found = [];
      cells.forEach(({ sheet }, i) => {
        if (sheet.left < mat.left - 1 || sheet.right > mat.right + 1) found.push(`page ${i + 1} is cut off`);
        cells.forEach((other, j) => {
          if (j > i && overlap(sheet, other.sheet)) found.push(`page ${i + 1} covers page ${j + 1}`);
          if (other.buttons.some((button) => overlap(sheet, button))) found.push(`page ${i + 1} covers the buttons of page ${j + 1}`);
        });
      });
      return found;
    });
  await expect.poll(problems).toEqual([]); // polled, because the sheets take a moment to turn
});

test('a long file name without spaces is not cut off on the result', async ({ page }) => {
  await open(page, await makePdf({ pages: 1 }), 'Bank_Statement_Account_1234567890_December_2026_signed_and_returned.pdf');
  await right(page).click();
  await mainButton(page).click();
  const name = page.getByText('Bank_Statement_Account_1234567890_December_2026_signed_and_returned-rotated.pdf');
  await expect(name).toBeVisible();
  const { x, width } = await name.boundingBox();
  expect(x + width).toBeLessThanOrEqual(page.viewportSize().width);
});

test('pressing the button twice does not cancel the work', async ({ page }) => {
  await open(page, await makePdf({ pages: 60 }));
  await right(page).click();
  await mainButton(page).dblclick();
  await expect(page.getByRole('heading', { name: /^60.pages turned$/ })).toBeVisible();
});

test('in a long file the pages further down are ready once you get there', async ({ page }) => {
  await open(page, await makePdf({ pages: 160 }));
  const list = page.getByRole('list', { name: 'Pages' }).getByRole('listitem');
  await expect(list).toHaveCount(160);
  await expect(list.last()).toHaveText('160');
  await expect(list.last().getByRole('button')).toHaveCount(0);

  const tall = (await list.last().boundingBox()).height;
  await list.last().scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'Turn page 160 right' }).click();
  await expect(list.last().locator('img')).toBeVisible();
  expect(Math.abs((await list.last().boundingBox()).height - tall)).toBeLessThan(2); // or the page would jump while scrolling
  expect((await saved(page)).flatMap((angle, i) => (angle ? [[i + 1, angle]] : []))).toEqual([[160, 90]]);
});

// Otherwise the sheets move while pictures arrive, and a press lands on another page than the one aimed at.
test('a sheet has the shape of its page before its picture is there', async ({ page }) => {
  const doc = await PDFDocument.create();
  for (let i = 1; i <= 90; i++) doc.addPage(i === 90 ? [300, 300] : [600, 300]);
  await open(page, Buffer.from(await doc.save()), 'slides.pdf');
  const sheet = page.getByRole('list', { name: 'Pages' }).getByRole('listitem').last().locator('.sheet');
  await expect(sheet.locator('img')).toHaveCount(0);
  const { width, height } = await sheet.boundingBox();
  expect(width / height).toBeCloseTo(1, 1);
});
