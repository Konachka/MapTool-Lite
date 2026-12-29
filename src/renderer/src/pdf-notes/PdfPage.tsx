import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Translate } from '../App';
import type { TextDraft, Tool } from './editor-types';
import { FormLayer } from './FormLayer';
import { viewSize, type Point } from './geometry';
import { measureNoteText } from './measure-text';
import { NoteLayer } from './NoteLayer';
import { noteAt, type FieldEdit, type Note, type PdfNotes, type TextNote } from './notes';
import type { OpenedPage } from './open-pdf';
import { PageCanvas } from './PageCanvas';
import { TextEditor } from './TextEditor';

/** Pages are drawn a little before they scroll into view. */
const DRAW_AHEAD = '50% 0%';

export interface PageActions {
  readonly select: (id: string | undefined) => void;
  readonly move: (id: string, delta: Point) => void;
  readonly erase: (id: string) => void;
  readonly draw: (page: number, points: readonly Point[]) => void;
  readonly startText: (page: number, point: Point) => void;
  readonly editText: (note: TextNote) => void;
  readonly finishText: (text: string) => void;
  readonly fill: (name: string, edit: FieldEdit) => void;
}

interface PdfPageProps {
  readonly t: Translate;
  readonly index: number;
  readonly page: OpenedPage;
  /** Screen pixels per point. */
  readonly zoom: number;
  readonly scroller: HTMLElement | null;
  readonly locked: boolean;
  readonly tool: Tool;
  readonly content: PdfNotes;
  readonly selectedId: string | undefined;
  readonly draft: TextDraft | undefined;
  readonly pencil: { readonly color: string; readonly width: number };
  readonly actions: PageActions;
}

export function PdfPage({
  t,
  index,
  page,
  zoom,
  scroller,
  locked,
  tool,
  content,
  selectedId,
  draft,
  pencil,
  actions,
}: PdfPageProps): ReactElement {
  const frame = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  const wasTyping = useRef(false);
  const { geometry, userUnit } = page;
  const scale = zoom * userUnit;
  const { width, height } = viewSize(geometry);
  const ownDraft = draft?.page === index ? draft : undefined;

  useEffect(() => {
    if (!frame.current || !scroller) return;
    const observer = new IntersectionObserver(
      (entries) => {
        setNear(entries.at(-1)?.isIntersecting ?? false);
      },
      { root: scroller, rootMargin: DRAW_AHEAD },
    );
    observer.observe(frame.current);
    return () => {
      observer.disconnect();
    };
  }, [scroller]);

  const notes = content.notes.filter((note) => note.page === index);

  const placeText = (point: Point): void => {
    // This click only closed the previous editor.
    if (wasTyping.current) return;
    const texts = notes.filter((note): note is TextNote => note.kind === 'text');
    const hit = noteAt(texts, point, 0, measureNoteText);
    if (hit?.kind === 'text') actions.editText(hit);
    else actions.startText(index, point);
  };

  const editNote = (note: Note): void => {
    if (note.kind === 'text') actions.editText(note);
  };

  return (
    <section
      ref={frame}
      className="pdf-notes-page"
      aria-label={t('pdf.page', { number: String(index + 1) })}
      style={{ width: width * scale, height: height * scale }}
      onPointerDown={(event) => {
        wasTyping.current = draft !== undefined;
        const { target } = event;
        const onNote = target instanceof Element && target.closest('.pdf-notes-note');
        if (tool === 'select' && !onNote) actions.select(undefined);
      }}
    >
      {/* A page being typed on stays alive when scrolled away: the text is not saved yet. */}
      {(near || ownDraft) && (
        <>
          <PageCanvas t={t} page={page} zoom={zoom} />
          <FormLayer
            page={page}
            scale={scale}
            fields={content.fields}
            locked={locked}
            onChange={actions.fill}
          />
          <NoteLayer
            t={t}
            geometry={geometry}
            scale={scale}
            tool={tool}
            notes={notes}
            selectedId={selectedId}
            editedId={ownDraft?.noteId}
            pencil={pencil}
            onSelect={actions.select}
            onEdit={editNote}
            onMove={actions.move}
            onErase={actions.erase}
            onStroke={(points) => {
              actions.draw(index, points);
            }}
            onText={placeText}
          />
          {ownDraft && (
            <TextEditor t={t} draft={ownDraft} scale={scale} onDone={actions.finishText} />
          )}
        </>
      )}
    </section>
  );
}
