import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ZipFile } from 'yazl';
import type { GameState } from '@shared/game/state';
import {
  CampaignArchiveError,
  exportCampaign,
  importCampaign,
  type ImportTarget,
} from '../../src/main/campaign-archive';
import { importMap } from '../../src/main/map-import';
import { listMaps } from '../../src/main/map-library';
import { tavern } from './game-fixtures';

const MANIFEST = JSON.stringify({ format: 'mtlite', version: 1 });
const hashOf = (content: Buffer): string => createHash('sha256').update(content).digest('hex');
const offline = (state: GameState): GameState => ({
  ...state,
  players: Object.fromEntries(
    Object.entries(state.players).map(([id, player]) => [id, { ...player, online: false }]),
  ),
});

type Files = Readonly<Record<string, string | Buffer>>;

/** yazl refuses unsafe names, so they are written as same-length stand-ins and patched after. */
async function writeZip(path: string, files: Files, rename?: readonly [string, string]) {
  const zip = new ZipFile();
  for (const [name, content] of Object.entries(files)) zip.addBuffer(Buffer.from(content), name);
  zip.end();
  await pipeline(zip.outputStream, createWriteStream(path));
  if (!rename) return;
  const [from, to] = rename;
  if (from.length !== to.length) throw new Error('The stand-in must be as long as the name');
  const bytes = (await readFile(path)).toString('latin1');
  await writeFile(path, bytes.replaceAll(from, to), 'latin1');
}

describe('campaign archive', () => {
  let directory = '';
  let archive = '';
  let maps = '';
  let images = '';
  let target: ImportTarget;
  let state: GameState;
  let mapIds: readonly string[] = [];
  let portrait = '';
  let tokenImage = '';

  const addImage = async (background: string): Promise<string> => {
    const content = await sharp({ create: { width: 64, height: 64, channels: 3, background } })
      .webp()
      .toBuffer();
    const id = hashOf(content);
    await writeFile(join(images, `${id}.webp`), content);
    return id;
  };

  /** What a valid archive of `state` holds, for tests that spoil a part of it. */
  const validFiles = async (): Promise<Files> => {
    const pictures = await Promise.all([
      ...[portrait, tokenImage].map(
        async (id) => [`images/${id}.webp`, await readFile(join(images, `${id}.webp`))] as const,
      ),
      ...mapIds.map(async (id, index) => {
        const extension = index ? 'jpg' : 'png';
        const content = await readFile(join(maps, id, `original.${extension}`));
        return [`maps/${id}.${extension}`, content] as const;
      }),
    ]);
    return {
      'manifest.json': MANIFEST,
      'state.json': JSON.stringify(state),
      ...Object.fromEntries(pictures),
    };
  };

  const expectNothingImported = async (): Promise<void> => {
    expect(await readdir(target.mapsDirectory).catch(() => [])).toEqual([]);
    expect(await readdir(target.imagesDirectory).catch(() => [])).toEqual([]);
  };

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'maptool-lite-archive-'));
    archive = join(directory, 'campaign.mtlite');
    maps = join(directory, 'maps');
    images = join(directory, 'images');
    await mkdir(maps);
    await mkdir(images);
    const mapsDirectory = join(directory, 'friend', 'maps');
    target = {
      mapsDirectory,
      imagesDirectory: join(directory, 'friend', 'images'),
      importMap: (source, onProgress) => importMap(source, mapsDirectory, onProgress),
    };

    const create = { width: 600, height: 400, channels: 3, background: '#446688' } as const;
    const png = join(directory, 'a.png');
    const jpg = join(directory, 'b.jpg');
    await sharp({ create }).png().toFile(png);
    await sharp({ create }).jpeg().toFile(jpg);
    const tavernMap = await importMap(png, maps);
    const dungeonMap = await importMap(jpg, maps);
    mapIds = [tavernMap.id, dungeonMap.id];
    portrait = await addImage('#ff0000');
    tokenImage = await addImage('#00ff00');

    const base = tavern();
    const [scene, dungeon] = [base.scenes['tavern'], base.scenes['dungeon']];
    const [goblin, hero] = [base.tokens['goblin'], base.characters['hero-sheet']];
    if (!scene || !dungeon || !goblin || !hero) throw new Error('The fixture has changed');
    state = {
      ...base,
      scenes: {
        tavern: { ...scene, name: 'Акт 1: Таверна', mapId: tavernMap.id },
        dungeon: { ...dungeon, name: '../../Подземелье', mapId: dungeonMap.id },
      },
      tokens: { ...base.tokens, goblin: { ...goblin, imageId: tokenImage } },
      characters: { 'hero-sheet': { ...hero, portraitId: portrait } },
      fog: {
        stroke: {
          id: 'stroke',
          sceneId: 'dungeon',
          order: 1,
          shape: {
            kind: 'rectangle',
            operation: 'reveal',
            from: { x: 0, y: 0 },
            to: { x: 9, y: 9 },
          },
        },
      },
    };
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(directory, { recursive: true });
  });

  test('a campaign arrives complete on another computer', async () => {
    const letter = await addImage('#0000ff');
    const shown = { shownTo: ['anna'], shownAt: 5 };
    const handout = { id: 'letter', name: 'Письмо', imageId: letter, order: 1, ...shown };
    const full: GameState = { ...state, handouts: { letter: handout } };
    const exported: number[] = [];
    const imported: number[] = [];
    const source = { state: full, mapsDirectory: maps, imagesDirectory: images };
    await exportCampaign(source, archive, (fraction) => exported.push(fraction));
    const result = await importCampaign(archive, target, (fraction) => imported.push(fraction));

    expect(result).toEqual(offline(full));
    expect((await readdir(target.imagesDirectory)).sort()).toEqual(
      [portrait, tokenImage, letter].map((id) => `${id}.webp`).sort(),
    );
    const library = await listMaps(target.mapsDirectory);
    expect(library.map(({ id }) => id).sort()).toEqual([...mapIds].sort());
    expect(library.map(({ name }) => name).sort()).toEqual(['.._.._Подземелье', 'Акт 1_ Таверна']);
    for (const progress of [exported, imported]) {
      expect(progress.at(-1)).toBe(1);
      expect(progress).toEqual([...progress].sort((a, b) => a - b));
    }
  });

  test('importing twice keeps the pictures and maps already there', async () => {
    await exportCampaign({ state, mapsDirectory: maps, imagesDirectory: images }, archive);
    await importCampaign(archive, target);
    const kept = join(target.imagesDirectory, `${portrait}.webp`);
    await writeFile(kept, 'already here');
    await importCampaign(archive, target);
    expect(await readFile(kept, 'utf8')).toBe('already here');
    expect(await listMaps(target.mapsDirectory)).toHaveLength(2);
  });

  test('missing pictures and maps are left out instead of failing the export', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await rm(join(images, `${portrait}.webp`));
    await rm(join(maps, mapIds[1] ?? ''), { recursive: true });
    const campaign = {
      id: 'campaign-1',
      name: 'Рудники',
      activeSceneId: 'dungeon',
      curtain: false,
    };
    const broken = { ...state, campaign: { campaign } };
    await exportCampaign({ state: broken, mapsDirectory: maps, imagesDirectory: images }, archive);

    const result = await importCampaign(archive, target);
    expect(result.campaign['campaign']?.activeSceneId).toBeNull();
    expect(Object.keys(result.scenes)).toEqual(['tavern']);
    expect(Object.keys(result.tokens)).not.toContain('dungeon-boss');
    expect(result.fog).toEqual({});
    expect(result.characters['hero-sheet']?.portraitId).toBeNull();
    expect(result.tokens['goblin']?.imageId).toBe(tokenImage);
  });

  test('a failed or cancelled export keeps the old file and leaves no other', async () => {
    await writeFile(archive, 'old');
    const before = await readdir(directory);
    const source = { state, mapsDirectory: maps, imagesDirectory: images };

    const cancel = new AbortController();
    const cancelled = exportCampaign(
      source,
      archive,
      () => {
        cancel.abort(new Error('cancelled'));
      },
      cancel.signal,
    );
    await expect(cancelled).rejects.toThrow('cancelled');

    // A folder in place of a picture can be found but not read.
    await rm(join(images, `${tokenImage}.webp`));
    await mkdir(join(images, `${tokenImage}.webp`));
    await expect(exportCampaign(source, archive)).rejects.toThrow();

    expect(await readFile(archive, 'utf8')).toBe('old');
    expect(await readdir(directory)).toEqual(before);
  });

  test('a cancelled import leaves neither maps nor pictures', async () => {
    await exportCampaign({ state, mapsDirectory: maps, imagesDirectory: images }, archive);
    const cancel = new AbortController();
    let cut = 0;
    const cancelling: ImportTarget = {
      ...target,
      importMap: async (source, onProgress) => {
        const map = await target.importMap(source, onProgress);
        cut += 1;
        cancel.abort(new Error('cancelled'));
        return map;
      },
    };
    await expect(importCampaign(archive, cancelling, undefined, cancel.signal)).rejects.toThrow(
      'cancelled',
    );
    expect(cut).toBe(1);
    await expectNothingImported();
  });

  test('a failed import does not remove maps that were there before', async () => {
    await exportCampaign({ state, mapsDirectory: maps, imagesDirectory: images }, archive);
    await mkdir(target.mapsDirectory, { recursive: true });
    const own = await importMap(join(directory, 'a.png'), target.mapsDirectory);
    let calls = 0;
    const failing: ImportTarget = {
      ...target,
      importMap: async (source, onProgress) => {
        calls += 1;
        if (calls > 1) throw Object.assign(new Error('full'), { reason: 'diskFull' });
        return target.importMap(source, onProgress);
      },
    };
    await expect(importCampaign(archive, failing)).rejects.toMatchObject({ reason: 'diskFull' });
    expect((await listMaps(target.mapsDirectory)).map(({ id }) => id)).toContain(own.id);
    expect(await readdir(target.imagesDirectory)).toEqual([]);
  });

  test.each([
    { name: 'leaves the folder', from: 'xx/evil', to: '../evil' },
    { name: 'is an absolute path', from: 'xetc/evil', to: '/etc/evil' },
    { name: 'is a Windows path', from: 'xx/evil', to: 'C:/evil' },
    { name: 'is not part of the format', from: 'run.exe', to: 'run.exe' },
    { name: 'hides behind a folder', from: 'images/xx/a.webp', to: 'images/../a.webp' },
  ])('refuses an archive with a file whose name $name', async ({ from, to }) => {
    await writeZip(archive, { ...(await validFiles()), [from]: 'evil' }, [from, to]);
    await expect(importCampaign(archive, target)).rejects.toMatchObject({ reason: 'damaged' });
    await expectNothingImported();
    expect(await readdir(directory)).not.toContain('evil');
  });

  test('refuses pictures and maps that are not what their names say', async () => {
    const files = await validFiles();
    for (const name of [`images/${portrait}.webp`, `maps/${mapIds[0] ?? ''}.png`]) {
      await writeZip(archive, { ...files, [name]: 'something else' });
      await expect(importCampaign(archive, target)).rejects.toMatchObject({ reason: 'damaged' });
    }
    await expectNothingImported();
  });

  test('refuses a scene without its map', async () => {
    const files = Object.entries(await validFiles()).filter(([name]) => !name.startsWith('maps/'));
    await writeZip(archive, Object.fromEntries(files));
    await expect(importCampaign(archive, target)).rejects.toMatchObject({ reason: 'damaged' });
  });

  test('refuses a map that is not an image', async () => {
    const content = Buffer.from('not an image');
    const id = hashOf(content);
    const scenes = Object.fromEntries(
      Object.entries(state.scenes).map(([key, scene]) => [key, { ...scene, mapId: id }]),
    );
    await writeZip(archive, {
      ...(await validFiles()),
      'state.json': JSON.stringify({ ...state, scenes }),
      [`maps/${id}.png`]: content,
    });
    await expect(importCampaign(archive, target)).rejects.toMatchObject({ reason: 'damaged' });
    await expectNothingImported();
  });

  test.each([
    { content: '{', name: 'not JSON' },
    { content: '{"campaign":{}}', name: 'not a game' },
  ])('refuses a state that is $name', async ({ content }) => {
    await writeZip(archive, { 'manifest.json': MANIFEST, 'state.json': content });
    await expect(importCampaign(archive, target)).rejects.toMatchObject({ reason: 'damaged' });
  });

  test('refuses a state that unpacks to more than the limit', async () => {
    const bomb = Buffer.alloc(65 * 1024 ** 2, ' ');
    await writeZip(archive, { 'manifest.json': MANIFEST, 'state.json': bomb });
    await expect(importCampaign(archive, target)).rejects.toMatchObject({
      reason: 'damaged',
      // vitest types expect.stringContaining() as any.
      cause: expect.stringContaining('larger than') as unknown,
    });
    await expectNothingImported();
  });

  test('refuses pictures that unpack to far more than the archive', async () => {
    const bomb = Buffer.alloc(10 * 1024 ** 2);
    const id = hashOf(bomb);
    const [goblin] = Object.values(state.tokens);
    if (!goblin) throw new Error('The fixture has changed');
    await writeZip(archive, {
      ...(await validFiles()),
      'state.json': JSON.stringify({ ...state, tokens: { x: { ...goblin, imageId: id } } }),
      [`images/${id}.webp`]: bomb,
    });
    await expect(importCampaign(archive, target)).rejects.toMatchObject({
      reason: 'damaged',
      cause: 'unpacks to far too much',
    });
    await expectNothingImported();
  });

  test('tells a newer version, another kind of file and a broken download apart', async () => {
    const newer = JSON.stringify({ format: 'mtlite', version: 99 });
    await writeZip(archive, { 'manifest.json': newer, 'music/theme.ogg': 'new in version 2' });
    await expect(importCampaign(archive, target)).rejects.toMatchObject({ reason: 'newerVersion' });

    await writeZip(archive, { 'word/document.xml': '<xml/>' });
    await expect(importCampaign(archive, target)).rejects.toMatchObject({ reason: 'notCampaign' });
    await writeFile(archive, 'just text');
    await expect(importCampaign(archive, target)).rejects.toMatchObject({ reason: 'notCampaign' });
    await writeFile(archive, '');
    await expect(importCampaign(archive, target)).rejects.toMatchObject({ reason: 'notCampaign' });

    await writeZip(archive, await validFiles());
    await truncate(archive, 2000);
    await expect(importCampaign(archive, target)).rejects.toMatchObject({ reason: 'damaged' });
    await expectNothingImported();
  });

  test('a damaged byte anywhere gives a typed error or changes nothing', async () => {
    await exportCampaign({ state, mapsDirectory: maps, imagesDirectory: images }, archive);
    const intact = await readFile(archive);
    const samples = 60;
    for (let sample = 0; sample < samples; sample += 1) {
      const bytes = Buffer.from(intact);
      const position = Math.floor((sample / samples) * bytes.length);
      bytes[position] = (bytes[position] ?? 0) ^ 0xff;
      await writeFile(archive, bytes);
      try {
        expect(await importCampaign(archive, target)).toEqual(offline(state));
      } catch (error) {
        expect(error).toBeInstanceOf(CampaignArchiveError);
      }
    }
  });
});
