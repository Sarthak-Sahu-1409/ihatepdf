<h1 align="center">IHatePDF</h1>

<p align="center">
  Eight PDF tools that run entirely in your browser.<br />
  Your files never leave your device.
</p>

<p align="center">
  <a href="https://ihatepdf-taupe.vercel.app/"><b>Open the app</b></a>
</p>

<p align="center">
  <img src="image.png" alt="The IHatePDF home page: a green cutting mat with a button to choose a PDF and the eight tools drawn as sheets of paper" width="100%" />
</p>

## Tools

| Tool | What it does |
| --- | --- |
| **Merge** | Puts several PDFs into one, in the order you want, without the pages you do not need. Bookmarks, links and fillable fields come along |
| **Split** | Takes pages out, cuts a file into parts, or saves every page on its own. Each part keeps its own bookmarks and fields |
| **Compress** | Shrinks the pictures inside a PDF at three levels. Text stays sharp |
| **Rotate** | Turns single pages or all of them |
| **Sign** | Adds a drawn, typed or photographed signature to any page |
| **Watermark** | Stamps text or an image across the pages you choose |
| **PDF to JPG** | Saves pages as images at 96, 150 or 300 dpi |
| **JPG to PDF** | Turns JPG, PNG and WebP images into one PDF |

Choose a PDF, pick a tool, download the result. Locked PDFs open with their password, and a finished file can go straight on to the next tool.

## Private

- **No uploads.** There is no server that could receive your files.
- **No account, no tracking, no ads, no cookies.**
- **Works offline** after the first visit. Turn off your Wi-Fi and try.

## Fast, also with large files

Measured with a 58 MB PDF of 21 scanned pages, in Edge on a Windows computer with 12 threads, from pressing the button to the finished file:

| Tool | Time | Before optimising |
| --- | ---: | ---: |
| Merge, Split, Rotate, Sign, Watermark | under 1 s each | the same |
| JPG to PDF, from 21 pictures (57 MB) | 1 s | the same |
| PDF to JPG, 150 dpi | **3 s** | 28 s |
| Compress, from 58 MB to 4.4 MB | **8 s** | 19 to 30 s |

What makes the difference:

- **The work happens in the background.** A separate worker changes the PDF, so the page stays usable.
- **Compress shrinks up to four pictures at once**, each in its own worker. On devices with little memory it is one or two.
- **The browser decodes the photos**, which is much faster than doing it in JavaScript. Photos with a colour profile keep their right colours.
- **Large pictures take turns.** Those worked on together stay under 50 megapixels, and a larger one is handled alone.
- **Pages are drawn when you scroll to them.** A PDF with 5,000 pages opens in about a second.
- **Every page arrives finished**, so there is something to see and use before the app has loaded.
- **The home page needs 130 KB of code**, compressed. The rest loads in the background and is kept for offline use.

There is no size limit in the app, only the memory of your device.

## What it does not do

- Edit the words inside a PDF
- Turn scans into searchable text
- Make certificate-based digital signatures, or keep one valid that is already there

## Run it yourself

You need Node.js 22.13 or newer.

```bash
git clone https://github.com/Sarthak-Sahu-1409/ihatepdf.git
cd ihatepdf
npm install
npm run dev
```

Or with Docker, on http://localhost:8080:

```bash
docker compose up --build
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the development server |
| `npm run build` | Builds the site into `dist/` |
| `npm run preview` | Serves that build on your machine |
| `npm run lint` | Checks the code |
| `npm test` | Tests the PDF engine |
| `npm run test:e2e` | Tests every tool in a real browser, on desktop and phone size. Build first |
| `npm run test:e2e:all` | The same, and also in Firefox and WebKit, the engine of Safari |

The browser tests use Edge. For Chrome, set `BROWSER_CHANNEL=chrome`. Firefox and WebKit need `npx playwright install firefox webkit` once.

## How it is built

React 19, Vite 8 and Tailwind CSS 4. [pdf.js](https://github.com/mozilla/pdf.js) draws the pages, [@cantoo/pdf-lib](https://github.com/cantoo-scribe/pdf-lib) changes them, and [jSquash](https://github.com/jamsinclair/jSquash) (MozJPEG) compresses the pictures.

```
src/
  pages/        one file per tool, plus the home page
  components/   kit/ is shared by all tools, the other folders belong to one
  engine/       all PDF work. Runs in workers and knows nothing about React
  hooks/        opening a PDF, running the engine, dropping files
  lib/          tool list, messages, file helpers
scripts/        pages.js makes the HTML of every page during the build
tests/          engine tests and browser tests
docs/DESIGN.md  how the interface should look, read and behave
```

## Found by search engines

The build makes one HTML file per page, with its own title, description, preview picture and guide, so search engines and link previews can read it without running the app. It also writes `sitemap.xml`, `robots.txt` and a real 404 page.

- Titles and descriptions: `src/lib/site.js`. The address of the site is there too, so a new domain is one line.
- The guide under each tool: `src/lib/guides.js`.

## From pull request to live site

1. **Pull request.** GitHub Actions lints, tests the engine, builds, tests that build in Chromium, Firefox and WebKit and starts the Docker image. `check` is green only if all of it passed.
2. **Merge into `main`.** Vercel lints, tests the engine and builds again. If anything fails, the old version stays online.
3. **Live.** GitHub Actions waits for the new version and uses the live site like a visitor, in the same three browsers. If something is wrong, it sends an email.

## License

[MIT](LICENSE)
