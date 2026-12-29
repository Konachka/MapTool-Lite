import { getDocument, GlobalWorkerOptions, OPS } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { SheetImportError } from '@shared/rules/import-lss';
import type { PdfPageText } from '@shared/rules/pdf-page';
import { PDF_OPTIONS } from './pdf-options';
import { readPages } from './read-pages';

GlobalWorkerOptions.workerSrc = workerUrl;

/** A character sheet has four pages; a book opened by mistake must not keep the window busy. */
const MAX_PAGES = 20;

/** Throws SheetImportError when the file is not a readable PDF of a sensible size. */
export async function readPdfPages(data: ArrayBuffer): Promise<readonly PdfPageText[]> {
  // pdf.js takes the buffer away to its worker, so it gets a copy.
  const loading = getDocument({ ...PDF_OPTIONS, data: new Uint8Array(data.slice(0)) });
  try {
    const document = await loading.promise;
    if (document.numPages > MAX_PAGES) throw new SheetImportError('The PDF has too many pages');
    return await readPages(document, OPS);
  } catch (error) {
    if (error instanceof SheetImportError) throw error;
    throw new SheetImportError('The file is not a readable PDF', { cause: error });
  } finally {
    await loading.destroy();
  }
}
