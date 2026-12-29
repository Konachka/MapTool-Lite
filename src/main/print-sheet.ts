import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BrowserWindow } from 'electron';

/** Prints a complete HTML page, made by `renderSheetHtml`, on A4 without showing a window. */
export async function printSheetToPdf(html: string): Promise<Uint8Array> {
  // A data: address would be simpler, but Chromium limits it to 2 MB and a portrait can be larger.
  const directory = await mkdtemp(join(tmpdir(), 'maptool-lite-print-'));
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: false,
    },
  });
  try {
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const file = join(directory, 'sheet.html');
    await writeFile(file, html, 'utf8');
    await window.loadFile(file);
    return await window.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    });
  } finally {
    window.destroy();
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
}
