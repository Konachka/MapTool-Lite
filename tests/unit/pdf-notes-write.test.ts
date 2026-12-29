import { readFile } from 'node:fs/promises';
import {
  concatTransformationMatrix,
  degrees,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFString,
  rgb,
} from 'pdf-lib';
import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import { readWidgets, type FormWidget } from '../../src/renderer/src/pdf-notes/form-widgets';
import {
  viewSize,
  type PageGeometry,
  type Rotation,
} from '../../src/renderer/src/pdf-notes/geometry';
import {
  addNote,
  NO_NOTES,
  setField,
  type FieldValue,
  type PdfNotes,
  type TextNote,
} from '../../src/renderer/src/pdf-notes/notes';
import { textHeight } from '../../src/renderer/src/pdf-notes/text-layout';
import { writePdf } from '../../src/renderer/src/pdf-notes/write-pdf';
import {
  hasPoppler,
  inkBox,
  renderWithPdfJs,
  renderWithPoppler,
  textWithPoppler,
  withPdf,
} from './pdf-render';

const font = await readFile('src/renderer/src/pdf-notes/assets/DejaVuSansCondensed.ttf');
const poppler = await hasPoppler();

const RENDERERS = [
  { name: 'pdf.js', render: renderWithPdfJs, available: true },
  { name: 'poppler', render: renderWithPoppler, available: poppler },
] as const;

const geometryOf = (rotation: Rotation): PageGeometry => ({
  left: 20,
  bottom: 40,
  right: 320,
  top: 540,
  rotation,
});

/** A page whose visible part is off zero and whose own drawing leaves the scale changed. */
async function trickyPage(rotation: Rotation): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const page = document.addPage([500, 700]);
  page.setMediaBox(-50, -30, 500, 700);
  page.setCropBox(20, 40, 300, 500);
  page.setRotation(degrees(rotation));
  page.pushOperators(concatTransformationMatrix(0.5, 0, 0, 0.5, 30, 30));
  page.drawRectangle({ x: 100, y: 100, width: 50, height: 50, color: rgb(0, 0.6, 0) });
  return document.save();
}

const note = (overrides: Partial<TextNote>): TextNote => ({
  kind: 'text',
  id: 'note',
  page: 0,
  x: 100,
  y: 150,
  text: 'Привет',
  size: 20,
  color: '#0000ff',
  ...overrides,
});

describe.each(RENDERERS)('notes seen by $name', ({ render, available }) => {
  test.skipIf(!available).each([0, 90, 180, 270] as const)(
    'land where they were put on a page turned by %i',
    async (rotation) => {
      const dot = { x: 60, y: 90 };
      const content = addNote(addNote(NO_NOTES, note({})), {
        kind: 'stroke',
        id: 'dot',
        page: 0,
        points: [dot],
        width: 12,
        color: '#ff0000',
      });
      const pages = [geometryOf(rotation)];
      const { data } = await writePdf({ source: await trickyPage(rotation), font, pages, content });
      const picture = await render(data);
      expect(picture).toMatchObject(viewSize(geometryOf(rotation)));

      const red = inkBox(picture, 'red');
      expect(Math.abs((red.left + red.right) / 2 - dot.x)).toBeLessThanOrEqual(1);
      expect(Math.abs((red.top + red.bottom) / 2 - dot.y)).toBeLessThanOrEqual(1);
      expect(red.right - red.left).toBeGreaterThanOrEqual(11);

      const blue = inkBox(picture, 'blue');
      expect(Math.abs(blue.left - 100)).toBeLessThanOrEqual(3);
      expect(blue.top).toBeGreaterThanOrEqual(150);
      expect(blue.bottom).toBeLessThanOrEqual(150 + Math.ceil(textHeight('П', 20)));
      expect(blue.right - blue.left).toBeGreaterThan(50);
    },
  );
});

const ALPHABET =
  'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ\nабвгдеёжзийклмнопрстуфхцчшщъыьэюя\nїґє fi fl № «—» 3к6+2';

test('Russian text can be extracted from the saved file, and the source stays as it was', async () => {
  const source = await trickyPage(0);
  const before = source.slice();
  const content = addNote(NO_NOTES, note({ text: ALPHABET, size: 9, x: 5 }));
  const { data } = await writePdf({ source, font, pages: [geometryOf(0)], content });
  expect(source).toEqual(before);
  expect(data.length).toBeLessThan(60_000);
  const extracted = await withPdf(data, async (pdf) => {
    const { items } = await (await pdf.getPage(1)).getTextContent();
    return items.flatMap((item) => ('str' in item && item.str ? [item.str] : [])).join('\n');
  });
  expect(extracted).toBe(ALPHABET);
  if (poppler) {
    const lines = (await textWithPoppler(data)).split('\n').map((line) => line.trim());
    expect(lines).toEqual(expect.arrayContaining(ALPHABET.split('\n')));
  }
});

test('writes into the real character sheet', async () => {
  const source = await readFile('tests/fixtures/lss-monk.pdf');
  const page = { left: 0, bottom: 0, right: 595.92, top: 841.92, rotation: 0 } as const;
  const content = addNote(NO_NOTES, note({ page: 3, text: 'Ёжик' }));
  const { data } = await writePdf({ source, font, pages: [page, page, page, page], content });
  const strings = await withPdf(data, async (pdf) => {
    const { items } = await (await pdf.getPage(4)).getTextContent();
    return items.flatMap((item) => ('str' in item ? [item.str] : []));
  });
  expect(strings).toContain('Ёжик');
});

const FORM_PAGE: PageGeometry = { left: 0, bottom: 0, right: 400, top: 600, rotation: 0 };

async function makeForm(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const page = document.addPage([400, 600]);
  const form = document.getForm();
  const box = { x: 20, width: 200, height: 20 };
  form.createTextField('name').addToPage(page, { ...box, y: 550 });
  const story = form.createTextField('Предыстория');
  story.enableMultiline();
  story.addToPage(page, { ...box, y: 400, height: 100 });
  const secret = form.createTextField('secret');
  secret.enablePassword();
  secret.addToPage(page, { ...box, y: 370 });
  form.createCheckBox('inspired').addToPage(page, { x: 20, y: 340, width: 15, height: 15 });
  const side = form.createRadioGroup('side');
  side.addOptionToPage('good', page, { x: 20, y: 310, width: 15, height: 15 });
  side.addOptionToPage('evil', page, { x: 50, y: 310, width: 15, height: 15 });
  const race = form.createDropdown('race');
  race.setOptions(['elf', 'orc']);
  race.addToPage(page, { ...box, y: 280 });
  // Export values that differ from what is shown, which pdf-lib itself cannot create.
  const { context } = document;
  const option = (value: string, label: string): PDFString[] => [
    PDFString.of(value),
    // `obj` takes both kinds of strings alike, only their classes are unrelated in the types.
    PDFHexString.fromText(label) as unknown as PDFString,
  ];
  race.acroField.dict.set(
    PDFName.of('Opt'),
    context.obj([option('elf', 'Эльф'), option('orc', 'Орк')]),
  );
  const spells = form.createOptionList('spells');
  spells.setOptions(['Light', 'Mend', 'Web']);
  spells.enableMultiselect();
  spells.addToPage(page, { ...box, y: 200, height: 60 });
  form.createTextField('untouched').addToPage(page, { ...box, y: 150 });
  return document.save();
}

const readForm = (data: Uint8Array): Promise<readonly FormWidget[]> =>
  withPdf(data, async (pdf) =>
    readWidgets(await (await pdf.getPage(1)).getAnnotations(), FORM_PAGE),
  );

function fill(
  state: PdfNotes,
  widgets: readonly FormWidget[],
  name: string,
  value: FieldValue,
  position = 0,
): PdfNotes {
  const widget = widgets.filter((candidate) => candidate.name === name)[position];
  if (!widget) throw new Error(`No field ${name}`);
  const { id: widgetId, fontSize, color } = widget;
  return setField(state, name, { widgetId, value, fontSize, color });
}

describe('form fields', () => {
  test('keep their values in the saved file', async () => {
    const source = await makeForm();
    const widgets = await readForm(source);
    expect(widgets.map(({ kind }) => kind)).toEqual([
      ...['text', 'text', 'text', 'checkbox', 'radio', 'radio', 'choice', 'choice', 'text'],
    ]);
    const evil = widgets.find(({ kind, rect }) => kind === 'radio' && rect.x > 40);
    if (evil?.kind !== 'radio') throw new Error('No second radio button');

    let content = fill(NO_NOTES, widgets, 'name', { kind: 'text', text: 'Артьйом Ёлкин' });
    content = fill(content, widgets, 'Предыстория', { kind: 'text', text: 'Жил-был\nмонах' });
    content = fill(content, widgets, 'secret', { kind: 'text', text: 'тайна' });
    content = fill(content, widgets, 'inspired', { kind: 'button', state: 'Yes' });
    content = fill(content, widgets, 'side', { kind: 'button', state: evil.state }, 1);
    content = fill(content, widgets, 'race', { kind: 'choice', values: ['orc'] });
    content = fill(content, widgets, 'spells', { kind: 'choice', values: ['Light', 'Web'] });
    const { data, skippedFields } = await writePdf({ source, font, pages: [FORM_PAGE], content });
    expect(skippedFields).toEqual([]);

    const saved = await readForm(data);
    const initial = (name: string): unknown =>
      saved.find((widget) => widget.name === name)?.initial;
    expect(initial('name')).toBe('Артьйом Ёлкин');
    expect(initial('Предыстория')).toBe('Жил-был\nмонах');
    expect(initial('secret')).toBe('тайна');
    expect(initial('inspired')).toBeDefined();
    expect(initial('side')).toBe(evil.state);
    expect(initial('race')).toEqual(['orc']);
    expect(initial('spells')).toEqual(['Light', 'Web']);
    expect(initial('untouched')).toBe('');
    if (poppler) {
      const text = await textWithPoppler(data);
      expect(text).toContain('Артьйом Ёлкин');
      expect(text).toContain('Орк');
      expect(text).not.toContain('тайна');
    }

    // Clearing works on the saved file as well.
    let cleared = fill(NO_NOTES, saved, 'name', { kind: 'text', text: '' });
    cleared = fill(cleared, saved, 'inspired', { kind: 'button', state: undefined });
    cleared = fill(cleared, saved, 'spells', { kind: 'choice', values: [] });
    const again = await writePdf({ source: data, font, pages: [FORM_PAGE], content: cleared });
    const emptied = await readForm(again.data);
    expect(emptied.find(({ name }) => name === 'name')?.initial).toBe('');
    expect(emptied.find(({ name }) => name === 'inspired')?.initial).toBeUndefined();
    expect(emptied.find(({ name }) => name === 'spells')?.initial).toEqual([]);
  });

  test('report a field that is not in the file', async () => {
    const content = setField(NO_NOTES, 'ghost', {
      widgetId: '999R',
      value: { kind: 'text', text: 'x' },
      fontSize: 0,
      color: '#000000',
    });
    const source = await makeForm();
    const { skippedFields } = await writePdf({ source, font, pages: [FORM_PAGE], content });
    expect(skippedFields).toEqual(['ghost']);
  });

  test('ignores annotations of an unexpected shape', () => {
    const broken = [null, 5, {}, { subtype: 'Widget', fieldType: 'Tx', rect: 'no' }];
    expect(readWidgets(broken, FORM_PAGE)).toEqual([]);
  });
});

test('a note over a form field is not hidden by it', async () => {
  // The first field takes 20–220 across and 30–50 down.
  const content = addNote(NO_NOTES, note({ x: 30, y: 26, text: 'Поверх' }));
  const { data } = await writePdf({ source: await makeForm(), font, pages: [FORM_PAGE], content });
  const kinds = await withPdf(data, async (pdf) =>
    z
      .array(z.object({ subtype: z.string() }))
      .parse(await (await pdf.getPage(1)).getAnnotations())
      .map(({ subtype }) => subtype),
  );
  expect(kinds).toContain('Stamp');
  // pdf.js itself always paints fields last, so only a viewer that keeps the order can tell.
  if (poppler) expect(inkBox(await renderWithPoppler(data), 'blue').left).toBeLessThan(35);
});

describe('refuses clearly', () => {
  test('characters the font cannot draw', async () => {
    const content = addNote(NO_NOTES, note({ text: 'Меч 🗡漢' }));
    await expect(
      writePdf({ source: await makeForm(), font, pages: [FORM_PAGE], content }),
    ).rejects.toMatchObject({ code: 'characters', detail: '🗡 漢' });
  });

  test('a file that is not a PDF', async () => {
    const source = new TextEncoder().encode('not a pdf');
    await expect(writePdf({ source, font, pages: [], content: NO_NOTES })).rejects.toMatchObject({
      code: 'notWritable',
    });
  });
});
