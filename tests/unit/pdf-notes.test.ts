import { describe, expect, test } from 'vitest';
import {
  pdfRectToView,
  pdfToView,
  screenToView,
  toRotation,
  viewSize,
  viewToPdf,
  type PageGeometry,
  type Rotation,
} from '../../src/renderer/src/pdf-notes/geometry';
import { commit, startHistory, undo } from '../../src/renderer/src/pdf-notes/history';
import {
  addNote,
  clampMove,
  moveNote,
  NO_NOTES,
  noteAt,
  removeNote,
  setField,
  setNoteStyle,
  setNoteText,
  type StrokeNote,
  type TextNote,
} from '../../src/renderer/src/pdf-notes/notes';
import { autoFontSize, normalizeText } from '../../src/renderer/src/pdf-notes/text-layout';

const page = (rotation: Rotation): PageGeometry => ({
  left: 20,
  bottom: 40,
  right: 320,
  top: 540,
  rotation,
});

const measure = (line: string, size: number): number => (line.length * size) / 2;

const text: TextNote = {
  kind: 'text',
  id: 'text',
  page: 0,
  x: 10,
  y: 20,
  text: 'Привет',
  size: 10,
  color: '#000000',
};

const stroke: StrokeNote = {
  kind: 'stroke',
  id: 'stroke',
  page: 0,
  points: [
    { x: 100, y: 100 },
    { x: 200, y: 100 },
  ],
  width: 2,
  color: '#ff0000',
};

describe('page geometry', () => {
  // The corner of the visible page that ends up at the top left once the page is turned clockwise.
  test.each([
    { rotation: 0, corner: { x: 20, y: 540 }, size: { width: 300, height: 500 } },
    { rotation: 90, corner: { x: 20, y: 40 }, size: { width: 500, height: 300 } },
    { rotation: 180, corner: { x: 320, y: 40 }, size: { width: 300, height: 500 } },
    { rotation: 270, corner: { x: 320, y: 540 }, size: { width: 500, height: 300 } },
  ] as const)('turned by $rotation starts at the right corner', ({ rotation, corner, size }) => {
    expect(viewToPdf(page(rotation), { x: 0, y: 0 })).toEqual(corner);
    expect(viewSize(page(rotation))).toEqual(size);
    const point = { x: 33, y: 44 };
    expect(pdfToView(page(rotation), viewToPdf(page(rotation), point))).toEqual(point);
  });

  test('reads any rotation a file may hold', () => {
    expect([-90, 0, 450, 720, 45].map(toRotation)).toEqual([270, 0, 90, 0, 0]);
  });

  test('converts rectangles and screen positions', () => {
    expect(pdfRectToView(page(90), [30, 60, 130, 80])).toEqual({
      x: 20,
      y: 10,
      width: 20,
      height: 100,
    });
    const box = { x: 100, y: 50, width: 600, height: 1000 };
    expect(screenToView(page(0), box, { x: 400, y: 550 })).toEqual({ x: 150, y: 250 });
  });
});

describe('notes', () => {
  const state = addNote(addNote(NO_NOTES, stroke), text);

  test('empty text removes the note, other text replaces it', () => {
    expect(setNoteText(state, 'text', ' \n').notes).toEqual([stroke]);
    expect(setNoteText(state, 'text', 'Да').notes[1]).toMatchObject({ text: 'Да' });
  });

  test('moves and restyles only the chosen note', () => {
    expect(moveNote(state, 'stroke', { x: 1, y: 2 }).notes).toEqual([
      {
        ...stroke,
        points: [
          { x: 101, y: 102 },
          { x: 201, y: 102 },
        ],
      },
      text,
    ]);
    expect(setNoteStyle(state, 'stroke', { size: 20, color: '#00ff00' }).notes[0]).toEqual({
      ...stroke,
      color: '#00ff00',
    });
    expect(setNoteStyle(state, 'text', { size: 20 }).notes[1]).toEqual({ ...text, size: 20 });
  });

  test('finds the topmost note, and a line between its points', () => {
    expect(noteAt(state.notes, { x: 150, y: 104 }, 5, measure)?.id).toBe('stroke');
    expect(noteAt(state.notes, { x: 150, y: 110 }, 5, measure)).toBeUndefined();
    expect(noteAt(state.notes, { x: 12, y: 22 }, 0, measure)?.id).toBe('text');
  });

  test('cannot be dragged off the page completely', () => {
    const bounds = { x: 10, y: 10, width: 50, height: 20 };
    const size = { width: 300, height: 500 };
    expect(clampMove(bounds, { x: -900, y: 900 }, size)).toEqual({ x: -52, y: 482 });
    expect(clampMove(bounds, { x: 5, y: -5 }, size)).toEqual({ x: 5, y: -5 });
  });
});

describe('history', () => {
  test('undoes one change at a time and joins typing into one field', () => {
    const typed = (value: string): Parameters<typeof setField>[2] => ({
      widgetId: '1R',
      value: { kind: 'text', text: value },
      fontSize: 0,
      color: '#000000',
    });
    const noted = addNote(NO_NOTES, text);
    let history = commit(startHistory(NO_NOTES), noted);
    history = commit(history, setField(history.present, 'name', typed('А')), 'field:name');
    history = commit(history, setField(history.present, 'name', typed('Ар')), 'field:name');
    history = undo(history);
    expect(history.present).toBe(noted);
    history = undo(history);
    expect(history.present).toBe(NO_NOTES);
    expect(undo(history)).toBe(history);
  });

  test('ignores changes that changed nothing', () => {
    const history = startHistory(NO_NOTES);
    expect(commit(history, removeNote(NO_NOTES, 'missing'))).toBe(history);
  });
});

describe('text', () => {
  test('composes letters and drops foreign line ends and tabs', () => {
    expect(normalizeText('Мои\u0306\r\nдом\t!')).toBe('Мой\nдом    !');
  });

  test('fits field text into its box', () => {
    const line = { text: 'x'.repeat(20), width: 104, height: 30, multiline: false };
    expect(autoFontSize(line, measure)).toBe(10);
    expect(autoFontSize({ ...line, text: 'x' }, measure)).toBe(18.5);
    expect(autoFontSize({ ...line, text: 'x', height: 300, multiline: true }, measure)).toBe(12);
    expect(autoFontSize({ ...line, height: 2 }, measure)).toBe(4);
  });
});
