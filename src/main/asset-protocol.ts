import { protocol } from 'electron';
import { ASSET_SCHEME, parseAssetPath } from '@shared/assets';
import type { AssetSource } from './session/asset-source';

const HttpStatus = { Ok: 200, NotFound: 404 } as const;
const HEADERS = { 'content-type': 'image/webp', 'access-control-allow-origin': '*' } as const;

/** Must run before the application is ready. */
export function registerAssetScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: ASSET_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
    },
  ]);
}

const notFound = (): Response =>
  new Response(null, { status: HttpStatus.NotFound, headers: HEADERS });

/** Gives the window its pictures; whether they lie here or at the Master's is hidden from it. */
export function serveAssets(source: AssetSource): void {
  protocol.handle(ASSET_SCHEME, async ({ url }) => {
    const asset = parseAssetPath(new URL(url).pathname.slice(1));
    if (!asset) return notFound();
    try {
      const data = await source(asset);
      // A Buffer may sit on shared memory in the types, never in what Node and fetch return here.
      return data
        ? new Response(data as Uint8Array<ArrayBuffer>, { status: HttpStatus.Ok, headers: HEADERS })
        : notFound();
    } catch (error) {
      console.warn('A picture could not be read', error);
      return notFound();
    }
  });
}
