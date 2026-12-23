import { PDFName, StandardFonts } from '@cantoo/pdf-lib';

/**
 * Some programs store what was typed into a form, but leave drawing it to the reader. A copied page loses the form
 * around it, so without this the answers would silently vanish.
 */
export async function drawFieldValues(doc) {
  if (!doc.catalog.lookup(PDFName.of('AcroForm'))) return;
  let fields;
  try {
    fields = doc.getForm().getFields();
  } catch {
    return; // a damaged form: its pages can still be copied
  }

  let font;
  let known;
  for (const field of fields) {
    try {
      if (!field.needsAppearancesUpdate()) continue;
      font ??= await doc.embedFont(StandardFonts.Helvetica);
      known ??= new Set(font.getCharacterSet());
      const value = field.getText?.() ?? field.getSelected?.() ?? '';
      // The library would print question marks for letters that Helvetica does not have.
      const text = [value].flat().join('');
      if ([...text].every((char) => /\s/.test(char) || known.has(char.codePointAt(0)))) field.defaultUpdateAppearances(font);
    } catch {
      // One odd field should not stop the rest.
    }
  }
  await doc.flush();
}
