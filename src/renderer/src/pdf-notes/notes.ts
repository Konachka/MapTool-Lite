import { distanceToSegment, type Point, type Rect, type Size } from './geometry';
import { textHeight, textWidth, type MeasureText } from './text-layout';

interface NoteBase {
  readonly id: string;
  /** Zero-based page number. */
  readonly page: number;
  /** `#rrggbb` */
  readonly color: string;
}

/** `x` and `y` are the top left corner of the first line, in view coordinates. */
export interface TextNote extends NoteBase, Point {
  readonly kind: 'text';
  readonly text: string;
  readonly size: number;
}

export interface StrokeNote extends NoteBase {
  readonly kind: 'stroke';
  readonly points: readonly Point[];
  readonly width: number;
}

export type Note = TextNote | StrokeNote;

export type FieldValue =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'choice'; readonly values: readonly string[] }
  /** `state` is what the pressed button stands for; unset when the box was cleared. */
  | { readonly kind: 'button'; readonly state: string | undefined };

export interface FieldEdit {
  /** Finds the field in the file again: field names may repeat or be missing. */
  readonly widgetId: string;
  readonly value: FieldValue;
  /** 0 asks for an automatic size. */
  readonly fontSize: number;
  readonly color: string;
}

export interface PdfNotes {
  readonly notes: readonly Note[];
  /** By field name: all widgets of one field share a value. */
  readonly fields: ReadonlyMap<string, FieldEdit>;
}

export const NO_NOTES: PdfNotes = { notes: [], fields: new Map() };

export const addNote = (state: PdfNotes, note: Note): PdfNotes => ({
  ...state,
  notes: [...state.notes, note],
});

export function removeNote(state: PdfNotes, id: string): PdfNotes {
  const notes = state.notes.filter((note) => note.id !== id);
  return notes.length === state.notes.length ? state : { ...state, notes };
}

const updateNote = (state: PdfNotes, id: string, update: (note: Note) => Note): PdfNotes => ({
  ...state,
  notes: state.notes.map((note) => (note.id === id ? update(note) : note)),
});

/** Text that became empty takes its note away. */
export const setNoteText = (state: PdfNotes, id: string, text: string): PdfNotes =>
  text.trim() === ''
    ? removeNote(state, id)
    : updateNote(state, id, (note) => (note.kind === 'text' ? { ...note, text } : note));

export interface NoteStyle {
  readonly color: string;
  readonly size: number;
}

export const setNoteStyle = (
  state: PdfNotes,
  id: string,
  { color, size }: Partial<NoteStyle>,
): PdfNotes =>
  updateNote(state, id, (note) => ({
    ...note,
    ...(color !== undefined && { color }),
    ...(size !== undefined && note.kind === 'text' && { size }),
  }));

export function movedNote(note: Note, { x: dx, y: dy }: Point): Note {
  if (note.kind === 'text') return { ...note, x: note.x + dx, y: note.y + dy };
  return { ...note, points: note.points.map(({ x, y }) => ({ x: x + dx, y: y + dy })) };
}

export const moveNote = (state: PdfNotes, id: string, delta: Point): PdfNotes =>
  updateNote(state, id, (note) => movedNote(note, delta));

export const setField = (state: PdfNotes, name: string, edit: FieldEdit): PdfNotes => ({
  ...state,
  fields: new Map(state.fields).set(name, edit),
});

export function noteBounds(note: Note, measure: MeasureText): Rect {
  if (note.kind === 'text') {
    const { x, y, text, size } = note;
    return { x, y, width: textWidth(text, size, measure), height: textHeight(text, size) };
  }
  const xs = note.points.map(({ x }) => x);
  const ys = note.points.map(({ y }) => y);
  const half = note.width / 2;
  const left = xs.reduce((a, b) => Math.min(a, b), Infinity) - half;
  const top = ys.reduce((a, b) => Math.min(a, b), Infinity) - half;
  const right = xs.reduce((a, b) => Math.max(a, b), -Infinity) + half;
  const bottom = ys.reduce((a, b) => Math.max(a, b), -Infinity) + half;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Shortens a move so that at least this much of the note stays on the page and can be grabbed. */
const KEPT_ON_PAGE = 8;

export function clampMove(bounds: Rect, delta: Point, page: Size): Point {
  const clamp = (start: number, length: number, shift: number, limit: number): number =>
    Math.min(limit - KEPT_ON_PAGE - start, Math.max(KEPT_ON_PAGE - length - start, shift));
  return {
    x: clamp(bounds.x, bounds.width, delta.x, page.width),
    y: clamp(bounds.y, bounds.height, delta.y, page.height),
  };
}

function isHit(note: Note, point: Point, reach: number, measure: MeasureText): boolean {
  if (note.kind === 'text') {
    const { x, y, width, height } = noteBounds(note, measure);
    return (
      point.x >= x - reach &&
      point.x <= x + width + reach &&
      point.y >= y - reach &&
      point.y <= y + height + reach
    );
  }
  return note.points.some(
    (to, index) =>
      distanceToSegment(point, note.points[index - 1] ?? to, to) <= note.width / 2 + reach,
  );
}

/** The topmost of the given notes within `reach` of the point. */
export const noteAt = (
  notes: readonly Note[],
  point: Point,
  reach: number,
  measure: MeasureText,
): Note | undefined => notes.findLast((note) => isHit(note, point, reach, measure));
