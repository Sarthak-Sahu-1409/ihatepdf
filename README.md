<p align="center">
  <img src="image.png" alt="The IHatePDF home page: a green cutting mat with eight PDF tools drawn as sheets of paper" width="100%" />
</p>

# IHatePDF

Eight PDF tools that run in your browser. Your files are never uploaded, because there is no server to upload them to. No account, no tracking, and it works offline.

**[Open the app](https://ihatepdf-taupe.vercel.app/)**

## Tools

| Tool | What it does |
| --- | --- |
| Merge | Puts several PDFs into one, in the order you want, leaving out pages you do not need |
| Split | Takes out pages as one PDF, cuts a file into parts, or saves every page on its own |
| Compress | Re-encodes the pictures inside a PDF at three levels. Text stays sharp |
| Rotate | Turns single pages or all of them |
| Sign | Adds a drawn, typed or photographed signature to any page |
| Watermark | Stamps text or an image across the pages you choose |
| PDF to JPG | Saves pages as images at 96, 150 or 300 dpi |
| JPG to PDF | Turns JPG, PNG and WebP images into one PDF. HEIC works where the browser can open it |

PDFs locked with a password can be used once you type the password. It stays on your device.

There is no size limit in the app, only the memory of your device. Every tool has been tried on a computer with PDFs of 60 MB, and most of them with 5,000 pages.

### What it does not do

- Edit the words inside a PDF
- Turn scans into searchable text
- Make certificate-based digital signatures. Sign adds a picture of your signature
- Keep fillable fields or bookmarks when merging or splitting
- Keep a certificate-based digital signature valid. Any change to a signed PDF breaks it

## Run it yourself

You need Node.js 22.12 or newer.

```bash
git clone https://github.com/Sarthak-Sahu-1409/ihatepdf.git
cd ihatepdf
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the development server |
| `npm run build` | Builds the site into `dist/` |
| `npm run preview` | Serves that build on your machine |
| `npm run lint` | Checks the code with ESLint |
| `npm test` | Tests the PDF engine |
| `npm run test:e2e` | Tests every tool in a real browser. Run `npm run build` first |

The browser tests use the Edge that is already on your computer. To use Chrome, set `BROWSER_CHANNEL=chrome`.

### With Docker

```bash
docker compose up --build
```

Then open http://localhost:8080.

## How a change goes live

1. Open a pull request. GitHub Actions lints the code, tests the PDF engine, builds the app, tests that build in a real browser at desktop and phone size, and starts the Docker image. The last line, `check`, is green only if all of that passed. Vercel adds a preview link.
2. Merge it into `main` once `check` is green. Vercel lints, runs the engine tests and builds once more. If any of that fails, the old version stays online.
3. GitHub Actions waits for the new version and tries the live site: every tool opens, a PDF is changed and downloaded, and the app works offline. If something is wrong, GitHub sends an email. To go back, use Instant Rollback on the previous deployment in Vercel.

The two workflows are in `.github/workflows`.

## How it is built

React 19, Vite 7 and Tailwind CSS 4. [pdf.js](https://github.com/mozilla/pdf.js) draws the pages and [@cantoo/pdf-lib](https://github.com/cantoo-scribe/pdf-lib) changes them. [jSquash](https://github.com/jamsinclair/jSquash) (MozJPEG) compresses the pictures.

```
src/
  pages/            one file per tool, plus the home page
  components/kit/   the parts every tool page is made of
  components/<tool> parts used by one tool
  engine/           all PDF work, run in a web worker so the page never freezes
  hooks/            opening a PDF, running the engine, dropping files
  lib/              tool list, error messages, file helpers
  styles/app.css    design tokens and shared styles
tests/              engine tests and browser tests
docs/DESIGN.md      how the interface should look, read and behave
```

`src/engine` knows nothing about React, and pages never touch PDF bytes themselves. A page calls `engine.run('rotate', …)` and gets a new file back.

After the first visit the whole app is stored for offline use. When a new version is out, it asks before reloading, so nobody loses work halfway.

## License

[MIT](LICENSE)
