import { expect, test } from '@playwright/test';
import { choose, download, expectNoSidewaysScroll, makePdf, openPdf, pdfFile, watchErrors } from './helpers.js';

const TOOLS = {
  merge: 'Merge PDFs',
  split: 'Split a PDF',
  compress: 'Compress a PDF',
  rotate: 'Rotate pages',
  sign: 'Sign a PDF',
  watermark: 'Watermark a PDF',
  'pdf-to-jpg': 'PDF to JPG',
  'jpg-to-pdf': 'JPG to PDF',
};

test('home page links to every tool and fits the screen', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  for (const id of Object.keys(TOOLS)) await expect(page.locator(`main a[href="/${id}"]`)).toBeVisible();
  await expectNoSidewaysScroll(page);
  expect(errors).toEqual([]);
});

test('nothing is requested from another site', async ({ page, baseURL }) => {
  const outside = [];
  page.on('request', (r) => /^https?:/.test(r.url()) && !r.url().startsWith(baseURL) && outside.push(r.url()));
  await page.goto('/');
  await page.goto('/rotate');
  await choose(page, pdfFile('a.pdf', await makePdf()));
  await expect(page.getByLabel('Select page 3')).toBeVisible();
  expect(outside).toEqual([]);
});

for (const [id, title] of Object.entries(TOOLS)) {
  test(`${id} opens, fits the screen and starts from the keyboard`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(`/${id}`);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page).toHaveTitle(`${title} | IHatePDF`);
    await expectNoSidewaysScroll(page);
    const input = page.locator('main input[type="file"]').first();
    await input.focus();
    const chooser = page.waitForEvent('filechooser');
    await page.keyboard.press('Enter');
    await chooser;
    expect(errors).toEqual([]);
  });
}

test('an unknown address says so and leads home', async ({ page }) => {
  await page.goto('/nothing-here');
  await expect(page.getByRole('heading', { name: 'This page is missing' })).toBeVisible();
  await page.getByRole('link', { name: 'See all tools' }).click();
  await expect(page).toHaveURL('/');
});

test('a PDF chosen on the home page goes to the tool that is picked', async ({ page }) => {
  await page.goto('/');
  await choose(page, pdfFile('letter.pdf', await makePdf({ pages: 2 })));
  await page.locator('main').getByRole('link', { name: /^Rotate/ }).or(page.locator('main').getByRole('button', { name: /^Rotate/ })).first().click();
  await expect(page).toHaveURL('/rotate');
  await expect(page.getByText('letter.pdf')).toBeVisible();
});

test('rotate turns only the chosen page, and the result can go to another tool', async ({ page }) => {
  await page.goto('/rotate');
  await choose(page, pdfFile('scan.pdf', await makePdf({ pages: 3, rotate: [90] })));
  await page.getByRole('button', { name: 'Turn page 1 left' }).click();
  await page.getByRole('button', { name: 'Turn page 3 right' }).click();
  await page.getByRole('button', { name: /^Save 2.turned pages$/ }).click();
  await expect(page.getByRole('heading', { name: /2.pages turned/ })).toBeFocused();
  await expectNoSidewaysScroll(page);

  const { name, bytes } = await download(page);
  expect(name).toBe('scan-rotated.pdf');
  expect((await openPdf(bytes)).getPages().map((p) => p.getRotation().angle)).toEqual([0, 0, 90]);

  await page.getByRole('button', { name: 'Make changes' }).click();
  await expect(page.getByRole('button', { name: /^Save 2.turned pages$/ })).toBeVisible();
  await page.getByRole('button', { name: /^Save 2.turned pages$/ }).click();
  await page.getByRole('button', { name: 'Compress it' }).click();
  await expect(page).toHaveURL('/compress');
  await expect(page.getByText('scan-rotated.pdf')).toBeVisible();
});

test('a damaged file and a wrong file type are explained', async ({ page }) => {
  await page.goto('/rotate');
  await choose(page, pdfFile('broken.pdf', Buffer.from('%PDF-1.4\nnot really')));
  await expect(page.getByRole('alert')).toContainText('This PDF could not be read');
  await choose(page, { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') });
  await expect(page.getByRole('alert')).toContainText('That is not a PDF');
});

test('works offline after the first visit', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const { active } = await navigator.serviceWorker.ready;
    if (active.state !== 'activated') await new Promise((done) => active.addEventListener('statechange', () => active.state === 'activated' && done()));
  });
  await page.reload(); // the first page load is not controlled by the worker yet
  await context.setOffline(true);
  await page.goto('/rotate');
  await choose(page, pdfFile('offline.pdf', await makePdf({ pages: 1 })));
  await page.getByRole('button', { name: 'Turn page 1 right' }).click();
  await page.getByRole('button', { name: /^Save 1.turned page$/ }).click();
  expect((await openPdf((await download(page)).bytes)).getPage(0).getRotation().angle).toBe(90);
});

test('the home page shows each tool once, and its bar leads around the page', async ({ page }) => {
  await page.goto('/');
  for (const id of Object.keys(TOOLS)) await expect(page.locator(`a[href="/${id}"]`)).toHaveCount(1);
  await page.getByRole('link', { name: 'Privacy' }).click();
  await expect(page.getByRole('heading', { name: /^Private/ })).toBeInViewport();
  await page.getByRole('link', { name: 'How it works' }).click();
  await expect(page.getByRole('heading', { name: 'How it works' })).toBeInViewport();
  await page.getByRole('button', { name: 'Back to the tools' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
});

test('every tool page leads back to all tools and across to every other tool', async ({ page, isMobile }) => {
  for (const [id, title] of Object.entries(TOOLS)) {
    await page.goto(`/${id}`);
    if (isMobile) await page.getByRole('button', { name: 'Tools', exact: true }).click();
    for (const other of Object.keys(TOOLS)) await expect(page.locator(`header a[href="/${other}"]:visible`)).toHaveCount(1);
    if (isMobile) await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await page.getByRole('link', { name: 'All tools' }).click();
    await expect(page).toHaveURL('/');
  }
});

test('the Back button is on every page but the first, and stays in reach while the page scrolls', async ({ page }) => {
  const back = page.getByRole('banner').getByRole('button', { name: 'Back' });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(back).toHaveCount(0);

  // Someone who came in on a tool page goes to the home page, everybody else one step back.
  await page.goto('/compress');
  await back.click();
  await expect(page).toHaveURL('/');
  await page.locator('main a[href="/split"]').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Split a PDF' })).toBeVisible();
  await page.evaluate(() => window.scrollBy(0, 400));
  await expect(back).toBeInViewport();
  await back.click();
  await expect(page).toHaveURL('/');
  await page.goto('/nothing-here');
  await back.click();
  await expect(page).toHaveURL('/');
});

test('the Back button leads from a result to the work', async ({ page }) => {
  await page.goto('/rotate');
  await choose(page, pdfFile('scan.pdf', await makePdf({ pages: 2 })));
  await page.getByRole('button', { name: 'Turn page 1 right' }).click();
  await page.getByRole('button', { name: /^Save 1.turned page$/ }).click();
  await expect(page.getByRole('heading', { name: /1.page turned/ })).toBeVisible();
  await page.getByRole('banner').getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('button', { name: /^Save 1.turned page$/ })).toBeVisible();
});

test('Skip to content does not add a step that Back has to go through', async ({ page }) => {
  await page.goto('/');
  await page.locator('main a[href="/rotate"]').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Rotate pages' })).toBeVisible();
  await page.getByRole('link', { name: 'Skip to content' }).press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  await expect(page).toHaveURL('/rotate');
  await page.goBack();
  await expect(page).toHaveURL('/');
});

test('Back goes from a result to the work, and the work is still there', async ({ page }) => {
  await page.goto('/');
  await page.locator('main a[href="/rotate"]').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Rotate pages' })).toBeVisible();
  await choose(page, pdfFile('scan.pdf', await makePdf({ pages: 2 })));
  const save = page.getByRole('button', { name: /^Save 1.turned page$/ });
  await page.getByRole('button', { name: 'Turn page 1 right' }).click();
  await save.click();
  await expect(page.getByRole('heading', { name: /1.page turned/ })).toBeVisible();
  await page.goBack();
  await expect(save).toBeVisible();
  await save.click();
  await page.getByRole('button', { name: 'Rotate another' }).click();
  await expect(page.getByText('Drop a PDF here')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/');
});

// pdf.js uses the newest features of JavaScript and brings replacements for browsers that do not have them yet.
test('a PDF also opens in a browser from two years ago', async ({ page }) => {
  const forget = `
    for (const [thing, names] of [
      [Map.prototype, ['getOrInsert', 'getOrInsertComputed']],
      [WeakMap.prototype, ['getOrInsert', 'getOrInsertComputed']],
      [Uint8Array.prototype, ['toHex', 'toBase64']],
      [Uint8Array, ['fromHex', 'fromBase64']],
      [Promise, ['try']],
      [Math, ['sumPrecise']],
    ]) for (const name of names) delete thing[name];`;
  await page.addInitScript(forget);
  let old = false;
  await page.route(/\/pdfWorker-[^/]*\.js$/, async (route) => {
    const answer = await route.fetch();
    old = true;
    await route.fulfill({ response: answer, body: `${forget}\n${await answer.text()}` });
  });
  const errors = watchErrors(page);
  await page.goto('/rotate');
  await choose(page, pdfFile('scan.pdf', await makePdf({ pages: 2 })));
  await expect(page.getByRole('list', { name: 'Pages' }).locator('img')).toHaveCount(2);
  expect(old).toBe(true);
  expect(errors).toEqual([]);
});
