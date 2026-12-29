export interface TextRun {
  readonly text: string;
  readonly bold: boolean;
}

const MARK = '**';

/**
 * Splits one line at its **bold** marks. A mark without a pair stays visible as typed, so a stray
 * one cannot swallow text; that is also why marks never pair up across lines.
 */
export function splitBold(line: string): readonly TextRun[] {
  const parts = line.split(MARK);
  // Bold parts sit at odd places, and the last one is only closed when the number of parts is odd.
  const unclosed = parts.length % 2 === 0;
  return parts
    .map((text, index): TextRun => {
      const bold = index % 2 === 1;
      if (bold && unclosed && index === parts.length - 1) return { text: MARK + text, bold: false };
      return bold && !text ? { text: MARK + MARK, bold: false } : { text, bold };
    })
    .filter(({ text }) => text);
}
