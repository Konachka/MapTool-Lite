/**
 * What the character importer needs from a PDF page. Coordinates are in points from the top left
 * corner of the page.
 */
export interface PdfRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PdfTextItem {
  readonly text: string;
  readonly x: number;
  /** The baseline, not the top of the letters. */
  readonly y: number;
  readonly width: number;
  /** Font size. Spaces that pdf.js adds between far apart pieces have zero. */
  readonly height: number;
  readonly bold: boolean;
}

/** A small circle, diamond or box to tick. */
export interface PdfMark extends PdfRect {
  readonly checked: boolean;
}

/** A small filled drawing. The length of its outline is the only trace of what it depicts. */
export interface PdfIcon extends PdfRect {
  readonly outlineLength: number;
}

export interface PdfPageText {
  readonly width: number;
  readonly height: number;
  readonly items: readonly PdfTextItem[];
  /** Borders of the panels that the sheet is divided into. */
  readonly frames: readonly PdfRect[];
  readonly marks: readonly PdfMark[];
  readonly icons: readonly PdfIcon[];
}

export interface PdfLine {
  readonly y: number;
  /** From left to right. */
  readonly items: readonly PdfTextItem[];
}

/** Letters of one line can differ by a fraction of a point after rounding. */
const SAME_LINE = 2;
/** Text of a full panel can hang slightly over its lower border. */
const FRAME_TOLERANCE = 2;

export const rightOf = ({ x, width }: Pick<PdfRect, 'x' | 'width'>): number => x + width;
export const bottomOf = ({ y, height }: PdfRect): number => y + height;

const overlapsAcross = (
  a: Pick<PdfRect, 'x' | 'width'>,
  b: Pick<PdfRect, 'x' | 'width'>,
): boolean => a.x < rightOf(b) && b.x < rightOf(a);

export const isBlank = ({ text }: PdfTextItem): boolean => text.trim() === '';

export function toLines(items: readonly PdfTextItem[]): readonly PdfLine[] {
  const sorted = items.filter((item) => !isBlank(item)).sort((a, b) => a.y - b.y);
  const rows: { readonly y: number; readonly items: PdfTextItem[] }[] = [];
  for (const item of sorted) {
    const row = rows.at(-1);
    if (row && item.y - row.y < SAME_LINE) row.items.push(item);
    else rows.push({ y: item.y, items: [item] });
  }
  return rows.map(({ y, items: found }) => ({ y, items: found.sort((a, b) => a.x - b.x) }));
}

export const lineText = ({ items }: PdfLine): string =>
  items.map(({ text }) => text.trim()).join(' ');

const contains = (frame: PdfRect, item: PdfTextItem): boolean => {
  const middle = item.y - item.height / 2;
  const center = item.x + item.width / 2;
  return (
    center >= frame.x &&
    center <= rightOf(frame) &&
    middle >= frame.y &&
    middle <= bottomOf(frame) + FRAME_TOLERANCE
  );
};

/** The text inside a frame that does not belong to a smaller frame within it. */
export function itemsInside(page: PdfPageText, frame: PdfRect): readonly PdfTextItem[] {
  const area = frame.width * frame.height;
  const smaller = page.frames.filter(({ width, height }) => width * height < area);
  return page.items.filter(
    (item) => contains(frame, item) && !smaller.some((inner) => contains(inner, item)),
  );
}

export const findLabel = (
  items: readonly PdfTextItem[],
  labels: readonly string[],
  accept: (item: PdfTextItem) => boolean = () => true,
): PdfTextItem | undefined =>
  items.find((item) => labels.includes(item.text.trim()) && accept(item));

/** Distances from a label to the baseline of its value. */
const VALUE_ABOVE = { min: 4, max: 16 } as const;
const VALUE_BELOW = { min: 4, max: 28 } as const;

/** The whole value that `start` is a part of, up to the column of the next label on the right. */
function readAlong(
  items: readonly PdfTextItem[],
  label: PdfTextItem,
  start: PdfTextItem,
): { readonly text: string; readonly right: number; readonly limit: number } {
  const limit = Math.min(
    ...items
      .filter((item) => !isBlank(item))
      .filter(({ x, y }) => Math.abs(y - label.y) < SAME_LINE && x >= rightOf(label))
      .map(({ x }) => x),
  );
  const row = items
    .filter((item) => !isBlank(item))
    .filter(({ x, y }) => Math.abs(y - start.y) < SAME_LINE && x >= start.x && x < limit)
    .sort((a, b) => a.x - b.x);
  const gap = row.findIndex((item, index) => {
    const previous = row[index - 1];
    return previous !== undefined && item.x - rightOf(previous) > start.height;
  });
  const value = gap < 0 ? row : row.slice(0, gap);
  return {
    text: lineText({ y: start.y, items: value }),
    right: Math.max(...value.map(rightOf)),
    limit,
  };
}

export interface FieldValue {
  readonly text: string;
  /** The value reaches the next field, so its end may have been cut off when printing. */
  readonly full: boolean;
}

const EMPTY_VALUE: FieldValue = { text: '', full: false };

function readValue(
  items: readonly PdfTextItem[],
  label: PdfTextItem | undefined,
  distance: (item: PdfTextItem, label: PdfTextItem) => number,
  range: { readonly min: number; readonly max: number },
): FieldValue {
  if (!label) return EMPTY_VALUE;
  const [start] = items
    .filter((item) => !isBlank(item) && overlapsAcross(item, label))
    .map((item) => ({ item, away: distance(item, label) }))
    .filter(({ away }) => away >= range.min && away <= range.max)
    .sort((a, b) => a.away - b.away || a.item.x - b.item.x);
  if (!start) return EMPTY_VALUE;
  const { text, right, limit } = readAlong(items, label, start.item);
  return { text, full: right + start.item.height > limit };
}

export const valueAbove = (
  items: readonly PdfTextItem[],
  label: PdfTextItem | undefined,
): FieldValue => readValue(items, label, (item, { y }) => y - item.y, VALUE_ABOVE);

export const valueBelow = (
  items: readonly PdfTextItem[],
  label: PdfTextItem | undefined,
): FieldValue => readValue(items, label, (item, { y }) => item.y - y, VALUE_BELOW);

const MARK_REACH = 20;

/** The row of marks that is printed directly above or below a label, which can be shorter. */
export function marksNear(
  marks: readonly PdfMark[],
  label: PdfTextItem | undefined,
  side: 'above' | 'below',
): readonly PdfMark[] {
  if (!label) return [];
  const near = marks.find((mark) => {
    const middle = mark.y + mark.height / 2;
    const away = side === 'below' ? middle - label.y : label.y - middle;
    return away > 0 && away < MARK_REACH && overlapsAcross(mark, label);
  });
  if (!near) return [];
  const groups: PdfMark[][] = [];
  const row = marks.filter(({ y }) => Math.abs(y - near.y) < SAME_LINE);
  for (const mark of row.toSorted((a, b) => a.x - b.x)) {
    const previous = groups.at(-1)?.at(-1);
    if (previous && mark.x - rightOf(previous) < mark.width) groups.at(-1)?.push(mark);
    else groups.push([mark]);
  }
  return groups.find((group) => group.includes(near)) ?? [];
}
