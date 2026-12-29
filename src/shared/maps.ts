import { z } from 'zod';
import { GridSchema } from './grid';
import { tileKey, type TileAddress } from './tiles';

export const MAP_FILE_VERSION = 1;
/** Longest side of an importable image, in pixels. */
export const MAX_MAP_SIDE = 40_000;
export const MAP_EXTENSIONS = ['png', 'jpg', 'jpeg'] as const;

export const MapIdSchema = z.hash('sha256');

export const MapInfoSchema = z.object({
  version: z.literal(MAP_FILE_VERSION),
  id: MapIdSchema,
  name: z.string().min(1),
  width: z.int().positive().max(MAX_MAP_SIDE),
  height: z.int().positive().max(MAX_MAP_SIDE),
  importedAt: z.iso.datetime(),
  grid: GridSchema,
});

export type MapInfo = Readonly<z.infer<typeof MapInfoSchema>>;

export const IMPORT_FAILURES = [
  'unsupported',
  'tooLarge',
  'unreadable',
  'diskFull',
  'busy',
  'unknown',
] as const;
export type ImportFailure = (typeof IMPORT_FAILURES)[number];

export type ImportResult =
  | { readonly status: 'imported'; readonly map: MapInfo }
  | { readonly status: 'cancelled' }
  | { readonly status: 'failed'; readonly reason: ImportFailure };

export const MAP_SCHEME = 'maptool';
export const MAP_HOST = 'maps';
export const THUMBNAIL_FILE = 'thumbnail.webp';
export const TILES_DIRECTORY = 'tiles_files';

const mapUrl = (id: string, path: string): string => `${MAP_SCHEME}://${MAP_HOST}/${id}/${path}`;

export const thumbnailUrl = (id: string): string => mapUrl(id, THUMBNAIL_FILE);
export const tileUrl = (id: string, tile: TileAddress): string =>
  mapUrl(id, `${TILES_DIRECTORY}/${tileKey(tile)}.webp`);
