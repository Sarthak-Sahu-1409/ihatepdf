# IHatePDF: what needs fixing

24 December 2026. Covers commit `5633a38` and the live site. Combines a code review, a product manager audit and a UI/UX audit. Line numbers refer to that commit.

> This describes the app as it was before the redesign. The redesign works from this list. What still has limits is in the README under what the tools do not do.

## Verdict

**Not ready to promote.** The happy path is clear and pleasant, but several tools say "done" and hand over a file that is blank, sideways, unopenable or signed in the wrong place. Compress does not compress. Sign does not work on phones. No tool can be started from the keyboard.

**Worth keeping:** one job per page, everything on the device, page thumbnails for choosing pages, and clear success screens.

## Fix first: wrong output or a tool that cannot do its job

| # | Problem | Who it hurts | Where |
| --- | --- | --- | --- |
| 1 | Compress ignores the level. All three give the same file, and images are never touched. The page promises "Up to 70% smaller" | Everyone who uses it | `pdf.worker.js:39` |
| 2 | Locked PDFs: Merge and Split give blank pages, Compress and Rotate give files that will not open, Watermark stamps nothing. Most report success | Anyone with a bank statement or contract | `pdf.worker.js:22,43,89,126`, `RotatePDF.jsx:164` |
| 3 | JPEG 2000 scans and some Chinese PDFs export as blank JPGs marked "ready" | People converting scans | `PDFtoJPG.jsx:80` |
| 4 | Signatures land in the wrong place on rotated or cropped pages | Anyone signing a scan | `SignPDF.jsx:235` |
| 5 | Only pages 1 to 10 can be signed | Contracts, which are signed on the last page | `SignPDF.jsx:432,451,739` |
| 6 | Typed signatures are cut off: "Christopher Johnson" becomes "ristopher John" | Anyone with a longer name | `SignPDF.jsx:176` |
| 7 | On phones the signing page is wider than the screen, and the signature cannot be moved by touch | All phone users | `SignaturePad.jsx:75`, `SignPDF.jsx:470` |
| 8 | Photos taken on phones come out sideways | Most JPG to PDF users | `image.worker.js:132` |
| 9 | Text watermarks slant the opposite way to the preview, off centre. Hindi and other scripts fail | Everyone who stamps text | `pdf.worker.js:165` |
| 10 | Files cannot be chosen with a keyboard or screen reader, in any tool | Keyboard and screen reader users | `upload-ui.jsx:51` |

## Fix next: confusing, or fails without saying so

| # | Problem | Where |
| --- | --- | --- |
| 11 | "Watermark applied" even when no page matched, such as even pages of a one-page file | `WatermarkPDF.jsx:154` |
| 12 | The "Pages" setting in Watermark is hidden in an inner scroll area, so people stamp every page | `WatermarkPDF.jsx:771` |
| 13 | WebP watermark images are offered but always fail | `WatermarkPDF.jsx:736` |
| 14 | Unreadable files still open the full workspace, with "0 pages" or endless loading | `SplitPDF.jsx:72`, `WatermarkPDF.jsx:276`, `CompressPDF.jsx:87` |
| 15 | Page range boxes rewrite what you type, and Split silently drops invalid ranges | `PDFtoJPG.jsx:528`, `SplitPDF.jsx:142` |
| 16 | Many results download one by one with no ZIP. A 60-page split starts 60 downloads | `SplitPDF.jsx:200`, `PDFtoJPG.jsx:191` |
| 17 | Split cannot take several pages out into one PDF | `SplitPDF.jsx:151` |
| 18 | One bad image fails the whole JPG to PDF batch without naming it. HEIC is accepted, but most browsers cannot open it | `image.worker.js:108` |
| 19 | After a deploy the app reloads itself and loses work in progress | `vite.config.js:9,38` |
| 20 | Files can only be reordered by dragging | `MergePDF.jsx:496`, `JPGtoPDF.jsx:295` |
| 21 | Merge: no progress while reading files, errors appear off-screen, pages after 20 cannot be picked | `MergePDF.jsx:350,758,871` |
| 22 | "Max" image quality is fixed at about 108 dpi | `PDFtoJPG.jsx:25` |
| 23 | JPG to PDF makes huge pages: a phone photo becomes 56 by 42 inches | `image.worker.js:141` |
| 24 | No way back from the success screen to change something | all tools |
| 25 | WebP to PDF probably fails offline, because its encoder is not stored for offline use | `vite.config.js:15` |

## Interface quality

- **Focus:** the main button shows no focus outline (`motion-button.jsx:69`).
- **Contrast:** text as low as 1.6:1 and 2.3:1, where 4.5:1 is the minimum. Labels go down to 9.6px.
- **Tap targets:** 20 to 32px on phones, where 44px is the usual minimum.
- **Screen readers:** unnamed icon buttons and sliders, and results or errors are never announced.
- **Rotate** crops the turned preview, hiding the text people use to judge which way is up.
- **Hierarchy:** the main button is a grey pill, outranked by brighter secondary ones.
- **Motion:** constant animation that ignores the reduced-motion setting.
- **Tailwind** is never compiled, so its classes do nothing.

## Claims that are not true

| Claim | Reality |
| --- | --- |
| "End-to-end encrypted" | Nothing is encrypted. Files simply never leave the device |
| "Up to 70% smaller" | Nothing is compressed |
| "Stripping metadata" | The author name stays in the file |
| "Digital signature" | It is a picture of a signature |
| WebAssembly merges and splits PDFs | That is ordinary JavaScript |
| "Zero tracking" | No tracking code, but every visit contacts Google Fonts |
| README | Lists four things that do not exist, a wrong setup step, and an MIT licence with no licence file |

## Decisions made

You asked for no check-ins, so these were settled as follows. Each is easy to reverse.

1. **Compress** gets real compression instead of being removed.
2. **Locked PDFs** ask for their password. Files that open freely but limit editing ask you to confirm you have permission.
3. **Fixes and redesign ship together** on the branch `redesign/cutting-mat`. The product manager suggested shipping the fixes first. Most fixes sit in the same screens being redesigned, so doing both at once avoids writing them twice. `main` and the live site do not change until you merge.
4. **HEIC** works where the browser can open it, with a clear message where it cannot.

**Not included:** new tools such as OCR or text editing, certificate-based signing, accounts, and keeping bookmarks or fillable forms when merging.
