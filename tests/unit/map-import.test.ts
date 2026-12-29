import { mkdir, mkdtemp, readdir, readFile, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp, { type Sharp } from 'sharp';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TILES_DIRECTORY } from '@shared/maps';
import { levelTileCount, maxLevelOf } from '@shared/tiles';
import { importMap, MapImportError } from '../../src/main/map-import';
import { deleteMap, listMaps, removePartialImports, saveGrid } from '../../src/main/map-library';

const RED = { r: 255, g: 0, b: 0 };
const BLUE = { r: 0, g: 0, b: 255 };

/** Red, with the bottom-right 100 × 100 pixels blue. */
const image = (width: number, height: number): Sharp =>
  sharp({ create: { width, height, channels: 3, background: RED } }).composite([
    {
      input: { create: { width: 100, height: 100, channels: 3, background: BLUE } },
      left: width - 100,
      top: height - 100,
    },
  ]);

describe('map import', () => {
  let directory = '';
  let library = '';

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'maptool-lite-import-'));
    library = join(directory, 'maps');
    await mkdir(library);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(directory, { recursive: true });
  });

  test.each([{ format: 'png' }, { format: 'jpeg' }] as const)(
    'cuts a $format into the tiles the viewer asks for',
    async ({ format }) => {
      const source = join(directory, `Таверна «У дракона».${format}`);
      await image(1300, 700).toFormat(format).toFile(source);
      const map = await importMap(source, library);
      expect(map).toMatchObject({ name: 'Таверна «У дракона»', width: 1300, height: 700 });

      const level = maxLevelOf(map);
      const tiles = join(library, map.id, TILES_DIRECTORY, String(level));
      const count = levelTileCount(map, level);
      expect(await readdir(tiles)).toHaveLength(count.width * count.height);

      const last = sharp(await readFile(join(tiles, '2_1.webp')));
      expect(await last.metadata()).toMatchObject({ width: 1300 - 1024, height: 700 - 512 });
      const { data, info } = await last.raw().toBuffer({ resolveWithObject: true });
      const corner = data.subarray(data.length - info.channels);
      expect(corner[0]).toBeLessThan(30);
      expect(corner[2]).toBeGreaterThan(225);
    },
  );

  test('a photo stored sideways is imported upright', async () => {
    const source = join(directory, 'phone.jpg');
    await image(600, 300).withMetadata({ orientation: 6 }).jpeg().toFile(source);
    expect(await importMap(source, library)).toMatchObject({ width: 300, height: 600 });
  });

  test('importing the same file again keeps its grid and makes no copy', async () => {
    const source = join(directory, 'map.png');
    await image(600, 600).png().toFile(source);
    const map = await importMap(source, library);
    saveGrid(library, map.id, { ...map.grid, size: 42 });
    expect((await importMap(source, library)).grid.size).toBe(42);
    expect(await readdir(library)).toEqual([map.id]);
  });

  test('rejects files that are not PNG or JPEG', async () => {
    const text = join(directory, 'map.png');
    await writeFile(text, 'not an image');
    await expect(importMap(text, library)).rejects.toMatchObject({ reason: 'unsupported' });
    const webp = join(directory, 'map.webp');
    await image(200, 200).webp().toFile(webp);
    await expect(importMap(webp, library)).rejects.toBeInstanceOf(MapImportError);
  });

  test('a truncated file fails and leaves nothing in the library', async () => {
    const source = join(directory, 'cut.png');
    await sharp({
      create: {
        width: 1500,
        height: 1500,
        channels: 3,
        background: RED,
        noise: { type: 'gaussian', mean: 128, sigma: 40 },
      },
    })
      .png()
      .toFile(source);
    await truncate(source, 100_000);
    await expect(importMap(source, library)).rejects.toMatchObject({ reason: 'unreadable' });
    expect(await readdir(library)).toEqual([]);
  });

  test('a deleted map disappears completely and can be imported again', async () => {
    const source = join(directory, 'map.png');
    await image(1300, 700).png().toFile(source);
    const map = await importMap(source, library);
    saveGrid(library, map.id, { ...map.grid, size: 42 });
    await deleteMap(library, map.id);
    expect(await readdir(library)).toEqual([]);
    expect(await readdir(directory)).toContain('map.png');
    expect((await importMap(source, library)).grid).toEqual(map.grid);
  });

  test('damaged and unfinished maps do not hide the good ones', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const source = join(directory, 'map.png');
    await image(600, 600).png().toFile(source);
    const map = await importMap(source, library);
    await mkdir(join(library, 'partial-abc'));
    await mkdir(join(library, 'broken'));
    await writeFile(join(library, 'broken', 'map.json'), '{');
    expect(await listMaps(library)).toEqual([map]);
    await removePartialImports(library);
    expect(await readdir(library)).not.toContain('partial-abc');
  });
});
