/** Width of a line set in the note font at the given size. */
export type MeasureText = (line: string, fontSize: number) => number;

// Taken from the hhea table of DejaVu Sans Condensed; they place the baseline identically
// on screen and in the saved file.
const ASCENT = 1901 / 2048;
const DESCENT = 483 / 2048;

export const LINE_HEIGHT = 1.2;

/** From the top of a line to its baseline, as a share of the font size (the CSS line box rule). */
const BASELINE = (LINE_HEIGHT - ASCENT - DESCENT) / 2 + ASCENT;

const TAB = '    ';

export const linesOf = (text: string): readonly string[] => text.split('\n');

/** Composes letters such as «й» pasted in two parts: the font would draw the parts separately. */
export const normalizeText = (text: string): string =>
  text.replaceAll('\r\n', '\n').replaceAll('\r', '\n').replaceAll('\t', TAB).normalize('NFC');

export const baselineOf = (lineIndex: number, fontSize: number): number =>
  (lineIndex * LINE_HEIGHT + BASELINE) * fontSize;

export const textHeight = (text: string, fontSize: number): number =>
  linesOf(text).length * LINE_HEIGHT * fontSize;

export const textWidth = (text: string, fontSize: number, measure: MeasureText): number =>
  Math.max(...linesOf(text).map((line) => measure(line, fontSize)));

const MIN_AUTO_SIZE = 4;
const MAX_MULTILINE_AUTO_SIZE = 12;
/** Room pdf-lib keeps around the text of a field on every side: 1 pt and a thin border. */
const FIELD_PADDING = 2;
/** pdf-lib spaces the lines of a field by 1.2 of the full glyph height, not of the font size. */
const FIELD_LINE_HEIGHT = (ASCENT + DESCENT) * 1.2;
const SIZE_STEP = 0.5;

function wrappedLineCount(
  line: string,
  fontSize: number,
  width: number,
  measure: MeasureText,
): number {
  const space = measure(' ', fontSize);
  let count = 1;
  let used = 0;
  for (const word of line.split(' ')) {
    const wordWidth = measure(word, fontSize);
    if (used > 0 && used + wordWidth > width) {
      count += 1;
      used = 0;
    }
    used += wordWidth + space;
  }
  return count;
}

export interface FieldText {
  readonly text: string;
  readonly width: number;
  readonly height: number;
  readonly multiline: boolean;
}

/** Font size for a form field that asks to choose it automatically: the largest that fits. */
export function autoFontSize(
  { text, width, height, multiline }: FieldText,
  measure: MeasureText,
): number {
  const innerWidth = width - 2 * FIELD_PADDING;
  const innerHeight = height - 2 * FIELD_PADDING;
  const fits = (size: number): boolean => {
    const lines = multiline
      ? linesOf(text).reduce(
          (total, line) => total + wrappedLineCount(line, size, innerWidth, measure),
          0,
        )
      : 1;
    const fitsWidth = multiline || measure(text, size) <= innerWidth;
    return fitsWidth && lines * FIELD_LINE_HEIGHT * size <= innerHeight;
  };
  const tallest = Math.floor(innerHeight / FIELD_LINE_HEIGHT / SIZE_STEP) * SIZE_STEP;
  let size = multiline ? Math.min(MAX_MULTILINE_AUTO_SIZE, tallest) : tallest;
  while (size > MIN_AUTO_SIZE && !fits(size)) size -= SIZE_STEP;
  return Math.max(MIN_AUTO_SIZE, size);
}
