import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import sharp from 'sharp';

const run = promisify(execFile);

export interface Picture {
  readonly width: number;
  readonly height: number;
  /** RGBA */
  readonly pixels: Uint8Array | Uint8ClampedArray;
}

/** Opens a PDF with pdf.js, closes it whatever happens. */
export async function withPdf<T>(
  data: Uint8Array,
  use: (pdf: PDFDocumentProxy) => Promise<T>,
): Promise<T> {
  const task = getDocument({
    data: data.slice(),
    standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/',
    verbosity: 0,
  });
  try {
    return await use(await task.promise);
  } finally {
    await task.destroy();
  }
}

/** The first page as pdf.js shows it, one pixel per point. */
export const renderWithPdfJs = (data: Uint8Array): Promise<Picture> =>
  withPdf(data, async (pdf) => {
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const { width, height } = viewport;
    // pdf.js types its canvas factory as a bare object; in Node it makes an off-screen canvas.
    const factory = pdf.canvasFactory as {
      create: (
        width: number,
        height: number,
      ) => { readonly canvas: HTMLCanvasElement; readonly context: CanvasRenderingContext2D };
    };
    const { canvas, context } = factory.create(width, height);
    await page.render({ canvas, viewport }).promise;
    return { width, height, pixels: context.getImageData(0, 0, width, height).data };
  });

async function withFile<T>(data: Uint8Array, use: (path: string) => Promise<T>): Promise<T> {
  const directory = await mkdtemp(join(tmpdir(), 'maptool-lite-pdf-'));
  try {
    const path = join(directory, 'file.pdf');
    await writeFile(path, data);
    return await use(path);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** Poppler is a second opinion where it is installed; the Windows build machine has none. */
export async function hasPoppler(): Promise<boolean> {
  try {
    await run('pdftoppm', ['-v']);
    return true;
  } catch {
    return false;
  }
}

export const renderWithPoppler = (data: Uint8Array): Promise<Picture> =>
  withFile(data, async (path) => {
    await run('pdftoppm', ['-cropbox', '-r', '72', '-singlefile', '-png', path, path]);
    const { data: pixels, info } = await sharp(await readFile(`${path}.png`))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, pixels };
  });

export const textWithPoppler = (data: Uint8Array): Promise<string> =>
  withFile(data, async (path) => (await run('pdftotext', ['-layout', path, '-'])).stdout);

/** Smallest box around the pixels where the given colour channel stands out. */
export function inkBox(
  { width, height, pixels }: Picture,
  channel: 'red' | 'blue',
): { left: number; top: number; right: number; bottom: number } {
  const [ink, other] = channel === 'red' ? [0, 2] : [2, 0];
  const CONTRAST = 100;
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const start = (y * width + x) * 4;
      const difference = (pixels[start + ink] ?? 0) - (pixels[start + other] ?? 0);
      if (difference < CONTRAST) continue;
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x + 1);
      box.top = Math.min(box.top, y);
      box.bottom = Math.max(box.bottom, y + 1);
    }
  }
  return box;
}
