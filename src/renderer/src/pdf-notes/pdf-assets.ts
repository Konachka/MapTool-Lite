import noteFontUrl from './assets/DejaVuSansCondensed.ttf?url&no-inline';

// pdf.js asks for these by file name. They must stay separate files: inlined ones become
// `data:` addresses, which the content security policy does not let us read.
const FILES: Readonly<Record<string, string>> = import.meta.glob<string>(
  [
    '../../../../node_modules/pdfjs-dist/cmaps/*.bcmap',
    // Every other standard font is replaced by a system one.
    '../../../../node_modules/pdfjs-dist/standard_fonts/{FoxitDingbats,FoxitSymbol}.pfb',
    '../../../../node_modules/pdfjs-dist/wasm/{jbig2,openjpeg}.wasm',
  ],
  { query: '?url&no-inline', import: 'default', eager: true },
);

const URLS: ReadonlyMap<string, string> = new Map(
  Object.entries(FILES).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1), url]),
);

async function load(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Cannot load ${url}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

export const loadNoteFont = (): Promise<Uint8Array> => load(noteFontUrl);

/** Hands pdf.js the character maps, fonts and decoders bundled with the application. */
export class BundledDataFactory {
  async fetch({ filename }: { readonly filename: string }): Promise<Uint8Array> {
    const url = URLS.get(filename);
    if (!url) throw new Error(`pdf.js asked for an unknown file: ${filename}`);
    return load(url);
  }
}
