import { PDFDocument, PDFName, degrees } from '@cantoo/pdf-lib';
import { expect, test } from '@playwright/test';
import { choose, download, expectNoSidewaysScroll, makePdf, openPdf, pdfFile, watchErrors } from './helpers.js';

/** A PDF whose pages can be told apart by their width: start + 1, start + 2 and so on. */
async function marked(start, pages, { rotate = 0, encrypt } = {}) {
  const doc = await PDFDocument.create();
  for (let i = 1; i <= pages; i++) doc.addPage([start + i, 500]).setRotation(degrees(rotate));
  if (encrypt) doc.encrypt(encrypt);
  return Buffer.from(await doc.save());
}

const run = (start, from, to) => Array.from({ length: to - from + 1 }, (_, i) => start + from + i);
const widths = async (bytes) => (await openPdf(bytes)).getPages().map((page) => page.getWidth());
const order = (page) => page.locator('.stack-text p:first-child');
const mergeButton = (page) => page.locator('.tool-action .btn-main');

async function mergeAndSave(page) {
  await mergeButton(page).click();
  await expect(page.getByRole('heading', { name: /PDFs merged/ })).toBeFocused();
  return download(page);
}

async function open(page, files) {
  await page.goto('/merge');
  await choose(page, files);
  await allRead(page);
}

/** Files are read one at a time, about a third of a second each and more on a busy computer. */
async function allRead(page) {
  await expect(page.locator('.stack').first()).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 25_000 });
}

test('the order on the mat is the order in the file, by arrows and by dragging', async ({ page, isMobile, context }) => {
  const errors = watchErrors(page);
  await open(page, [pdfFile('a.pdf', await marked(200, 2)), pdfFile('b.pdf', await marked(300, 1)), pdfFile('c.pdf', await marked(400, 1))]);
  await expect(mergeButton(page)).toHaveText(/^Merge 3.PDFs$/);

  const later = page.getByRole('button', { name: 'Move a.pdf later' });
  await later.click();
  await later.click();
  await expect(order(page)).toHaveText(['b.pdf', 'c.pdf', 'a.pdf']);
  await expect(later).toBeFocused();
  await later.press('Enter'); // already last
  await expect(order(page)).toHaveText(['b.pdf', 'c.pdf', 'a.pdf']);
  await page.waitForTimeout(300); // the stacks slide to their places

  // Drag the first one to the end, with a finger on phones.
  const grips = page.locator('.stack-grip');
  await grips.first().scrollIntoViewIfNeeded();
  const [from, to] = await Promise.all([grips.first().boundingBox(), grips.last().boundingBox()]);
  const [x, y] = [from.x + from.width / 2, from.y + from.height / 2];
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  if (isMobile) {
    const cdp = await context.newCDPSession(page);
    const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', { x, y });
    for (let i = 1; i <= 10; i++) await touch('touchMove', { x: x + (dx * i) / 10, y: y + (dy * i) / 10 });
    await touch('touchEnd');
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 10 });
    await page.mouse.up();
  }
  await expect(order(page)).toHaveText(['c.pdf', 'a.pdf', 'b.pdf']);
  await expectNoSidewaysScroll(page);

  const { name, bytes } = await mergeAndSave(page);
  expect(name).toBe('c-merged.pdf');
  expect(await widths(bytes)).toEqual([401, 201, 202, 301]);
  expect(errors).toEqual([]);
});

test('pages can be left out of several files, also past page 20', async ({ page }) => {
  await open(page, [pdfFile('long.pdf', await marked(200, 60)), pdfFile('short.pdf', await marked(400, 5))]);
  await page.getByRole('button', { name: 'Choose pages of long.pdf' }).click();
  await page.getByRole('button', { name: 'Page 25', exact: true }).click();
  await page.getByRole('button', { name: 'Page 59', exact: true }).click();
  await expect(page.getByText(/^58 of 60.pages go in$/)).toBeVisible();
  await page.getByRole('button', { name: 'All files' }).click();

  await page.getByRole('button', { name: 'Choose pages of short.pdf' }).click();
  await page.getByRole('button', { name: 'None' }).click();
  await page.getByRole('button', { name: 'Page 2', exact: true }).click();
  await page.getByRole('button', { name: 'Page 4', exact: true }).click({ modifiers: ['Shift'] });
  await page.getByRole('button', { name: 'All files' }).click();
  await expect(page.getByRole('heading', { name: /^61.pages in total$/ })).toBeVisible();

  const { bytes } = await mergeAndSave(page);
  expect(await widths(bytes)).toEqual([...run(200, 1, 24), ...run(200, 26, 58), 260, 402, 403, 404]);
});

test('page sizes and rotations survive, and the same file can go in twice', async ({ page }) => {
  const turned = pdfFile('turned.pdf', await marked(300, 2, { rotate: 90 }));
  await open(page, [turned, pdfFile('plain.pdf', await marked(800, 1)), turned]);
  const { bytes } = await mergeAndSave(page);
  const pages = (await openPdf(bytes)).getPages();
  expect(pages.map((p) => [p.getWidth(), p.getHeight(), p.getRotation().angle])).toEqual([
    [301, 500, 90],
    [302, 500, 90],
    [801, 500, 0],
    [301, 500, 90],
    [302, 500, 90],
  ]);
});

test('two locked files each ask for their own password', async ({ page }) => {
  const permissions = { modifying: true, documentAssembly: true }; // or the page also asks whether editing is allowed
  const locked = (start, word) => marked(start, 1, { encrypt: { userPassword: word, ownerPassword: `${word} owner`, permissions } });
  await open(page, [pdfFile('one.pdf', await locked(200, 'first')), pdfFile('open.pdf', await marked(300, 1)), pdfFile('two.pdf', await locked(400, 'second'))]);
  await expect(mergeButton(page)).toHaveText(/^Unlock 2.PDFs to continue$/);
  await expect(mergeButton(page)).toBeDisabled();

  const password = page.getByLabel('Password');
  const unlock = page.getByRole('button', { name: 'Unlock', exact: true });
  await expect(page.getByText(/^one\.pdf needs its password/)).toBeVisible();
  await password.fill('second');
  await unlock.click();
  await expect(page.getByText(/^That password did not work/)).toBeVisible();
  await password.fill('first');
  await unlock.click();
  await expect(page.getByText(/^two\.pdf needs its password/)).toBeVisible();
  await password.fill('second');
  await unlock.click();

  const { bytes } = await mergeAndSave(page);
  expect(await widths(bytes)).toEqual([201, 301, 401]);
});

test('files that cannot be used are named, and a file with no pages picked is skipped', async ({ page }) => {
  await open(page, [
    pdfFile('good.pdf', await marked(200, 2)),
    pdfFile('damaged.pdf', Buffer.from('%PDF-1.4\nnot really')),
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') },
    pdfFile('fine.pdf', await marked(300, 1)),
    pdfFile('unwanted.pdf', await marked(400, 2)),
  ]);
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('damaged.pdf: damaged or incomplete');
  await expect(alert).toContainText('notes.txt: not a PDF');
  await expect(order(page)).toHaveText(['good.pdf', 'fine.pdf', 'unwanted.pdf']);

  await page.getByRole('button', { name: 'Choose pages of unwanted.pdf' }).click();
  await page.getByRole('button', { name: 'None' }).click();
  await page.getByRole('button', { name: 'All files' }).click();
  await expect(page.getByText('unwanted.pdf will be skipped')).toBeVisible();
  await expect(mergeButton(page)).toHaveText(/^Merge 2.PDFs$/);
  expect(await widths((await mergeAndSave(page)).bytes)).toEqual([201, 202, 301]);
});

test('fifteen files at once, and one removed while the rest still load', async ({ page }) => {
  const files = await Promise.all(Array.from({ length: 15 }, async (_, i) => pdfFile(`file-${i + 1}.pdf`, await marked(200 + i * 10, 1))));
  await page.goto('/merge');
  await choose(page, files);
  await page.getByRole('button', { name: 'Remove file-15.pdf' }).click();
  await allRead(page);
  await expect(mergeButton(page)).toHaveText(/^Merge 14.PDFs$/);
  expect(await widths((await mergeAndSave(page)).bytes)).toEqual(Array.from({ length: 14 }, (_, i) => 201 + i * 10));
});

test('a result can be changed and added to, and goes on to the next tool', async ({ page }) => {
  await open(page, [pdfFile('a.pdf', await marked(200, 1)), pdfFile('b.pdf', await marked(300, 1))]);
  await mergeAndSave(page);
  await page.getByRole('button', { name: 'Make changes' }).click();
  await choose(page, pdfFile('c.pdf', await marked(400, 2)));
  await allRead(page);
  await page.getByRole('button', { name: 'Move c.pdf earlier' }).click();
  expect(await widths((await mergeAndSave(page)).bytes)).toEqual([201, 401, 402, 301]);

  await page.getByRole('button', { name: 'Take pages out of it' }).click();
  await expect(page).toHaveURL('/split');
  await expect(page.getByText('a-merged.pdf')).toBeVisible();
  await expect(page.getByText(/^0 of 4 picked$/)).toBeVisible();
});

test('fillable fields that will be lost are named, and what was typed stays on the page', async ({ page }) => {
  const doc = await PDFDocument.create();
  const field = doc.getForm().createTextField('name');
  field.setText('Zelda Quartz');
  field.addToPage(doc.addPage([420, 595]), { x: 40, y: 500, width: 200, height: 30 });
  await open(page, [pdfFile('form.pdf', Buffer.from(await doc.save())), pdfFile('b.pdf', await marked(300, 1))]);
  await expect(page.getByText('Fillable fields in form.pdf are not carried over.')).toBeVisible();

  const merged = await openPdf((await mergeAndSave(page)).bytes);
  expect(merged.getForm().getFields()).toHaveLength(0);
  const drawing = merged.getPage(0).node.Annots().lookup(0).get(PDFName.of('AP'));
  expect(merged.context.lookup(drawing).has(PDFName.of('N'))).toBe(true);
});

// The second press lands where Cancel appears, and a slower one where "Merge others" does.
test('pressing the main button twice still merges', async ({ page }) => {
  await open(page, [pdfFile('a.pdf', await marked(200, 60)), pdfFile('b.pdf', await marked(300, 60))]);
  await mergeButton(page).dblclick();
  await expect(page.getByRole('heading', { name: /PDFs merged/ })).toBeVisible();
});

// The button says "Confirm 1 PDF to continue", so the question has to be on the screen.
test('a file with editing limits far down the list is brought into view', async ({ page }) => {
  const files = await Promise.all(Array.from({ length: 9 }, async (_, i) => pdfFile(`file-${i + 1}.pdf`, await marked(200 + i, 1))));
  const limited = await marked(500, 1, { encrypt: { userPassword: '', ownerPassword: 'owner', permissions: { modifying: false } } });
  await open(page, [...files, pdfFile('limited.pdf', limited)]);
  await expect(page.getByRole('alertdialog')).toBeInViewport();
});

test('the button for another PDF sits right after the last one, whatever the shape of the pages', async ({ page }) => {
  const wide = await PDFDocument.create();
  wide.addPage([960, 540]);
  await page.goto('/merge');
  await choose(page, pdfFile('slides.pdf', Buffer.from(await wide.save())));
  const add = page.locator('.stack-add label');
  const inside = async () => {
    const [button, mat, last] = await Promise.all([add, page.locator('.tool-stage'), page.locator('.stack').last()].map((el) => el.boundingBox()));
    expect(button.y).toBeGreaterThanOrEqual(mat.y);
    expect(button.x).toBeGreaterThanOrEqual(mat.x);
    expect(button.x + button.width).toBeLessThanOrEqual(mat.x + mat.width);
    expect(button.x >= last.x + last.width || button.y >= last.y + last.height).toBe(true);
  };
  await expect(page.getByRole('button', { name: 'Choose pages of slides.pdf' })).toHaveCount(0);
  await expect(page.locator('.stack img')).toBeVisible();
  await inside();
  await page.getByLabel('Add another PDF').setInputFiles(pdfFile('letter.pdf', await makePdf({ pages: 2 })));
  await expect(page.locator('.stack img')).toHaveCount(2);
  await inside();
  await expect(page.getByRole('list', { name: /^Files, in the order/ }).getByRole('listitem')).toHaveCount(2);
});
