import { useRef, useState, type MouseEvent, type PointerEvent, type ReactElement } from 'react';
import type { Translate } from '../App';
import type { Tool } from './editor-types';
import { screenToView, viewSize, type PageGeometry, type Point } from './geometry';
import { measureNoteText } from './measure-text';
import { NoteShape, strokePath } from './NoteShape';
import { clampMove, movedNote, noteAt, noteBounds, type Note } from './notes';

const MAIN_BUTTON = 0;
const MAIN_BUTTON_HELD = 1;
/** Distances below are in screen pixels. */
const ERASER_REACH = 5;
const MIN_STROKE_STEP = 1.5;
const MIN_DRAG = 3;

interface Drag {
  readonly id: string;
  readonly start: Point;
  readonly delta: Point;
}

interface NoteLayerProps {
  readonly t: Translate;
  readonly geometry: PageGeometry;
  readonly scale: number;
  readonly tool: Tool;
  readonly notes: readonly Note[];
  readonly selectedId: string | undefined;
  /** Its text is in the editor now and must not be shown twice. */
  readonly editedId: string | undefined;
  readonly pencil: { readonly color: string; readonly width: number };
  readonly onSelect: (id: string) => void;
  readonly onEdit: (note: Note) => void;
  readonly onMove: (id: string, delta: Point) => void;
  readonly onErase: (id: string) => void;
  readonly onStroke: (points: readonly Point[]) => void;
  /** A click with the text tool. */
  readonly onText: (point: Point) => void;
}

export function NoteLayer({
  t,
  geometry,
  scale,
  tool,
  notes,
  selectedId,
  editedId,
  pencil,
  onSelect,
  onEdit,
  onMove,
  onErase,
  onStroke,
  onText,
}: NoteLayerProps): ReactElement {
  const layer = useRef<SVGSVGElement>(null);
  // The final event may come before React has shown the last movement, so gestures live in refs
  // and the states below only draw them.
  const stroke = useRef<readonly Point[]>([]);
  const [shownStroke, setShownStroke] = useState<readonly Point[]>([]);
  const drag = useRef<Drag>(undefined);
  const [shownDrag, setShownDrag] = useState<Drag>();
  const size = viewSize(geometry);

  const pointOf = (event: MouseEvent): Point => {
    const box = layer.current?.getBoundingClientRect();
    if (!box) return { x: 0, y: 0 };
    return screenToView(geometry, box, { x: event.clientX, y: event.clientY });
  };

  const eraseAt = (event: PointerEvent): void => {
    const hit = noteAt(notes, pointOf(event), ERASER_REACH / scale, measureNoteText);
    if (hit) onErase(hit.id);
  };

  const start = (event: PointerEvent<SVGSVGElement>): void => {
    if (event.button !== MAIN_BUTTON) return;
    if (tool === 'eraser') eraseAt(event);
    if (tool !== 'pencil') return;
    event.currentTarget.setPointerCapture(event.pointerId);
    stroke.current = [pointOf(event)];
    setShownStroke(stroke.current);
  };

  const startDrag = (event: PointerEvent<SVGGElement>, note: Note): void => {
    if (tool !== 'select' || event.button !== MAIN_BUTTON) return;
    onSelect(note.id);
    // Captured by the note, not the layer: a double click must still reach it.
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: note.id, start: pointOf(event), delta: { x: 0, y: 0 } };
  };

  const move = (event: PointerEvent): void => {
    if (tool === 'eraser' && event.buttons === MAIN_BUTTON_HELD) eraseAt(event);
    const point = pointOf(event);
    const last = stroke.current.at(-1);
    if (last && Math.hypot(point.x - last.x, point.y - last.y) * scale >= MIN_STROKE_STEP) {
      stroke.current = [...stroke.current, point];
      setShownStroke(stroke.current);
    }
    const dragged = drag.current;
    const note = notes.find(({ id }) => id === dragged?.id);
    if (!dragged || !note) return;
    const wanted = { x: point.x - dragged.start.x, y: point.y - dragged.start.y };
    // A click with a slightly shaking hand is not a move.
    if (!shownDrag && Math.hypot(wanted.x, wanted.y) * scale < MIN_DRAG) return;
    const delta = clampMove(noteBounds(note, measureNoteText), wanted, size);
    drag.current = { ...dragged, delta };
    setShownDrag(drag.current);
  };

  const stop = (): void => {
    stroke.current = [];
    setShownStroke([]);
    drag.current = undefined;
    setShownDrag(undefined);
  };

  const finish = (): void => {
    if (stroke.current.length > 0) onStroke(stroke.current);
    if (drag.current && (drag.current.delta.x !== 0 || drag.current.delta.y !== 0)) {
      onMove(drag.current.id, drag.current.delta);
    }
    stop();
  };

  return (
    <svg
      ref={layer}
      className="pdf-notes-layer"
      data-tool={tool}
      viewBox={`0 0 ${size.width} ${size.height}`}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={stop}
      onClick={(event) => {
        if (tool === 'text') onText(pointOf(event));
      }}
    >
      {notes
        .filter(({ id }) => id !== editedId)
        .map((note) => (
          <NoteShape
            key={note.id}
            t={t}
            note={shownDrag?.id === note.id ? movedNote(note, shownDrag.delta) : note}
            selected={note.id === selectedId}
            focusable={tool === 'select'}
            onSelect={() => {
              onSelect(note.id);
            }}
            onEdit={() => {
              if (tool === 'select') onEdit(note);
            }}
            onPointerDown={(event) => {
              startDrag(event, note);
            }}
          />
        ))}
      {shownStroke.length > 0 && (
        <path
          d={strokePath({ points: shownStroke })}
          stroke={pencil.color}
          strokeWidth={pencil.width}
        />
      )}
    </svg>
  );
}
