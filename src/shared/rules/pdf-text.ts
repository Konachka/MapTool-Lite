import { rightOf, toLines, type PdfLine, type PdfTextItem } from './pdf-page';

/** Left and right limits of a column of text. */
export interface TextColumn {
  readonly left: number;
  readonly right: number;
}

export interface FlowText {
  /** Paragraphs end with a line break; **double asterisks** mark bold. */
  readonly text: string;
  /** The last line is so low that there may have been more. */
  readonly full: boolean;
}

interface Run {
  readonly text: string;
  readonly bold: boolean;
}

/** Distance between lines, in font sizes. */
const LINE_PITCH = 1.25;
const MAX_BLANK_LINES = 2;
/** Text can be cut after an empty line, so room for one more line does not prove it is complete. */
const FREE_LINES = 2.5;
/** How far, in font sizes, the estimated width of a word may be off. */
const WIDTH_ERROR = 1;
/** A word that takes most of a line wraps after anything, so its line break tells nothing. */
const LONG_WORD = 0.5;
const SPACE_WIDTH = 0.26;
/** Pieces of a line closer than this, in font sizes, have no space between them. */
const NO_SPACE = 0.15;

const lastItem = (line: PdfLine): PdfTextItem | undefined => line.items.at(-1);

const characterWidth = ({ text, width }: PdfTextItem): number => width / Math.max(text.length, 1);

const lineRuns = (line: PdfLine): readonly Run[] =>
  line.items.map((item, index) => {
    const previous = line.items[index - 1];
    const apart = previous && item.x - rightOf(previous) > item.height * NO_SPACE;
    return { text: `${apart ? ' ' : ''}${item.text}`, bold: item.bold };
  });

const joinedText = (line: PdfLine): string => line.items.map(({ text }) => text).join('');

const isOneWord = (line: PdfLine): boolean => !joinedText(line).trim().includes(' ');

/** Not even one more letter fits. */
function isFull(line: PdfLine, right: number): boolean {
  const last = lastItem(line);
  return last !== undefined && rightOf(last) + characterWidth(last) > right;
}

/** Whether the browser moved `next` to a new line only because it did not fit. */
function continues(line: PdfLine, next: PdfLine, { left, right }: TextColumn): boolean {
  const last = lastItem(line);
  const [first] = next.items;
  if (!last || !first) return false;
  const [word = ''] = first.text.trimStart().split(' ');
  const needed = word.length * characterWidth(first) + first.height * SPACE_WIDTH;
  const isBroken = isOneWord(line) && isFull(line, right);
  if (!isBroken && needed > (right - left) * LONG_WORD) return false;
  return rightOf(last) + needed > right - first.height * WIDTH_ERROR;
}

/** What the line break replaced: nothing inside a long word or after a hyphen, else a space. */
function joint(line: PdfLine, right: number): string {
  const text = joinedText(line);
  const isBroken = isOneWord(line) && isFull(line, right);
  const isHyphenated = text.endsWith('-') && !text.endsWith(' -');
  return isBroken || isHyphenated ? '' : ' ';
}

function formatRuns(runs: readonly Run[]): string {
  const merged: Run[] = [];
  for (const run of runs) {
    const previous = merged.at(-1);
    if (previous && (previous.bold === run.bold || !run.text.trim())) {
      merged[merged.length - 1] = { text: previous.text + run.text, bold: previous.bold };
    } else merged.push(run);
  }
  return merged
    .map(({ text, bold }) => {
      const trimmed = text.trim();
      return bold && trimmed ? text.replace(trimmed, () => `**${trimmed}**`) : text;
    })
    .join('')
    .trim();
}

/** Puts printed lines back together into paragraphs. The text goes on from column to column. */
export function flowText(
  items: readonly PdfTextItem[],
  columns: readonly TextColumn[],
  bottom: number,
): FlowText {
  const printed = columns.map((column) => {
    const inside = items.filter((item) => {
      const center = item.x + item.width / 2;
      return center >= column.left && center <= column.right;
    });
    return { column, lines: toLines(inside) };
  });
  const top = Math.min(...printed.flatMap(({ lines }) => lines.map(({ y }) => y)));

  const paragraphs: string[] = [];
  let runs: readonly Run[] = [];
  let previous: { readonly line: PdfLine; readonly column: TextColumn } | undefined;
  const finish = (): void => {
    if (runs.length > 0) paragraphs.push(formatRuns(runs));
    runs = [];
  };

  for (const { column, lines } of printed) {
    // An empty line at the top of a column is the gap between paragraphs that the break fell into.
    let above: number | undefined;
    for (const line of lines) {
      const pitch = (line.items[0]?.height ?? 0) * LINE_PITCH;
      const skipped = Math.round((line.y - (above ?? top - pitch)) / pitch) - 1;
      const joined =
        previous && skipped <= 0 && continues(previous.line, line, previous.column)
          ? joint(previous.line, previous.column.right)
          : undefined;
      if (joined === undefined) {
        finish();
        const blank = Math.max(0, Math.min(skipped, MAX_BLANK_LINES));
        paragraphs.push(...Array.from({ length: blank }, () => ''));
      } else runs = [...runs, { text: joined, bold: runs.at(-1)?.bold ?? false }];
      runs = [...runs, ...lineRuns(line)];
      previous = { line, column };
      above = line.y;
    }
  }
  finish();

  const last = printed.at(-1)?.lines.at(-1);
  const size = last?.items[0]?.height ?? 0;
  return {
    text: paragraphs.join('\n').trim(),
    full: last !== undefined && bottom - last.y < size * LINE_PITCH * FREE_LINES,
  };
}
