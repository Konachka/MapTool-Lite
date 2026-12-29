import { useState, type ReactElement } from 'react';
import type { Translate } from '../App';
import type { TextDraft } from './editor-types';

interface TextEditorProps {
  readonly t: Translate;
  readonly draft: TextDraft;
  readonly scale: number;
  readonly onDone: (text: string) => void;
}

/** Sits exactly over the place the text will take; leaving it by any means keeps the text. */
export function TextEditor({ t, draft, scale, onDone }: TextEditorProps): ReactElement {
  const [text, setText] = useState(draft.text);
  return (
    <textarea
      className="pdf-notes-text-editor"
      aria-label={t('pdf.note.edit')}
      autoFocus
      rows={1}
      value={text}
      style={{
        left: draft.x * scale,
        top: draft.y * scale,
        fontSize: draft.size * scale,
        color: draft.color,
      }}
      onChange={(event) => {
        setText(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        // Otherwise the window around the document would close together with the text.
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.blur();
      }}
      onBlur={() => {
        onDone(text);
      }}
    />
  );
}
