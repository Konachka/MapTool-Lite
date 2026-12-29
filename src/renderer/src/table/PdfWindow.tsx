import { lazy, Suspense, useState, type ReactElement } from 'react';
import type { Translate } from '../App';
import { Modal } from '../ui';

export interface OpenPdf {
  readonly name: string;
  readonly data: Uint8Array;
}

interface PdfWindowProps {
  readonly t: Translate;
  readonly pdf: OpenPdf;
  readonly onClose: () => void;
}

const PDF_SUFFIX = '.pdf';

// Loaded on demand: the PDF viewer is larger than the rest of the window together.
const PdfDocumentView = lazy(async () => {
  const { PdfDocumentView: component } = await import('../pdf-notes/PdfDocumentView');
  return { default: component };
});

const nameWithoutSuffix = (name: string): string =>
  name.toLowerCase().endsWith(PDF_SUFFIX) ? name.slice(0, -PDF_SUFFIX.length) : name;

export function PdfWindow({ t, pdf, onClose }: PdfWindowProps): ReactElement {
  const save = async (data: Uint8Array): Promise<void> => {
    // A copy, because the bytes may be a part of a larger buffer that must not be sent whole.
    await window.maptool.savePdf(new Uint8Array(data).buffer, nameWithoutSuffix(pdf.name));
  };
  const [unsaved, setUnsaved] = useState(false);
  const [asking, setAsking] = useState(false);
  return (
    <Modal
      title={t('pdf.title')}
      closeLabel={t('common.close')}
      className="pdf-window"
      onClose={() => {
        if (unsaved) setAsking(true);
        else onClose();
      }}
    >
      {asking && (
        <div className="confirm row" role="alertdialog" aria-label={t('pdfWindow.unsaved')}>
          <p className="grow">{t('pdfWindow.unsaved')}</p>
          <button type="button" className="danger" onClick={onClose}>
            {t('pdfWindow.discard')}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => {
              setAsking(false);
            }}
          >
            {t('common.cancel')}
          </button>
        </div>
      )}
      <Suspense fallback={<p role="status">{t('common.loading')}</p>}>
        <PdfDocumentView
          t={t}
          fileName={pdf.name}
          data={pdf.data}
          onSave={save}
          onUnsavedChange={setUnsaved}
        />
      </Suspense>
    </Modal>
  );
}
