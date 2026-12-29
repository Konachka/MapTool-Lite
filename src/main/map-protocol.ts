import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { protocol } from 'electron';
import { MAP_HOST, MAP_SCHEME, THUMBNAIL_FILE, TILES_DIRECTORY } from '@shared/maps';
import { FileErrorCode, hasErrorCode } from './errors';

const HttpStatus = { Ok: 200, NotFound: 404 } as const;
const HEADERS = { 'content-type': 'image/webp', 'access-control-allow-origin': '*' } as const;

// "/<map id>/<thumbnail or tile>" and nothing else, so a request can never leave the library.
// With id = 64 hex digits: matches "/<id>/tiles_files/12/3_4.webp" → (id, "tiles_files/12/3_4.webp"); rejects "/<id>/map.json" and "/../settings.json".
// https://regex101.com/?flavor=javascript&regex=%5E%5C%2F%28%5B0-9a-f%5D%7B64%7D%29%5C%2F%28thumbnail%5C.webp%7Ctiles_files%5C%2F%5Cd%7B1%2C2%7D%5C%2F%5Cd%7B1%2C3%7D_%5Cd%7B1%2C3%7D%5C.webp%29%24&flags=gm&testString=%2F0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef%2Ftiles_files%2F12%2F3_4.webp%0A%2F0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef%2Fmap.json%0A%2F..%2Fsettings.json
const MAP_PATH = new RegExp(
  `^/([0-9a-f]{64})/(${THUMBNAIL_FILE.replace('.', '\\.')}|${TILES_DIRECTORY}/\\d{1,2}/\\d{1,3}_\\d{1,3}\\.webp)$`,
);

export function resolveMapFile(library: string, url: string): string | undefined {
  const { host, pathname } = new URL(url);
  const [, id, file] = MAP_PATH.exec(pathname) ?? [];
  return host === MAP_HOST && id && file ? join(library, id, file) : undefined;
}

/** Must run before the application is ready. */
export function registerMapScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MAP_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
    },
  ]);
}

export function serveMaps(library: string): void {
  protocol.handle(MAP_SCHEME, async ({ url }) => {
    const file = resolveMapFile(library, url);
    if (!file) return new Response(null, { status: HttpStatus.NotFound });
    try {
      return new Response(await readFile(file), { status: HttpStatus.Ok, headers: HEADERS });
    } catch (error) {
      if (!hasErrorCode(error, FileErrorCode.Missing)) console.error('Map file failed', error);
      return new Response(null, { status: HttpStatus.NotFound });
    }
  });
}
