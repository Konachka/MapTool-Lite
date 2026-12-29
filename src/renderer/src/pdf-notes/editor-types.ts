import type { Point } from './geometry';
import type { NoteStyle } from './notes';

export type Tool = 'select' | 'text' | 'pencil' | 'eraser';

/** Text being typed; `noteId` is unset while the note does not exist yet. */
export interface TextDraft extends Point, NoteStyle {
  readonly page: number;
  readonly noteId: string | undefined;
  readonly text: string;
}
