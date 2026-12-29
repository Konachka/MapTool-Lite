import './pdf-notes.css';
import { useEffect, useState, type ReactElement } from 'react';
import type { Translate } from '../App';
import { toPdfNotesError, type PdfNotesError } from './errors';
import { prepareNoteFont } from './measure-text';
import { openPdf, type OpenedPdf } from './open-pdf';
import { PdfEditor } from './PdfEditor';

interface PdfDocumentViewProps {
  readonly t: Translate;
  readonly fileName: string;
  /** The original file; it is never changed. */
  readonly data: Uint8Array;
  /** Receives a new PDF with the notes in it. */
  readonly onSave: (data: Uint8Array) => Promise<void>;
  /** Tells whether closing now would lose something. */
  readonly onUnsavedChange: (unsaved: boolean) => void;
}

/** What came of opening `data`; a result for other data means the new file is still loading. */
type Result = { readonly data: Uint8Array } & (
  { readonly pdf: OpenedPdf } | { readonly error: PdfNotesError }
);

export function PdfDocumentView({
  t,
  fileName,
  data,
  onSave,
  onUnsavedChange,
}: PdfDocumentViewProps): ReactElement {
  const [result, setResult] = useState<Result>();

  useEffect(() => {
    let closed = false;
    let opened: OpenedPdf | undefined;
    const open = async (): Promise<void> => {
      try {
        [opened] = await Promise.all([openPdf(data), prepareNoteFont()]);
        if (closed) await opened.close();
        else setResult({ data, pdf: opened });
      } catch (error) {
        console.error('Opening the PDF failed', error);
        if (!closed) setResult({ data, error: toPdfNotesError(error, 'unreadable') });
      }
    };
    void open();
    return () => {
      closed = true;
      void opened?.close();
    };
  }, [data]);

  if (result?.data !== data) {
    return (
      <div className="pdf-notes">
        <p className="pdf-notes-message" role="status">
          {t('pdf.loading')}
        </p>
      </div>
    );
  }
  if ('error' in result) {
    return (
      <div className="pdf-notes">
        <p className="pdf-notes-message" role="alert">
          {t(`pdf.error.${result.error.code}`, { detail: result.error.detail })}
        </p>
      </div>
    );
  }
  const { pdf } = result;
  return (
    <PdfEditor
      key={pdf.id}
      t={t}
      fileName={fileName}
      source={data}
      pdf={pdf}
      onSave={onSave}
      onUnsavedChange={onUnsavedChange}
    />
  );
}
