import type { MeasureText } from './text-layout';

export const NOTE_FONT = 'PdfNotes';

// Measuring big and scaling down avoids the rounding of small sizes.
const MEASURED_SIZE = 100;
const FONT = `${MEASURED_SIZE}px ${NOTE_FONT}`;

const context = document.createElement('canvas').getContext('2d');

export const measureNoteText: MeasureText = (line, fontSize) => {
  if (!context) return 0;
  context.font = FONT;
  // Same as in the saved file: no kerning, no ligatures.
  context.textRendering = 'optimizeSpeed';
  return (context.measureText(line).width / MEASURED_SIZE) * fontSize;
};

/** Until the font is ready the browser would measure text with a different one. */
export async function prepareNoteFont(): Promise<void> {
  await document.fonts.load(FONT, 'Aя');
}
