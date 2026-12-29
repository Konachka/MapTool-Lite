import fontkit from '@pdf-lib/fontkit';
import {
  AnnotationFlags,
  degrees,
  drawObject,
  drawText,
  EncryptedPDFError,
  LineCapStyle,
  LineJoinStyle,
  lineTo,
  moveTo,
  PDFDict,
  PDFDocument,
  PDFName,
  popGraphicsState,
  pushGraphicsState,
  setLineCap,
  setLineJoin,
  setLineWidth,
  setStrokingColor,
  stroke,
  type PDFFont,
  type PDFOperator,
  type PDFPage,
} from 'pdf-lib';
import { PdfNotesError } from './errors';
import { viewToPdf, type PageGeometry } from './geometry';
import type { FieldValue, Note, PdfNotes, StrokeNote, TextNote } from './notes';
import { baselineOf, linesOf } from './text-layout';
import { toPdfColor, writeFields } from './write-fields';

export interface WritePdfInput {
  readonly source: Uint8Array;
  readonly font: Uint8Array;
  /** Geometry of every page, as the viewer showed it. */
  readonly pages: readonly PageGeometry[];
  readonly content: PdfNotes;
}

export interface WrittenPdf {
  readonly data: Uint8Array;
  /** Names of form fields the file does not let us change. */
  readonly skippedFields: readonly string[];
}

// The screen shows the text without ligatures and kerning too, so line widths agree.
const FONT_FEATURES = { liga: false, kern: false } as const;

const DOT_LENGTH = 0.01;

const SUBTYPE = PDFName.of('Subtype');
const WIDGET = PDFName.of('Widget');
const STAMP_FLAGS =
  AnnotationFlags.Print |
  AnnotationFlags.ReadOnly |
  AnnotationFlags.Locked |
  AnnotationFlags.LockedContents;

async function open(source: Uint8Array): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(source, { updateMetadata: false });
  } catch (error) {
    const code = error instanceof EncryptedPDFError ? 'locked' : 'notWritable';
    throw new PdfNotesError(code, '', { cause: error });
  }
}

function textsOf(value: FieldValue): readonly string[] {
  if (value.kind === 'text') return [value.text];
  return value.kind === 'choice' ? value.values : [];
}

/** A character without a picture would silently turn into an empty box in the saved file. */
function requireDrawable({ notes, fields }: PdfNotes, font: PDFFont): void {
  const known = new Set(font.getCharacterSet().map((code) => String.fromCodePoint(code)));
  const texts = [
    ...notes.flatMap((note) => (note.kind === 'text' ? [note.text] : [])),
    ...[...fields.values()].flatMap(({ value }) => textsOf(value)),
  ];
  const used = new Set(texts.flatMap((text) => Array.from(text)));
  const missing = [...used].filter((character) => character !== '\n' && !known.has(character));
  if (missing.length > 0) throw new PdfNotesError('characters', missing.join(' '));
}

function textOperators(note: TextNote, geometry: PageGeometry, font: PDFFont): PDFOperator[] {
  return linesOf(note.text).flatMap((line, index) =>
    drawText(font.encodeText(line), {
      ...viewToPdf(geometry, { x: note.x, y: note.y + baselineOf(index, note.size) }),
      font: font.name,
      size: note.size,
      color: toPdfColor(note.color),
      rotate: degrees(geometry.rotation),
      xSkew: degrees(0),
      ySkew: degrees(0),
    }),
  );
}

function strokeOperators(note: StrokeNote, geometry: PageGeometry): PDFOperator[] {
  const [first, ...rest] = note.points.map((point) => viewToPdf(geometry, point));
  if (!first) return [];
  // A single touch becomes a dot thanks to the round caps, but pdf.js skips lines of no length.
  const targets = rest.length > 0 ? rest : [{ x: first.x + DOT_LENGTH, y: first.y }];
  return [
    pushGraphicsState(),
    setStrokingColor(toPdfColor(note.color)),
    setLineWidth(note.width),
    setLineCap(LineCapStyle.Round),
    setLineJoin(LineJoinStyle.Round),
    moveTo(first.x, first.y),
    ...targets.map(({ x, y }) => lineTo(x, y)),
    stroke(),
    popGraphicsState(),
  ];
}

const hasFields = (page: PDFPage): boolean =>
  page.node
    .Annots()
    ?.asArray()
    .some((item) => {
      const annotation = page.node.context.lookup(item);
      return annotation instanceof PDFDict && annotation.lookup(SUBTYPE) === WIDGET;
    }) ?? false;

/** Puts all notes of a page on it as one picture. */
function drawNotes(
  page: PDFPage,
  geometry: PageGeometry,
  notes: readonly Note[],
  font: PDFFont,
): void {
  const { context } = page.node;
  const { left, bottom, right, top } = geometry;
  const box = [left, bottom, right, top];
  const operators = notes.flatMap((note) =>
    note.kind === 'text' ? textOperators(note, geometry, font) : strokeOperators(note, geometry),
  );
  const picture = context.register(
    context.formXObject(operators, {
      BBox: context.obj(box),
      Resources: { Font: { [font.name]: font.ref } },
    }),
  );
  if (!hasFields(page)) {
    page.pushOperators(drawObject(page.node.newXObject('Notes', picture)));
    return;
  }
  // Form fields are painted over the page itself and would hide the notes, so there the picture
  // goes on top of them as a stamp that cannot be moved or edited.
  const stamp = context.obj({
    Type: 'Annot',
    Subtype: 'Stamp',
    Rect: box,
    F: STAMP_FLAGS,
    AP: { N: picture },
  });
  page.node.addAnnot(context.register(stamp));
}

/** Makes a new file with the notes and field values in it; `source` is left as it was. */
export async function writePdf({
  source,
  font: fontData,
  pages,
  content,
}: WritePdfInput): Promise<WrittenPdf> {
  const document = await open(source);
  document.registerFontkit(fontkit);
  const font = await document.embedFont(fontData, { subset: true, features: FONT_FEATURES });
  requireDrawable(content, font);
  pages.forEach((geometry, index) => {
    const notes = content.notes.filter((note) => note.page === index);
    if (notes.length > 0) drawNotes(document.getPage(index), geometry, notes, font);
  });
  const skippedFields = writeFields(document, content.fields, font);
  // pdf-lib would otherwise redraw untouched fields too, in a font without Cyrillic.
  const data = await document.save({ updateFieldAppearances: false });
  return { data, skippedFields };
}
