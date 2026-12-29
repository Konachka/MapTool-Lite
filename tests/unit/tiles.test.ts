import { describe, expect, test } from 'vitest';
import { fitCamera } from '@shared/camera';
import {
  baseLevelOf,
  computeVisibleTiles,
  levelTileCount,
  maxLevelOf,
  parentTile,
  TILE_SIZE,
  tileKey,
} from '@shared/tiles';

const viewport = { width: 1920, height: 1080 };
const huge = { width: 16384, height: 16384 };
const BYTES_PER_TILE = TILE_SIZE ** 2 * 4;
const PLANNED_BUDGET = 256 * 1024 ** 2;

describe('tile pyramid', () => {
  test.each([
    { map: huge, maxLevel: 14, base: 9, tiles: { width: 32, height: 32 } },
    { map: { width: 16385, height: 100 }, maxLevel: 15, base: 9, tiles: { width: 33, height: 1 } },
    { map: { width: 300, height: 200 }, maxLevel: 9, base: 9, tiles: { width: 1, height: 1 } },
  ])('$map.width × $map.height', ({ map, maxLevel, base, tiles }) => {
    expect(maxLevelOf(map)).toBe(maxLevel);
    expect(baseLevelOf(map)).toBe(base);
    expect(levelTileCount(map, maxLevel)).toEqual(tiles);
    expect(levelTileCount(map, base)).toEqual({ width: 1, height: 1 });
  });

  test('a parent covers its four children', () => {
    const children = [6, 7].flatMap((column) =>
      [2, 3].map((row) => parentTile({ level: 5, column, row })),
    );
    expect(new Set(children.map(tileKey))).toEqual(new Set(['4/3_1']));
  });
});

describe('computeVisibleTiles', () => {
  test.each([
    { scale: 1, level: 14 },
    { scale: 0.51, level: 14 },
    { scale: 0.5, level: 13 },
    { scale: 0.25, level: 12 },
    { scale: 8, level: 14 },
  ])('at scale $scale reads level $level', ({ scale, level }) => {
    const camera = { center: { x: 8000, y: 8000 }, scale };
    expect(computeVisibleTiles(camera, viewport, huge, 1).level).toBe(level);
  });

  test('a high-density screen gets sharper tiles', () => {
    const camera = { center: { x: 8000, y: 8000 }, scale: 0.5 };
    expect(computeVisibleTiles(camera, viewport, huge, 2).level).toBe(14);
  });

  test('never asks for more than the memory budget at any zoom', () => {
    const scales = Array.from({ length: 200 }, (_, i) => 8 * 0.96 ** i);
    const most = Math.max(
      ...scales.map(
        (scale) =>
          computeVisibleTiles({ center: { x: 8111, y: 8111 }, scale }, viewport, huge, 1).tiles
            .length,
      ),
    );
    expect(most * BYTES_PER_TILE).toBeLessThan(PLANNED_BUDGET / 2);
  });

  test('stays inside the map and starts from the centre of the screen', () => {
    const corner = computeVisibleTiles({ center: { x: 0, y: 0 }, scale: 1 }, viewport, huge, 1);
    expect(corner.tiles.every(({ column, row }) => column >= 0 && row >= 0)).toBe(true);
    const middle = computeVisibleTiles(
      { center: { x: 5376, y: 5376 }, scale: 1 },
      viewport,
      huge,
      1,
    );
    expect(middle.tiles[0]).toEqual({ level: 14, column: 10, row: 10 });
  });

  test('covers a small map completely', () => {
    const map = { width: 1500, height: 900 };
    const { level, tiles } = computeVisibleTiles(fitCamera(map, viewport), viewport, map, 1);
    const count = levelTileCount(map, level);
    expect(tiles).toHaveLength(count.width * count.height);
  });
});
