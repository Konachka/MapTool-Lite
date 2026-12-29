import { MapIdSchema, THUMBNAIL_FILE, TILES_DIRECTORY } from './maps';
import type { TileAddress } from './tiles';

/** A picture of the game, named the same way on disk, over the network and in the interface. */
export type AssetAddress =
  | { readonly kind: 'tile'; readonly mapId: string; readonly tile: TileAddress }
  | { readonly kind: 'thumbnail'; readonly mapId: string }
  | { readonly kind: 'image'; readonly imageId: string };

export const ASSET_SCHEME = 'maptool';
const ASSET_HOST = 'game';

const MAPS = 'maps';
const IMAGES = 'images';

export const assetPath = (asset: AssetAddress): string => {
  if (asset.kind === 'image') return `${IMAGES}/${asset.imageId}.webp`;
  if (asset.kind === 'thumbnail') return `${MAPS}/${asset.mapId}/${THUMBNAIL_FILE}`;
  const { level, column, row } = asset.tile;
  return `${MAPS}/${asset.mapId}/${TILES_DIRECTORY}/${level}/${column}_${row}.webp`;
};

export const assetUrl = (asset: AssetAddress): string =>
  `${ASSET_SCHEME}://${ASSET_HOST}/${assetPath(asset)}`;

// A tile file as "level/column_row.webp". Matches "12/3_4.webp" → ("12", "3", "4"); rejects "12/../4.webp" and "12/3_4.png".
// https://regex101.com/?flavor=javascript&regex=%5E%28%5Cd%7B1%2C2%7D%29%5C%2F%28%5Cd%7B1%2C3%7D%29_%28%5Cd%7B1%2C3%7D%29%5C.webp%24&flags=gm&testString=12%2F3_4.webp%0A12%2F..%2F4.webp%0A12%2F3_4.png
const TILE_FILE = /^(\d{1,2})\/(\d{1,3})_(\d{1,3})\.webp$/;
const IMAGE_SUFFIX = '.webp';

const isId = (text: string): boolean => MapIdSchema.safeParse(text).success;

/** The reverse of `assetPath`. Accepts nothing else, so a request can never leave its folder. */
export function parseAssetPath(path: string): AssetAddress | undefined {
  const [root = '', name = '', ...rest] = path.split('/');
  if (root === IMAGES && !rest.length && name.endsWith(IMAGE_SUFFIX)) {
    const imageId = name.slice(0, -IMAGE_SUFFIX.length);
    return isId(imageId) ? { kind: 'image', imageId } : undefined;
  }
  if (root !== MAPS || !isId(name)) return undefined;
  if (rest.join('/') === THUMBNAIL_FILE) return { kind: 'thumbnail', mapId: name };
  const [directory, ...file] = rest;
  const [, level, column, row] = TILE_FILE.exec(file.join('/')) ?? [];
  if (directory !== TILES_DIRECTORY || level === undefined) return undefined;
  return {
    kind: 'tile',
    mapId: name,
    tile: { level: Number(level), column: Number(column), row: Number(row) },
  };
}
