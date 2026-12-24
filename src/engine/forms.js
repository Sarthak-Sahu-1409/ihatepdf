import { PDFArray, PDFBool, PDFDict, PDFHexString, PDFName, PDFRef, PDFString, StandardFonts } from '@cantoo/pdf-lib';

const [ACRO_FORM, BASE_FONT, CO, DA, DR, FIELDS, FONT, FT, KIDS, NEED, PARENT, SUBTYPE, T, V] =
  ['AcroForm', 'BaseFont', 'CO', 'DA', 'DR', 'Fields', 'Font', 'FT', 'Kids', 'NeedAppearances', 'Parent', 'Subtype', 'T', 'V'].map((name) => PDFName.of(name));
const DEFAULTS = [DA, PDFName.of('Q')]; // font and alignment for fields that do not name their own

const isText = (value) => value instanceof PDFString || value instanceof PDFHexString;

/** The dictionary under `key`, made if it is missing. */
function dictIn(parent, key) {
  let dict = parent.lookup(key);
  if (!(dict instanceof PDFDict)) {
    dict = parent.context.obj({});
    parent.set(key, dict);
  }
  return dict;
}

/**
 * Some programs store what was typed into a form, but leave drawing it to the reader. Not every reader does, so without
 * this the answers could silently vanish.
 */
export async function drawFieldValues(doc) {
  if (!doc.catalog.lookup(ACRO_FORM)) return;
  let form;
  let fields;
  try {
    form = doc.getForm();
    fields = form.getFields();
  } catch {
    return; // a damaged form: its pages can still be copied
  }

  let font;
  let known;
  for (const field of fields) {
    try {
      if (!field.needsAppearancesUpdate()) continue;
      if (!font) {
        font = await doc.embedFont(StandardFonts.Helvetica);
        known = new Set(font.getCharacterSet());
        // The field will ask for the font by this name when someone types in it.
        dictIn(dictIn(form.acroForm.dict, DR), FONT).set(PDFName.of(font.name), font.ref);
      }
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

/**
 * The fields that have a box on these pages. A field can have boxes on several pages, and fields can be grouped, so
 * this also says which parts of each group stay.
 * @returns {{ form: PDFDict, refs: Set<PDFRef>, tops: PDFRef[], kids: Map<PDFDict, PDFArray> } | null}
 */
export function fieldsOn({ catalog, context }, pages) {
  const form = catalog.lookup(ACRO_FORM);
  const listed = form instanceof PDFDict ? form.lookup(FIELDS) : undefined;
  if (!(listed instanceof PDFArray)) return null;
  const tops = listed.asArray();
  const known = new Set(tops);
  const refs = new Set();

  for (const page of pages) {
    const boxes = page.node.Annots()?.asArray() ?? [];
    for (const box of boxes) {
      const line = []; // the box, then the field it belongs to, then the group that is in
      let signature = false;
      let signed = false;
      for (let ref = box; ref instanceof PDFRef && !line.includes(ref); ) {
        const node = context.lookup(ref);
        if (!(node instanceof PDFDict)) break;
        line.push(ref);
        signature ||= node.lookup(FT) === PDFName.of('Sig');
        signed ||= !!node.lookup(V);
        ref = node.get(PARENT);
      }
      if (!line.length || context.lookup(box).lookup(SUBTYPE) !== PDFName.of('Widget') || !known.has(line.at(-1))) continue;
      // A digital signature covers the whole original file. In a copy it stays a picture, or readers would report it as broken.
      if (signature && signed) continue;
      for (const ref of line) refs.add(ref);
    }
  }
  if (!refs.size) return null;

  const kids = new Map();
  for (const ref of refs) {
    const field = context.lookup(ref);
    const all = field.lookup(KIDS);
    if (all instanceof PDFArray) kids.set(field, context.obj(all.asArray().filter((kid) => refs.has(kid))));
  }
  return { form, refs, tops: tops.filter((ref) => refs.has(ref)), kids };
}

/** Fonts every reader has. Two files that call one of them by the same name mean the same thing. */
const isSameFont = (a, b) => [a, b].every((font) => font instanceof PDFDict && !font.has(PDFName.of('FontDescriptor'))) && a.lookup(BASE_FONT) === b.lookup(BASE_FONT);

/** Adds what the fields need to be drawn. Returns the fonts that had to get another name: old → new. */
function addResources(from, to) {
  const renamed = new Map();
  for (const [kind, value] of from.entries()) {
    const items = from.context.lookup(value);
    if (!(items instanceof PDFDict)) continue;
    const mine = dictIn(to, kind);
    for (const [name, item] of items.entries()) {
      if (!mine.has(name)) mine.set(name, item);
      else if (kind === FONT && !isSameFont(mine.lookup(name), items.lookup(name))) {
        const old = name.asString().slice(1);
        let n = 2;
        while (mine.has(PDFName.of(`${old}_${n}`))) n++;
        mine.set(PDFName.of(`${old}_${n}`), item);
        renamed.set(old, `${old}_${n}`);
      }
    }
  }
  return renamed;
}

/** Makes copied fields fillable again, next to those `dest` already has. Call it once they have been copied. */
export function addFields(dest, { form, refs, tops }, { copyRef, copyValue }) {
  const { catalog, context } = dest;
  if (!catalog.has(ACRO_FORM)) catalog.set(ACRO_FORM, context.register(context.obj({ Fields: [] })));
  const mine = catalog.lookup(ACRO_FORM);
  const fields = mine.lookup(FIELDS);
  const nameOf = (field) => (isText(field.lookup(T)) ? field.lookup(T).decodeText() : '');
  const names = new Set(fields.asArray().map((ref) => nameOf(context.lookup(ref))));

  const resources = form.lookup(DR);
  const renamed = resources instanceof PDFDict ? addResources(copyValue(resources), dictIn(mine, DR)) : new Map();

  for (const top of tops) {
    const ref = copyRef(top);
    const field = context.lookup(ref);
    for (const key of DEFAULTS) if (!field.has(key) && form.has(key)) field.set(key, copyValue(form.get(key)));
    // Fields with the same name share one answer. Two files can use a name for different things.
    const name = nameOf(field);
    let free = name;
    for (let n = 2; names.has(free); n++) free = `${name}_${n}`;
    if (free !== name) field.set(T, PDFHexString.fromText(free));
    names.add(free);
    fields.push(ref);
  }

  if (renamed.size) {
    for (const ref of refs) {
      const field = context.lookup(copyRef(ref));
      const look = field.lookup(DA);
      if (!isText(look)) continue;
      field.set(DA, PDFString.of(look.decodeText().replace(/\/([^\s/]+)(?=\s+\S+\s+Tf)/g, (all, font) => (renamed.has(font) ? `/${renamed.get(font)}` : all))));
    }
  }

  if (form.lookup(NEED) === PDFBool.True) mine.set(NEED, PDFBool.True);
  // The order in which totals are worked out.
  const order = form.lookup(CO);
  if (order instanceof PDFArray) {
    if (!mine.has(CO)) mine.set(CO, context.obj([]));
    for (const ref of order.asArray()) if (refs.has(ref)) mine.lookup(CO).push(copyRef(ref));
  }
}
