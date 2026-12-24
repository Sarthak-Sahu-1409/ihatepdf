import { PDFDocument, PDFHexString, PDFName, PDFString, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import { merge } from '../../src/engine/merge.js';
import { split } from '../../src/engine/split.js';
import { makePdf } from '../fixtures/pdfs.js';
import { drawnText, open, textOf } from './helpers.js';

const name = (text) => PDFName.of(text);
const all = (file, count) => ({ name: 'file.pdf', bytes: file, pages: Array.from({ length: count }, (_, i) => i) });

describe('bookmarks', () => {
  /**
   * marks: [{ title, to, by, open, children }]. `to` is a page index, `by` how the bookmark leads there.
   * Links on the first page lead to the second one by name.
   */
  async function book(labels, marks, options) {
    const doc = await PDFDocument.load(await makePdf(labels));
    const { context, catalog } = doc;
    const pages = doc.getPages();
    const place = (index) => context.obj([pages[index].ref, 'XYZ', 0, 700, 0]);
    const names = pages.flatMap((_, i) => [PDFString.of(`page.${i}`), context.obj({ D: place(i) })]);
    catalog.set(name('Names'), context.obj({ Dests: { Kids: [context.register(context.obj({ Names: names }))] } }));
    catalog.set(name('Dests'), context.obj(Object.fromEntries(pages.map((_, i) => [`old${i}`, place(i)]))));
    const ways = {
      place: (i) => ({ Dest: place(i) }),
      action: (i) => ({ A: { S: 'GoTo', D: place(i) } }),
      name: (i) => ({ A: { S: 'GoTo', D: PDFString.of(`page.${i}`) } }),
      oldName: (i) => ({ Dest: `old${i}` }),
      number: (i) => ({ Dest: [i, 'Fit'] }),
    };
    const write = (list, parent) => {
      const refs = list.map(() => context.nextRef());
      list.forEach(({ title, to, by = 'place', web, open: isOpen, children = [] }, i) => {
        const inside = children.length ? write(children, refs[i]) : {};
        const lead = web ? { A: { S: 'URI', URI: PDFString.of(web) } } : to === undefined ? {} : ways[by](to);
        const item = context.obj({ Parent: parent, ...inside, ...lead });
        item.set(name('Title'), PDFHexString.fromText(title));
        if (children.length) item.set(name('Count'), context.obj(isOpen ? children.length : -children.length));
        if (i) item.set(name('Prev'), refs[i - 1]);
        if (refs[i + 1]) item.set(name('Next'), refs[i + 1]);
        context.assign(refs[i], item);
      });
      return { First: refs[0], Last: refs.at(-1) };
    };
    const root = context.nextRef();
    context.assign(root, context.obj({ Type: 'Outlines', ...write(marks, root), Count: marks.length }));
    catalog.set(name('Outlines'), root);
    const link = context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 50, 50], A: { S: 'GoTo', D: PDFString.of('page.1') } });
    pages[0].node.set(name('Annots'), context.obj([context.register(link)]));
    if (options) doc.encrypt({ userPassword: options.password, ownerPassword: 'owner', permissions: {} });
    return doc.save();
  }

  /** The bookmarks as a reader shows them: [title, page index, children]. */
  async function outlineOf(bytes) {
    const doc = await open(bytes);
    const read = (items) => Promise.all((items ?? []).map(async ({ title, dest, url, items: inside }) => [title, dest ? await doc.getPageIndex(dest[0]) : (url ?? null), ...(inside.length ? [await read(inside)] : [])]));
    return read(await doc.getOutline());
  }

  const MARKS = [
    { title: 'Première partie', to: 0, open: true, children: [{ title: 'One', to: 1, by: 'action' }, { title: 'Two', to: 2, by: 'name' }] },
    { title: 'Part', children: [{ title: 'Three', to: 3, by: 'oldName' }] },
    { title: 'End', to: 4, by: 'number' },
    { title: 'Site', web: 'https://example.com/' },
  ];

  it('come along when merging, one file after the other', async () => {
    const bytes = await book(['A', 'B', 'C', 'D', 'E'], MARKS);
    const { bytes: merged } = await merge({ files: [all(await makePdf(['COVER']), 1), all(bytes, 5), all(await book(['X', 'Y'], [{ title: 'Y', to: 1 }]), 2)] });
    expect(await outlineOf(merged)).toEqual([
      ['Première partie', 1, [['One', 2], ['Two', 3]]],
      ['Part', 4, [['Three', 4]]],
      ['End', 5],
      ['Site', 'https://example.com/'],
      ['Y', 7],
    ]);
    // 5 on the top level, and the 2 inside the open one
    const root = (await PDFDocument.load(merged)).catalog.lookup(name('Outlines'));
    expect(root.lookup(name('Count')).asNumber()).toBe(7);
  });

  it('follow their page when the order changes, and leave with it when it is left out', async () => {
    const bytes = await book(['A', 'B', 'C', 'D', 'E'], MARKS.slice(0, 3));
    const { parts } = await split({ bytes, groups: [[2, 0], [3], [1, 4]] });
    expect(await Promise.all(parts.map(outlineOf))).toEqual([
      [['Première partie', 1, [['Two', 0]]]],
      [['Part', 0, [['Three', 0]]]],
      [['Première partie', 0, [['One', 0]]], ['End', 1]],
    ]);
  });

  it('come along from a locked file', async () => {
    const bytes = await book(['A', 'B'], [{ title: 'Zweite', to: 1, by: 'name' }], { password: 'secret' });
    const { parts } = await split({ bytes, password: 'secret', groups: [[1]] });
    expect(await outlineOf(parts[0])).toEqual([['Zweite', 0]]);
  });

  it('that go round in circles do not hold up the pages', async () => {
    const doc = await PDFDocument.load(await book(['A', 'B'], [{ title: 'One', to: 0 }, { title: 'Two', to: 1 }]));
    const outlines = doc.catalog.lookup(name('Outlines'));
    outlines.lookup(name('Last')).set(name('Next'), outlines.get(name('First')));
    outlines.lookup(name('Last')).set(name('First'), outlines.get(name('First')));
    const { bytes } = await merge({ files: [all(await doc.save(), 2)] });
    expect(await textOf(bytes)).toEqual(['A', 'B']);
    expect(await outlineOf(bytes)).toEqual([['One', 0], ['Two', 1]]);
  });

  it('and links that lead to a name still arrive', async () => {
    const { parts } = await split({ bytes: await book(['A', 'B', 'C'], [{ title: 'A', to: 0 }]), groups: [[1, 0], [0]] });
    const target = async (bytes, page) => {
      const doc = await open(bytes);
      const [{ dest }] = await (await doc.getPage(page)).getAnnotations();
      return dest?.[0] ? doc.getPageIndex(dest[0]) : null;
    };
    expect([await target(parts[0], 2), await target(parts[1], 1)]).toEqual([0, null]);
  });
});

describe('fillable fields', () => {
  /** A form over two pages: a name on each, one choice with a button on each page, and a group with a dotted name. */
  async function form(answer, { font = StandardFonts.Helvetica, fontName = 'F0' } = {}) {
    const doc = await PDFDocument.load(await makePdf(['ONE', 'TWO']));
    const [one, two] = doc.getPages();
    const fields = doc.getForm();
    const box = (y) => ({ x: 50, y, width: 200, height: 30 });
    const text = (title, page, y, value) => {
      const field = fields.createTextField(title);
      field.setText(value);
      field.addToPage(page, box(y));
      return field;
    };
    const first = text('name', one, 600, answer);
    text('address.city', two, 600, 'Oslo');
    text('address.street', one, 500, 'Main Street');
    const choice = fields.createRadioGroup('choice');
    choice.addOptionToPage('yes', one, box(400));
    choice.addOptionToPage('no', two, box(400));
    choice.select('no');
    const embedded = await doc.embedFont(font);
    fields.acroForm.dict.set(name('DR'), doc.context.obj({ Font: { [fontName]: embedded.ref } }));
    fields.acroForm.dict.set(name('DA'), PDFString.of(`/${fontName} 11 Tf 0 g`));
    const bytes = await doc.save();
    // The field takes its font from the form, as most programs write it.
    const again = await PDFDocument.load(bytes);
    const field = again.getForm().getTextField(first.getName()).acroField;
    for (const { dict } of [field, ...field.getWidgets()]) dict.delete(name('DA'));
    return again.save({ updateFieldAppearances: false });
  }

  const formOf = async (bytes) => (await PDFDocument.load(bytes)).getForm();
  const fontOf = (fields, title) => {
    const used = /\/(\S+)/.exec(fields.getTextField(title).acroField.getDefaultAppearance())[1];
    return fields.acroForm.dict.lookup(name('DR')).lookup(name('Font')).lookup(name(used)).lookup(name('BaseFont')).asString();
  };

  it('can still be filled in after merging, and files with the same names keep their own answers', async () => {
    const files = [all(await form('Ada'), 2), all(await form('Bo', { font: StandardFonts.TimesRoman }), 2)];
    const { bytes } = await merge({ files });
    const fields = await formOf(bytes);
    expect(fields.getFields().map((field) => field.getName()).sort()).toEqual(['address.city', 'address.street', 'address_2.city', 'address_2.street', 'choice', 'choice_2', 'name', 'name_2']);
    expect([fields.getTextField('name').getText(), fields.getTextField('name_2').getText()]).toEqual(['Ada', 'Bo']);
    expect(fields.getRadioGroup('choice_2').getSelected()).toBe('no');
    // Both files call their font F0.
    expect([fontOf(fields, 'name'), fontOf(fields, 'name_2')]).toEqual(['/Helvetica', '/Times-Roman']);

    fields.getTextField('name').setText('Grace');
    expect(await drawnText(await fields.doc.save())).toContain('Grace');
    expect(await drawnText(bytes, 3)).toContain('Bo');
  });

  it('stay when their page does, and are gone when it is not there', async () => {
    const { parts } = await split({ bytes: await form('Ada'), groups: [[1], [0]] });
    const [second, first] = await Promise.all(parts.map(formOf));
    expect(second.getFields().map((field) => field.getName()).sort()).toEqual(['address.city', 'choice']);
    expect(second.getRadioGroup('choice').acroField.getWidgets()).toHaveLength(1);
    expect(first.getFields().map((field) => field.getName()).sort()).toEqual(['address.street', 'choice', 'name']);
    expect(first.getTextField('name').getText()).toBe('Ada');
  });

  it('a signature that no longer covers its file becomes a picture, an empty one can still be signed', async () => {
    const doc = await PDFDocument.load(await makePdf(['CONTRACT']));
    const { context } = doc;
    const sign = (title, extra) => context.register(context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of(title), Rect: [50, 50, 200, 90], ...extra }));
    const boxes = [sign('done', { V: { Type: 'Sig', Filter: 'Adobe.PPKLite', Contents: PDFHexString.of('00') } }), sign('todo', {})];
    doc.getPage(0).node.set(name('Annots'), context.obj(boxes));
    doc.catalog.set(name('AcroForm'), context.obj({ Fields: boxes, SigFlags: 3 }));
    const merged = await PDFDocument.load((await merge({ files: [all(await doc.save({ updateFieldAppearances: false }), 1)] })).bytes);
    expect(merged.getForm().getFields().map((field) => field.getName())).toEqual(['todo']);
    expect(merged.getPage(0).node.Annots().size()).toBe(2);
  });

  it('a file without a form does not get one', async () => {
    const { bytes } = await merge({ files: [all(await makePdf(['A']), 1)] });
    const { catalog } = await PDFDocument.load(bytes);
    expect([catalog.has(name('AcroForm')), catalog.has(name('Outlines'))]).toEqual([false, false]);
  });
});
