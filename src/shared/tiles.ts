import { screenToWorld, type Camera } from './camera';
import { clamp, type Point, type Size } from './geometry';

export const TILE_SIZE = 512;

/**
 * Pyramid levels follow the Deep Zoom convention: `maxLevel` is the full-size image and each level
 * below it is half as large, down to 1 × 1 at level 0.
 */
export interface TileAddress {
  readonly level: number;
  readonly column: number;
  readonly row: number;
}

export interface VisibleTiles {
  readonly level: number;
  /** Nearest to the centre of the screen first, so that is what loads first. */
  readonly tiles: readonly TileAddress[];
}

/** Extra tiles kept ready around the screen so that panning does not reveal gaps. */
const MARGIN = 1;

export const maxLevelOf = (map: Size): number =>
  Math.ceil(Math.log2(Math.max(map.width, map.height)));

/** The most detailed level that still fits into a single tile. */
export const baseLevelOf = (map: Size): number => Math.min(maxLevelOf(map), Math.log2(TILE_SIZE));

/** How many world units one pixel of the level covers. */
export const worldUnitsPerPixel = (map: Size, level: number): number =>
  2 ** (maxLevelOf(map) - level);

export const levelTileCount = (map: Size, level: number): Size => {
  const span = TILE_SIZE * worldUnitsPerPixel(map, level);
  return { width: Math.ceil(map.width / span), height: Math.ceil(map.height / span) };
};

export const tileKey = ({ level, column, row }: TileAddress): string => `${level}/${column}_${row}`;

export const parentTile = ({ level, column, row }: TileAddress): TileAddress => ({
  level: level - 1,
  column: Math.floor(column / 2),
  row: Math.floor(row / 2),
});

const range = (from: number, to: number): readonly number[] =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index);

export function computeVisibleTiles(
  camera: Camera,
  viewport: Size,
  map: Size,
  pixelRatio: number,
): VisibleTiles {
  const maxLevel = maxLevelOf(map);
  const level = clamp(
    maxLevel + Math.ceil(Math.log2(camera.scale * pixelRatio)),
    baseLevelOf(map),
    maxLevel,
  );
  const span = TILE_SIZE * worldUnitsPerPixel(map, level);
  const count = levelTileCount(map, level);
  const topLeft = screenToWorld(camera, viewport, { x: 0, y: 0 });
  const bottomRight = screenToWorld(camera, viewport, { x: viewport.width, y: viewport.height });
  const columns = range(
    Math.max(0, Math.floor(topLeft.x / span) - MARGIN),
    Math.min(count.width - 1, Math.floor(bottomRight.x / span) + MARGIN),
  );
  const rows = range(
    Math.max(0, Math.floor(topLeft.y / span) - MARGIN),
    Math.min(count.height - 1, Math.floor(bottomRight.y / span) + MARGIN),
  );
  const focus: Point = { x: camera.center.x / span - 0.5, y: camera.center.y / span - 0.5 };
  const distance = (tile: TileAddress): number =>
    Math.hypot(tile.column - focus.x, tile.row - focus.y);
  const tiles = rows
    .flatMap((row) => columns.map((column): TileAddress => ({ level, column, row })))
    .sort((a, b) => distance(a) - distance(b));
  return { level, tiles };
}
