import { useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import type { Translate } from '../App';
import type { TextDraft, Tool } from './editor-types';
import { toPdfNotesError } from './errors';
import { viewSize } from './geometry';
import { commit, startHistory, undo } from './history';
import {
  addNote,
  moveNote,
  NO_NOTES,
  removeNote,
  setField,
  setNoteStyle,
  setNoteText,
  type NoteStyle,
  type PdfNotes,
} from './notes';
import type { OpenedPdf } from './open-pdf';
import { loadNoteFont } from './pdf-assets';
import { PdfPage, type PageActions } from './PdfPage';
import { PdfToolbar } from './PdfToolbar';
import { normalizeText } from './text-layout';

const PENCIL_WIDTH = 2;
const INITIAL_STYLE: NoteStyle = { color: '#1a3fb0', size: 14 };
/** Screen pixels per point at 100%. */
const ACTUAL_SIZE = 96 / 72;
const ZOOM_STEP = 1.25;
const MIN_ZOOM = ACTUAL_SIZE / 4;
const MAX_ZOOM = ACTUAL_SIZE * 4;
const PAGE_MARGIN = 16;
const PERCENT = 100;

interface Notice {
  readonly kind: 'status' | 'alert';
  readonly text: string;
}

const isTextField = (target: EventTarget | null): boolean =>
  target instanceof HTMLTextAreaElement ||
  target instanceof HTMLSelectElement ||
  (target instanceof HTMLInputElement && !['checkbox', 'radio', 'color'].includes(target.type));

interface PdfEditorProps {
  readonly t: Translate;
  readonly fileName: string;
  readonly source: Uint8Array;
  readonly pdf: OpenedPdf;
  readonly onSave: (data: Uint8Array) => Promise<void>;
  readonly onUnsavedChange: (unsaved: boolean) => void;
}

export function PdfEditor({
  t,
  fileName,
  source,
  pdf,
  onSave,
  onUnsavedChange,
}: PdfEditorProps): ReactElement {
  const { pages, locked } = pdf;
  const [history, setHistory] = useState(() => startHistory(NO_NOTES));
  const [savedContent, setSavedContent] = useState(NO_NOTES);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const [tool, setTool] = useState<Tool>('select');
  const [style, setStyle] = useState(INITIAL_STYLE);
  const [selectedId, setSelectedId] = useState<string>();
  const [draft, setDraft] = useState<TextDraft>();
  const [chosenZoom, setChosenZoom] = useState<number>();
  const unsaved = history.present !== savedContent;
  // Before the next key can arrive: a quick second Escape must already meet the warning.
  useLayoutEffect(() => {
    onUnsavedChange(unsaved);
  }, [unsaved, onUnsavedChange]);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  const content = history.present;
  const selected = content.notes.find(({ id }) => id === selectedId);
  const widest = Math.max(
    1,
    ...pages.map(({ geometry, userUnit }) => viewSize(geometry).width * userUnit),
  );
  const limitZoom = (value: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
  const zoom = chosenZoom ?? Math.max(MIN_ZOOM / 2, (availableWidth - 2 * PAGE_MARGIN) / widest);

  const change = (update: (content: PdfNotes) => PdfNotes, tag?: string): void => {
    setHistory((current) => commit(current, update(current.present), tag));
    setNotice(undefined);
  };

  const stepBack = (): void => {
    setHistory(undo);
    setNotice(undefined);
  };

  const erase = (id: string): void => {
    change((current) => removeNote(current, id));
  };

  useEffect(() => {
    if (!scroller) return;
    const observer = new ResizeObserver(() => {
      setAvailableWidth(scroller.clientWidth);
    });
    observer.observe(scroller);
    return () => {
      observer.disconnect();
    };
  }, [scroller]);

  // Keeps the same place of the document in view when the zoom changes.
  const lastZoom = useRef<number>(undefined);
  useLayoutEffect(() => {
    if (!scroller || availableWidth === 0) return;
    if (lastZoom.current !== undefined) {
      const ratio = zoom / lastZoom.current;
      const { scrollTop, scrollLeft, clientWidth } = scroller;
      scroller.scrollTo({
        top: scrollTop * ratio,
        left: (scrollLeft + clientWidth / 2) * ratio - clientWidth / 2,
      });
    }
    lastZoom.current = zoom;
  }, [scroller, zoom, availableWidth]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const { target } = event;
      // After a deletion the focus falls back to the page body.
      const isOurs =
        target === document.body || (target instanceof Node && root.current?.contains(target));
      // Text fields undo typing and delete letters by themselves.
      if (!isOurs || locked || isTextField(target)) return;
      if (event.code === 'KeyZ' && (event.ctrlKey || event.metaKey) && !event.shiftKey) {
        event.preventDefault();
        setHistory(undo);
        setNotice(undefined);
      }
      if (event.key === 'Delete' && selectedId !== undefined) {
        setHistory((current) => commit(current, removeNote(current.present, selectedId)));
        setNotice(undefined);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [locked, selectedId]);

  const finishText = (typed: string): void => {
    setDraft(undefined);
    if (!draft) return;
    const text = normalizeText(typed);
    const { noteId, page, x, y, color, size } = draft;
    if (noteId !== undefined) {
      if (text !== draft.text) change((current) => setNoteText(current, noteId, text));
      return;
    }
    if (text.trim() === '') return;
    const id = crypto.randomUUID();
    change((current) => addNote(current, { kind: 'text', id, page, x, y, text, color, size }));
    setSelectedId(id);
  };

  const actions: PageActions = {
    select: setSelectedId,
    move: (id, delta) => {
      change((current) => moveNote(current, id, delta));
    },
    erase,
    draw: (page, points) => {
      const { color } = style;
      const id = crypto.randomUUID();
      change((current) =>
        addNote(current, { kind: 'stroke', id, page, points, color, width: PENCIL_WIDTH }),
      );
    },
    startText: (page, { x, y }) => {
      setSelectedId(undefined);
      // The click marks the middle of the first line, where the text cursor will blink.
      setDraft({ page, x, y: y - style.size / 2, text: '', noteId: undefined, ...style });
    },
    editText: ({ id, page, x, y, text, color, size }) => {
      setSelectedId(id);
      setDraft({ page, x, y, text, noteId: id, color, size });
    },
    finishText,
    fill: (name, edit) => {
      change((current) => setField(current, name, edit), `field:${name}`);
    },
  };

  const changeStyle = (next: Partial<NoteStyle>): void => {
    setStyle({ ...style, ...next });
    if (!selected) return;
    const { id } = selected;
    change((current) => setNoteStyle(current, id, next), `style:${id}`);
  };

  const save = async (): Promise<void> => {
    setSaving(true);
    setNotice(undefined);
    try {
      // Loaded on demand: the writer is large, and many documents are only read.
      const [{ writePdf }, font] = await Promise.all([import('./write-pdf'), loadNoteFont()]);
      const geometries = pages.map(({ geometry }) => geometry);
      const { data, skippedFields } = await writePdf({ source, font, pages: geometries, content });
      await onSave(data);
      setSavedContent(content);
      setNotice(
        skippedFields.length > 0
          ? { kind: 'alert', text: t('pdf.savedWithout', { names: skippedFields.join(', ') }) }
          : { kind: 'status', text: t('pdf.saved') },
      );
    } catch (error) {
      console.error('Saving the PDF failed', error);
      const { code, detail } = toPdfNotesError(error, 'saveFailed');
      setNotice({ kind: 'alert', text: t(`pdf.error.${code}`, { detail }) });
    } finally {
      setSaving(false);
    }
  };

  const shownStyle = selected
    ? { color: selected.color, size: selected.kind === 'text' ? selected.size : style.size }
    : style;

  return (
    <div ref={root} className="pdf-notes">
      <PdfToolbar
        t={t}
        fileName={fileName}
        locked={locked}
        tool={tool}
        style={shownStyle}
        canUndo={history.past.length > 0}
        canSave={unsaved}
        saving={saving}
        zoomPercent={Math.round((zoom / ACTUAL_SIZE) * PERCENT)}
        fitsWidth={chosenZoom === undefined}
        onTool={(next) => {
          setTool(next);
          setSelectedId(undefined);
        }}
        onStyle={changeStyle}
        onUndo={stepBack}
        onZoom={(direction) => {
          setChosenZoom(limitZoom(zoom * ZOOM_STEP ** direction));
        }}
        onFitWidth={() => {
          setChosenZoom(undefined);
        }}
        onSave={() => void save()}
      />
      {locked && <p className="pdf-notes-notice">{t('pdf.locked')}</p>}
      {notice && (
        <p className="pdf-notes-notice" role={notice.kind}>
          {notice.text}
        </p>
      )}
      <div ref={setScroller} className="pdf-notes-scroller">
        {availableWidth > 0 &&
          pages.map((page, index) => (
            <PdfPage
              key={index}
              t={t}
              index={index}
              page={page}
              zoom={zoom}
              scroller={scroller}
              locked={locked}
              tool={tool}
              content={content}
              selectedId={selectedId}
              draft={draft}
              pencil={{ color: style.color, width: PENCIL_WIDTH }}
              actions={actions}
            />
          ))}
      </div>
    </div>
  );
}
