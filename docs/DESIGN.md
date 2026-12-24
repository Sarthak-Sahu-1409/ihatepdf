# IHatePDF design guide

## Direction

- **Product.** Eight small PDF jobs, done on your own device, for people who want the job over with.
- **Character.** Blunt, handy, dry-witted.
- **World.** A cutting mat on a desk. White sheets, a cutter knife, a printed ruler.
- **Moment.** The mat. Your actual pages lie on it as sheets of paper. Everything around it stays quiet.
- **Signature.** The ruler printed along the edge of the mat, on the landing page and nowhere else. The wordmark is plain text.

## Colour

| Token | Value | Use |
| --- | --- | --- |
| `mat` | `#1f5a4b` | The work surface. Only the mat, selection marks and links on light |
| `mat-deep` | `#17463a` | Mat edge, pressed states on the mat |
| `desk` | `#eceeeb` | Page background off the mat |
| `paper` | `#ffffff` | Sheets and the control panel |
| `ink` | `#16201c` | Text |
| `ink-2` | `#46524d` | Secondary text |
| `ink-3` | `#5b6661` | Meta and captions |
| `knife` | `#f6c416` | The one main action on a screen, selected pages. Always with `ink` text |
| `pen` | `#bf2f1d` | Errors and destructive actions |

On the mat, text is white (primary) or `#cfe3da` (secondary).

Rules: one `knife` button per screen. No gradients, glows, blurs, coloured shadows, glass or gradient text. No second accent.

## Type

One family, Archivo Variable, self-hosted. Headings use its wide cut (`font-stretch: 116%`, weight 600). Everything else is normal width, 400 or 500. Sentence case everywhere, no all-caps labels, no text under 12px. Numbers use `tabular-nums`.

## Shape and space

4px grid. Paper has square corners (2px at most). Controls have an 8px radius. The mat and the panel run edge to edge and are not cards. Do not wrap things in rounded boxes to group them: use space, or a hairline if space is not enough. No dashed boxes either: they look like something is missing. A sheet is as tall as what it says.

## Navigation

Things that lead somewhere look like buttons: they have a border, and the place you are is filled in green. The bar stays at the top while the page scrolls. It has a Back button on every page but the first, and the eight tools, behind a "Tools" button where there is no room for them. Each tool page also has an "All tools" button above its title. No link leads out of the app.

On the home page, choosing a PDF leads to one question, "What do you want to do with it?", with the PDF on one side and one button for each tool that can take it. The PDF lies in a darker place that starts and ends level with the buttons, with its first page in the middle, tall or wide. Until that page is drawn, the sheet says "Opening…", so it never looks empty by mistake. Back leads from the tool to that question again.

A finished file offers "Make changes", a fresh start and the other tools. The Back button, the app's own or that of the browser or phone, goes from a result to the workspace, never straight out of the tool. After a result went on to the next tool, Back finds that result again.

The main button changes in place: "Merge" becomes "Cancel", then "Merge others". A second press that comes too fast for a person to have read the new words does nothing (`useSinglePress`).

Until a file is chosen, a guide lies below each tool: three steps on the left, three questions on the right, ruled like the end of the home page, and both ending at about the same height. It goes away once there is work on the mat.

Work that would be hard to do again, such as placed signatures, is never dropped without a question (`useLeaveGuard`, `LeaveDialog`). Files that only need choosing again do not need one.

## Motion

Motion answers an action: a sheet turns when you rotate it, lifts when you drag it, slides when it is cut. 120 to 300ms, `cubic-bezier(0.22, 1, 0.36, 1)`, transform and opacity only. Nothing loops. Everything stops under `prefers-reduced-motion`.

## Copy

Plain verbs, sentence case, no exclamation marks, no emoji, no hype. A button says what happens and keeps its name: "Merge 3 PDFs", then "Merged". Errors say what happened and what to do next. Never claim something the code does not do. Dry humour is welcome in the landing headline and empty states, never in errors.

## Accessibility floor

Real `button`, `a`, `input` and `label` elements. Everything that can be dragged can also be done with buttons or keys. Touch targets 44px. Visible focus (built in, do not remove it). Status changes are announced. Text contrast 4.5:1 or better. No sideways scrolling at 360px.
