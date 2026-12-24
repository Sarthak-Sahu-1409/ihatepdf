import { PDFDocument } from '@cantoo/pdf-lib';
import { unzipSync } from 'fflate';
import { expect, test } from '@playwright/test';
import { choose, download, makePdf, openPdf, pause, pdfFile, watchErrors } from './helpers.js';
import { flag, png } from '../fixtures/images.js';

const mainButton = (page) => page.locator('.tool-action .btn-main');
const active = (page) => page.evaluate(() => (document.activeElement === document.body ? 'nothing' : document.activeElement.innerText || document.activeElement.type || document.activeElement.tagName));

async function mergeTwo(page) {
  await page.goto('/merge');
  await choose(page, [pdfFile('a.pdf', await makePdf({ pages: 2 })), pdfFile('b.pdf', await makePdf({ pages: 1 }))]);
  await expect(mainButton(page)).toHaveText(/^Merge 2.PDFs$/);
}

test.describe('a second press right after the first', () => {
  for (const gap of [20, 90, 180, 300, 420]) {
    test(`${gap} ms later does not cancel or clear anything`, async ({ page }) => {
      await mergeTwo(page);
      const box = await mainButton(page).boundingBox();
      const [x, y] = [box.x + box.width * 0.8, box.y + box.height * 0.6];
      await page.evaluate(() => {
        window.presses = [];
        window.addEventListener('click', (e) => window.presses.push(e.timeStamp), true);
      });
      await page.mouse.click(x, y);
      await page.waitForTimeout(gap);
      await page.mouse.click(x, y);
      const [first, second] = await page.evaluate(() => window.presses);
      test.skip(second - first > 690, `the computer was too busy: the presses came ${Math.round(second - first)} ms apart`);
      await expect(page.getByRole('heading', { name: /PDFs merged/ })).toBeVisible();
      await page.waitForTimeout(400);
      await expect(page.getByRole('heading', { name: /PDFs merged/ })).toBeVisible();
    });
  }
});

test('Back from the next tool finds the finished PDF again, and one more leads to the first tool', async ({ page }) => {
  const errors = watchErrors(page);
  await mergeTwo(page);
  await mainButton(page).click();
  await page.getByRole('button', { name: 'Take pages out of it' }).click();
  await expect(page.getByText(/^0 of 3 picked$/)).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL('/merge');
  await expect(page.getByRole('heading', { name: 'Your finished PDF' })).toBeFocused();
  const { name, bytes } = await download(page);
  expect(name).toBe('a-merged.pdf');
  expect((await openPdf(bytes)).getPageCount()).toBe(3);

  // It can go to another tool from here as well.
  await page.getByRole('button', { name: 'Turn its pages' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Rotate pages' })).toBeVisible();
  await expect(page.getByText('a-merged.pdf')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Your finished PDF' })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL('/merge');
  await expect(page.getByText('Drop PDFs here')).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Your finished PDF' })).toBeVisible();
  await pause(page);
  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(page.getByText('Drop PDFs here')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a PDF sent to a tool that never got to open does not turn up in another one', async ({ page }) => {
  await page.goto('/');
  await choose(page, pdfFile('scan.pdf', await makePdf({ pages: 2 })));
  await page.locator('.jobs a[href="/rotate"]').evaluate((link) => {
    link.click();
    setTimeout(() => window.history.back());
  });
  await pause(page);
  await expect(page).toHaveURL('/');
  await page.goBack();
  await expect(page.locator('.jobs')).toHaveCount(0);
  await page.locator('main a[href="/merge"]').click();
  await expect(page.getByText('Drop PDFs here')).toBeVisible();
});

test('after a reload the lost result leaves no dead step in the history', async ({ page }) => {
  await page.goto('/');
  await mergeTwo(page);
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: /PDFs merged/ })).toBeVisible();
  // Not page.reload(), which adds a step to the history of Firefox.
  await Promise.all([page.waitForEvent('load'), page.evaluate(() => void setTimeout(() => location.reload()))]);
  await expect(page.getByText('Drop PDFs here')).toBeVisible();
  await page.waitForTimeout(300);
  await page.goBack();
  await expect(page).toHaveURL('/');
});

test('the keyboard never loses its place', async ({ page }) => {
  await page.goto('/split');
  await page.locator('main input[type=file]').focus();
  await choose(page, pdfFile('five.pdf', await makePdf({ pages: 5 })));
  await expect(page.getByText(/^0 of 5 picked$/)).toBeVisible();
  expect(await active(page)).not.toBe('nothing');

  await page.getByRole('button', { name: 'All', exact: true }).press('Enter');
  await page.getByRole('button', { name: 'None' }).press('Enter');
  await expect(page.getByRole('button', { name: 'None' })).toBeFocused();
  await page.getByRole('button', { name: 'All', exact: true }).press('Enter');

  await mainButton(page).press('Enter');
  await expect(page.getByRole('heading', { name: /pages taken out/ })).toBeFocused();
  await pause(page);
  await page.getByRole('button', { name: 'Make changes' }).press('Enter');
  await expect(mainButton(page)).toBeFocused();
  await mainButton(page).press('Enter');
  await expect(page.getByRole('heading', { name: /pages taken out/ })).toBeFocused();
  await pause(page);
  await page.getByRole('button', { name: 'Split another' }).press('Enter');
  await expect(page.locator('main input[type=file]')).toBeFocused();
});

test('Cancel stops the job and gives the focus back to the main button', async ({ page }) => {
  await page.goto('/pdf-to-jpg');
  await choose(page, pdfFile('long.pdf', await makePdf({ pages: 60 })));
  await mainButton(page).press('Enter');
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await pause(page);
  await page.getByRole('button', { name: 'Cancel' }).press('Enter');
  await expect(mainButton(page)).toBeFocused();
});

test('of several PDFs dropped on a tool that takes one, the first is opened and the page says so', async ({ page }) => {
  await page.goto('/split');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const files = [
    { name: 'notes.txt', type: 'text/plain', data: 'aGk=' },
    { name: 'one.pdf', type: 'application/pdf', data: (await makePdf({ pages: 2 })).toString('base64') },
    { name: 'two.pdf', type: 'application/pdf', data: (await makePdf({ pages: 4 })).toString('base64') },
  ];
  const dropped = await page.evaluateHandle((list) => {
    const data = new DataTransfer();
    for (const f of list) data.items.add(new File([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], f.name, { type: f.type }));
    return data;
  }, files);
  await page.getByText('Drop a PDF here').dispatchEvent('drop', { dataTransfer: dropped });
  await expect(page.getByText('one.pdf')).toBeVisible();
  await expect(page.getByText('Only this one was opened.', { exact: false })).toBeVisible();
});

test('names Windows cannot unpack are cleaned up inside the ZIP', async ({ page }) => {
  await page.goto('/split');
  await choose(page, pdfFile('AC:DC tour?.pdf', await makePdf({ pages: 3 })));
  await page.getByLabel('Every page on its own').check();
  await mainButton(page).click();
  const { bytes } = await download(page);
  expect(Object.keys(unzipSync(bytes)).join()).not.toMatch(/[<>:"/\\|?*]/);
});

test('split keeps what a form needs to be filled in', async ({ page }) => {
  const doc = await PDFDocument.create();
  const field = doc.getForm().createTextField('name');
  field.setText('Zelda Quartz');
  field.addToPage(doc.addPage([420, 595]), { x: 40, y: 500, width: 200, height: 30 });
  doc.addPage([420, 595]);
  await page.goto('/split');
  await expect(page.getByText('Bookmarks and fillable fields come along')).toBeVisible();
  await choose(page, pdfFile('form.pdf', Buffer.from(await doc.save())));
  await page.getByText('Cut into parts').click();
  await expect(page.getByText('Put a comma between parts: 1, 2 makes two PDFs.')).toBeVisible();

  await page.getByText('Take pages out', { exact: true }).click();
  await page.getByLabel('Pages to take out').fill('1');
  await page.locator('.tool-action .btn-main').click();
  const { bytes } = await download(page);
  expect((await openPdf(bytes)).getForm().getTextField('name').getText()).toBe('Zelda Quartz');
});

test('thirty files are read quickly and all stay readable', async ({ page }) => {
  let workers = 0;
  page.on('worker', (w) => w.url().includes('pdf.worker') && workers++);
  const bytes = await makePdf({ pages: 1 });
  await page.goto('/merge');
  await choose(page, Array.from({ length: 30 }, (_, i) => pdfFile(`file-${i + 1}.pdf`, bytes)));
  await expect(mainButton(page)).toHaveText(/^Merge 30.PDFs$/, { timeout: 12_000 });
  expect(workers).toBeLessThanOrEqual(2);
  await page.getByRole('button', { name: 'Remove file-1.pdf' }).click(); // closing one must not stop the others
  await expect(mainButton(page)).toHaveText(/^Merge 29.PDFs$/);
  await expect(page.locator('.stack .sheet canvas, .stack .sheet img').first()).toBeVisible();
  await choose(page, pdfFile('late.pdf', bytes));
  await expect(mainButton(page)).toHaveText(/^Merge 30.PDFs$/);
});

test('Back closes the large view of a JPG and keeps the result', async ({ page }) => {
  await page.goto('/pdf-to-jpg');
  await choose(page, pdfFile('three.pdf', await makePdf({ pages: 3 })));
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: /^3.JPGs made$/ })).toBeVisible();
  const open = page.locator('main ul button:has(img)').first();
  for (const close of [() => page.goBack(), () => page.keyboard.press('Escape'), () => page.getByRole('button', { name: 'Close' }).click()]) {
    await open.press('Enter'); // Safari does not give the focus to a button that is clicked
    await expect(page.getByRole('dialog')).toBeVisible();
    await close();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByRole('heading', { name: /^3.JPGs made$/ })).toBeVisible();
    await expect(open).toBeFocused();
  }
  await page.goBack();
  await expect(mainButton(page)).toHaveText(/^Make 3.JPGs$/);
});

test('a page cannot be turned while the turned pages are being saved', async ({ page }) => {
  await page.goto('/rotate');
  await choose(page, pdfFile('two.pdf', await makePdf({ pages: 2 })));
  await page.getByRole('button', { name: 'Turn page 1 right' }).click();
  await expect(page.getByText('Page 1 is turned 90 degrees')).toBeAttached();
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: /^1.page turned$/ })).toBeVisible();
});

test('the note about edges that run off looks at every page, not only the one on the mat', async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  doc.addPage([200, 200]);
  await page.goto('/watermark');
  await choose(page, pdfFile('mixed.pdf', Buffer.from(await doc.save())));
  await expect(page.getByText('The edges run off page 2.', { exact: false })).toBeVisible();
  await page.getByText('Odd', { exact: true }).click();
  await expect(page.getByText('The edges run off page 2.', { exact: false })).toBeHidden();
  await page.getByLabel('What it says').fill('\u200b\u2060');
  await expect(mainButton(page)).toHaveText('Type the text to stamp');
});

test('the home page offers only tools that can take the file', async ({ page }) => {
  await page.goto('/');
  await choose(page, pdfFile('letter.pdf', await makePdf({ pages: 1 })));
  await expect(page.locator('main a[href="/pdf-to-jpg"]')).toBeVisible();
  await expect(page.getByRole('link', { name: /JPG to PDF/ })).toHaveCount(0);
});

test('a PDF that takes a while to open says so, and then shows its first page', async ({ page }) => {
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route(/pdfWorker/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/');
  await choose(page, pdfFile('letter.pdf', await makePdf({ pages: 2 })));
  await expect(page.getByText('Opening…')).toBeVisible();
  release();
  await expect(page.getByRole('img', { name: 'Its first page' })).toBeVisible();
  await expect(page.getByText(/^2.pages, /)).toBeVisible();
  await expect(page.getByText('Opening…')).toHaveCount(0);
});

test('when part of the app cannot be loaded, it says so instead of blaming the file', async ({ page }) => {
  await page.route(/pdfWorker/, (route) => route.abort());
  await page.goto('/');
  await choose(page, pdfFile('letter.pdf', await makePdf({ pages: 1 })));
  await expect(page.getByRole('alert')).toContainText('Part of the app did not load');
  await expect(page.getByText('Opening…')).toHaveCount(0);

  await page.unroute(/pdfWorker/);
  await page.route(/assets\/worker-/, (route) => route.abort());
  await page.goto('/rotate');
  await choose(page, pdfFile('letter.pdf', await makePdf({ pages: 1 })));
  await page.getByRole('button', { name: 'Turn page 1 right' }).click();
  await page.getByRole('button', { name: /^Save 1.turned page$/ }).click();
  await expect(page.getByRole('alert')).toContainText('Part of the app did not load');
});

// The page is on the screen a moment before React has finished with it. On a slow phone that moment is long enough to choose a file.
for (const tool of ['merge', 'split', 'compress', 'rotate', 'sign', 'watermark', 'pdf-to-jpg', 'jpg-to-pdf']) {
  test(`a file chosen the moment ${tool} appears is not lost`, async ({ page }) => {
    const image = tool === 'jpg-to-pdf';
    const bytes = image ? Buffer.from(png(flag(200, 100))) : await makePdf({ pages: 2 });
    await page.addInitScript(
      ({ base64, name, type }) => {
        new MutationObserver((_, watcher) => {
          const input = document.querySelector('main input[type="file"]');
          if (!input) return;
          watcher.disconnect();
          const files = new DataTransfer();
          files.items.add(new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], name, { type }));
          input.files = files.files;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }).observe(document, { childList: true, subtree: true });
      },
      { base64: bytes.toString('base64'), name: image ? 'early.png' : 'early.pdf', type: image ? 'image/png' : 'application/pdf' },
    );
    await page.goto(`/${tool}`);
    await expect(page.locator('.tool-stage img').first()).toBeVisible();
  });
}
