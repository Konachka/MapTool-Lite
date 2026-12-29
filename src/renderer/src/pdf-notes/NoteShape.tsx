import type { KeyboardEvent, PointerEvent, ReactElement } from 'react';
import type { Translate } from '../App';
import { measureNoteText } from './measure-text';
import { noteBounds, type Note, type StrokeNote } from './notes';
import { baselineOf, linesOf } from './text-layout';

const SELECTION_MARGIN = 3;

/** One point drawn as a line to itself: with round caps that is a dot. */
export const strokePath = ({ points }: Pick<StrokeNote, 'points'>): string =>
  points.length === 0
    ? ''
    : `M${[...points, ...points.slice(-1)].map(({ x, y }) => `${x} ${y}`).join('L')}`;

function NoteBody({ note }: { readonly note: Note }): ReactElement {
  if (note.kind === 'stroke') {
    return <path d={strokePath(note)} stroke={note.color} strokeWidth={note.width} />;
  }
  return (
    <text fill={note.color} fontSize={note.size}>
      {linesOf(note.text).map((line, index) => (
        <tspan key={index} x={note.x} y={note.y + baselineOf(index, note.size)}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

interface NoteShapeProps {
  readonly t: Translate;
  readonly note: Note;
  readonly selected: boolean;
  readonly focusable: boolean;
  readonly onSelect: () => void;
  readonly onEdit: () => void;
  readonly onPointerDown: (event: PointerEvent<SVGGElement>) => void;
}

export function NoteShape({
  t,
  note,
  selected,
  focusable,
  onSelect,
  onEdit,
  onPointerDown,
}: NoteShapeProps): ReactElement {
  const { x, y, width, height } = noteBounds(note, measureNoteText);
  const label =
    note.kind === 'text' ? t('pdf.note.text', { text: note.text }) : t('pdf.note.stroke');
  return (
    <g
      className="pdf-notes-note"
      role="button"
      aria-label={label}
      tabIndex={focusable ? 0 : -1}
      onFocus={onSelect}
      onDoubleClick={onEdit}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== 'Enter') return;
        // Otherwise the same key press would also type a new line into the field it opens.
        event.preventDefault();
        onEdit();
      }}
      onPointerDown={onPointerDown}
    >
      <NoteBody note={note} />
      <rect
        className="pdf-notes-note-frame"
        data-selected={selected}
        x={x - SELECTION_MARGIN}
        y={y - SELECTION_MARGIN}
        width={width + 2 * SELECTION_MARGIN}
        height={height + 2 * SELECTION_MARGIN}
      />
    </g>
  );
}
