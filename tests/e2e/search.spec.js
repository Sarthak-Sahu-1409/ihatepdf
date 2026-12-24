import { expect, test } from '@playwright/test';
import { choose, expectNoSidewaysScroll, makePdf, pdfFile, watchErrors } from './helpers.js';

const TOOLS = ['merge', 'split', 'compress', 'rotate', 'sign', 'watermark', 'pdf-to-jpg', 'jpg-to-pdf'];
const PATHS = ['/', ...TOOLS.map((id) => `/${id}`)];

/** What is in the file itself, before any script has run. That is all some search engines and every link preview see. */
async function readPage(request, path) {
  const answer = await request.get(path);
  expect(answer.status(), path).toBe(200);
  const html = await answer.text();
  const find = (pattern) => html.match(pattern)?.[1];
  return {
    html,
    title: find(/<title>([^<]*)<\/title>/),
    description: find(/<meta name="description" content="([^"]*)"/),
    canonical: find(/<link rel="canonical" href="([^"]*)"/),
    image: find(/<meta property="og:image" content="([^"]*)"/),
    heading: find(/<h1[^>]*>(.*?)<\/h1>/s),
  };
}

test('every page comes with its own title, description, address and text', async ({ request }) => {
  const pages = await Promise.all(PATHS.map((path) => readPage(request, path)));
  for (const what of ['title', 'description', 'canonical', 'heading']) {
    const values = pages.map((page) => page[what]);
    expect(values.filter(Boolean), what).toHaveLength(PATHS.length);
    expect(new Set(values).size, `${what} is different on every page`).toBe(PATHS.length);
  }
  const { origin } = new URL(pages[0].canonical);
  for (const [i, { html, title, description, canonical, image }] of pages.entries()) {
    expect(canonical).toBe(origin + PATHS[i]);
    expect(title.length, title).toBeLessThanOrEqual(60);
    expect(description.length, description).toBeLessThanOrEqual(160);
    expect(image).toBe(`${origin}/share.png`);
    expect(html).not.toContain('noindex');
    if (i) expect(html).toMatch(/<h2>How to /);
  }
});

test('the sitemap lists exactly the pages there are, and the share picture exists', async ({ request }) => {
  const { canonical } = await readPage(request, '/');
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain(`Sitemap: ${canonical}sitemap.xml`);
  expect(robots).not.toContain('Disallow');
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect([...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, url]) => url)).toEqual(PATHS.map((path) => new URL(path, canonical).href));
  const picture = await request.get('/share.png');
  expect(picture.headers()['content-type']).toBe('image/png');
});

test('an address that does not exist answers so', async ({ request }) => {
  test.skip(!process.env.E2E_URL, 'up to the server the site runs on, not the one for tests');
  const answer = await request.get('/nothing-here');
  expect(answer.status()).toBe(404);
  expect(await answer.text()).toContain('This page is missing');
});

test('moving on inside the app brings the title, description and address along', async ({ page }) => {
  const canonical = page.locator('link[rel="canonical"]');
  await page.goto('/');
  await page.locator('main a[href="/sign"]').click();
  await expect(page).toHaveTitle(/^Sign a PDF/);
  await expect(canonical).toHaveAttribute('href', /\/sign$/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /signature/);
  await page.goBack();
  await expect(page).toHaveTitle(/^IHatePDF/);
  await expect(canonical).toHaveAttribute('href', /[^/]\/$/);
});

for (const id of TOOLS) {
  test(`${id} keeps the page it came with, and its guide leaves once a file is chosen`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => (window.first = document.querySelector('main'))));
    await page.goto(`/${id}`);
    await expect(page.locator('html')).not.toHaveAttribute('data-asleep');
    expect(await page.evaluate(() => window.first !== null && window.first === document.querySelector('main'))).toBe(true); // not drawn a second time
    const guide = page.getByRole('heading', { level: 2, name: /^How to / });
    await expect(guide).toBeVisible();
    for (const [width, height] of [[360, 740], [768, 1024], [1366, 768]]) {
      await page.setViewportSize({ width, height });
      await expectNoSidewaysScroll(page);
    }
    // On a wide screen its two columns end at about the same height.
    const ends = await page.locator('.ruled').evaluateAll((lists) => lists.map((el) => el.getBoundingClientRect().bottom));
    expect(Math.abs(ends[0] - ends[1])).toBeLessThan(60);
    if (id !== 'jpg-to-pdf') {
      await choose(page, pdfFile('letter.pdf', await makePdf({ pages: 2 })));
      await expect(guide).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });
}

test.describe('before the app has loaded', () => {
  let loaded;
  let wake;
  test.beforeEach(async ({ page }) => {
    // The page is there, but its script is still on the way.
    loaded = new Promise((done) => (wake = done));
    await page.route(/\/assets\/index-[^/]*\.js$/, async (route) => {
      await loaded;
      await route.continue();
    });
  });
  test.use({ serviceWorkers: 'block' });

  test('the page can be read, and a file that is chosen is opened later', async ({ page }) => {
    await page.goto('/rotate', { waitUntil: 'commit' });
    await expect(page.getByRole('heading', { level: 1, name: 'Rotate pages' })).toBeVisible();
    await choose(page, pdfFile('early.pdf', await makePdf({ pages: 2 })));
    await expect(page.locator('html')).toHaveAttribute('data-asleep', '');
    wake();
    await expect(page.getByText('early.pdf')).toBeVisible();
    await expect(page.getByLabel('Select page 2')).toBeVisible();
  });

  test('files that are dropped are opened later, in the right place', async ({ page }) => {
    // Not even the styles are there, and scripts inside the page wait for those.
    await page.route(/\/assets\/[^/]*\.css$/, async (route) => {
      await loaded;
      await route.continue();
    });
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator('main input[type="file"]')).toBeAttached();
    const files = [await makePdf({ pages: 1 }), await makePdf({ pages: 2 })].map((pdf) => pdf.toString('base64'));
    const dropped = await page.evaluateHandle((list) => {
      const data = new DataTransfer();
      for (const [i, pdf] of list.entries()) data.items.add(new File([Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0))], `${i}.pdf`, { type: 'application/pdf' }));
      return data;
    }, files);
    await page.locator('.hero').dispatchEvent('drop', { dataTransfer: dropped });
    wake();
    await expect(page).toHaveURL('/merge');
    await expect(page.getByRole('button', { name: /^Merge 2.PDFs$/ })).toBeVisible();
  });
});
