import {
  AnnotationMode,
  getDocument,
  GlobalWorkerOptions,
  InvalidPDFException,
  OPS,
  PasswordException,
  type PDFPageProxy,
} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { z } from 'zod';
import { PdfNotesError } from './errors';
import { readWidgets, type FormWidget } from './form-widgets';
import { toRotation, type PageGeometry } from './geometry';
import { BundledDataFactory } from './pdf-assets';

GlobalWorkerOptions.workerSrc = workerUrl;

export interface OpenedPage {
  readonly geometry: PageGeometry;
  /** Size of one PDF unit in points; large drawings use more than 1. */
  readonly userUnit: number;
  /** `scale` is in screen pixels per point. */
  readonly render: (canvas: HTMLCanvasElement, scale: number) => RenderJob;
  readonly readWidgets: () => Promise<readonly FormWidget[]>;
}

export interface RenderJob {
  /** Resolves to false when the job was cancelled. */
  readonly done: Promise<boolean>;
  readonly cancel: () => void;
}

export interface OpenedPdf {
  readonly id: string;
  readonly pages: readonly OpenedPage[];
  /** The author forbade changes, so the file can only be read. */
  readonly locked: boolean;
  readonly close: () => Promise<void>;
}

const infoSchema = z.object({ EncryptFilterName: z.string().nullish() });

/** Larger canvases are refused by the browser and would take hundreds of megabytes. */
const MAX_CANVAS_PIXELS = 24_000_000;

/** Position of the picture's name ("checked" or "unchecked") in the `beginAnnotation` operator. */
const CANVAS_NAME_ARGUMENT = 5;

interface OperatorList {
  readonly fnArray: readonly number[];
  readonly argsArray: readonly unknown[];
}

/**
 * Leaves out check boxes and radio buttons, which are shown as real controls: pdf.js offers their
 * pressed and released pictures together. Operators come in order, so a flag is enough.
 */
function withoutButtons(): (index: number, list: OperatorList) => boolean {
  let skipping = false;
  return (index, { fnArray, argsArray }) => {
    const operator = fnArray[index];
    const args = argsArray[index];
    if (operator === OPS.beginAnnotation) {
      skipping = Array.isArray(args) && typeof args[CANVAS_NAME_ARGUMENT] === 'string';
    }
    const draws = !skipping;
    if (operator === OPS.endAnnotation) skipping = false;
    return draws;
  };
}

function render(page: PDFPageProxy, canvas: HTMLCanvasElement, scale: number): RenderJob {
  const wanted = page.getViewport({ scale });
  const shrink = Math.min(1, Math.sqrt(MAX_CANVAS_PIXELS / (wanted.width * wanted.height)));
  const viewport = page.getViewport({ scale: scale * shrink });
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const task = page.render({
    canvas,
    viewport,
    annotationMode: AnnotationMode.ENABLE_FORMS,
    operationsFilter: withoutButtons(),
  });
  let cancelled = false;
  const finish = async (): Promise<boolean> => {
    try {
      await task.promise;
      return true;
    } catch (error) {
      if (cancelled) return false;
      throw error;
    }
  };
  return {
    done: finish(),
    cancel: () => {
      cancelled = true;
      task.cancel();
    },
  };
}

function toOpenedPage(page: PDFPageProxy): OpenedPage {
  const [left = 0, bottom = 0, right = 0, top = 0] = page.view;
  const geometry = { left, bottom, right, top, rotation: toRotation(page.rotate) };
  return {
    geometry,
    userUnit: page.userUnit,
    render: (canvas, scale) => render(page, canvas, scale),
    readWidgets: async () => readWidgets(await page.getAnnotations(), geometry),
  };
}

function toOpenError(error: unknown): PdfNotesError {
  if (error instanceof PasswordException)
    return new PdfNotesError('password', '', { cause: error });
  const code = error instanceof InvalidPDFException ? 'damaged' : 'unreadable';
  return new PdfNotesError(code, '', { cause: error });
}

export async function openPdf(data: Uint8Array): Promise<OpenedPdf> {
  const task = getDocument({
    // pdf.js takes the buffer away from its caller.
    data: data.slice(),
    // Generated code is forbidden in our window; this version of pdf.js has none to switch off,
    // and its PostScript compiler falls back to interpreting.
    BinaryDataFactory: BundledDataFactory,
    useWorkerFetch: false,
    disableWorkerRendering: true,
  });
  try {
    const document = await task.promise;
    const numbers = Array.from({ length: document.numPages }, (_, index) => index + 1);
    const [pages, metadata] = await Promise.all([
      Promise.all(numbers.map((number) => document.getPage(number))),
      document.getMetadata(),
    ]);
    const info = infoSchema.safeParse(metadata.info);
    return {
      id: task.docId,
      pages: pages.map(toOpenedPage),
      locked: info.success && Boolean(info.data.EncryptFilterName),
      close: () => task.destroy(),
    };
  } catch (error) {
    await task.destroy();
    throw toOpenError(error);
  }
}
