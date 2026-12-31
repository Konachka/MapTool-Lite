import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Creature, GameState } from '@shared/game/state';
import { CreatureLibrary } from '../../src/main/creature-library';
import { createCampaign, databasePath } from '../../src/main/session/campaign-library';
import { CampaignStore } from '../../src/main/session/campaign-store';
import { appPaths, prepareStorage, type AppPaths } from '../../src/main/storage';
import { newCreature } from '../../src/renderer/src/creatures/new-creature';
import { MASTER, play } from './game-fixtures';

const creature = (id: string, fields: Partial<Creature> = {}): Creature => ({
  ...newCreature(id),
  id,
  ...fields,
});
const imageId = (digit: string): string => digit.repeat(64);

const withCreatures =
  (...creatures: readonly Creature[]) =>
  (empty: GameState): GameState =>
    play(
      empty,
      MASTER,
      ...creatures.map((one) => ({ type: 'creature.save', creature: one }) as const),
    );

describe('library of creatures', () => {
  let paths: AppPaths;
  let library: CreatureLibrary;

  const damagedCopies = async (): Promise<readonly string[]> =>
    (await readdir(paths.assets)).filter((name) => name.startsWith('creatures.damaged-'));
  const names = (): readonly string[] =>
    library
      .list()
      .map(({ name }) => name)
      .toSorted();

  beforeEach(async () => {
    paths = appPaths(await mkdtemp(join(tmpdir(), 'maptool-lite-creatures-')));
    await Promise.all([paths.campaigns, paths.images].map((path) => mkdir(path)));
    library = new CreatureLibrary(paths);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    await rm(paths.assets, { recursive: true });
  });

  test('keeps what was saved, changed and deleted', () => {
    expect(library.list()).toEqual([]);
    library.save(creature('wolf'));
    library.save(creature('goblin'));
    expect(library.save(creature('wolf', { name: 'Старый волк' }))).toHaveLength(2);
    expect(new CreatureLibrary(paths).list()).toEqual(library.list());
    expect(names()).toEqual(['goblin', 'Старый волк']);
    library.delete('goblin');
    expect(names()).toEqual(['Старый волк']);
  });

  test('collects the creatures of all campaigns once, the latest played first', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const createAt = (time: number, ...creatures: readonly Creature[]): Promise<string> => {
      vi.setSystemTime(time);
      return createCampaign(paths.campaigns, 'Кампания', withCreatures(...creatures));
    };
    await createAt(3000, creature('wolf', { name: 'новый волк' }), creature('troll'));
    await createAt(1000, creature('wolf', { name: 'старый волк' }), creature('goblin'));
    await createAt(2000, creature('wolf', { name: 'средний волк' }));
    const broken = await createAt(4000, creature('ghost'));
    await writeFile(databasePath(paths.campaigns, broken), 'это не база данных');

    expect(names()).toEqual(['goblin', 'troll', 'новый волк']);
    expect(console.warn).toHaveBeenCalledOnce();
    library.delete('goblin');
    expect(names()).toEqual(['troll', 'новый волк']);
  });

  test('sees a creature that a crash left in the journal of a campaign', async () => {
    const id = await createCampaign(paths.campaigns, 'Кампания');
    const { store, state } = CampaignStore.open(databasePath(paths.campaigns, id));
    const wolf = creature('wolf');
    const change = { table: 'creatures', id: 'wolf', value: wolf } as const;
    store.append([change], { ...state, creatures: { wolf } });
    store.close();
    expect(library.list()).toEqual([wolf]);
  });

  test('an imported campaign adds only creatures not met before', () => {
    library.save(creature('wolf', { name: 'мой волк' }));
    library.addUnknown([creature('wolf', { name: 'чужой волк' }), creature('troll')]);
    expect(names()).toEqual(['troll', 'мой волк']);
  });

  test.each(['', '{"version":1,"crea', '[]', '{"version":1}'])(
    'sets the damaged file "%s" aside and starts with the campaigns',
    async (text) => {
      await createCampaign(paths.campaigns, 'Кампания', withCreatures(creature('goblin')));
      await writeFile(paths.creatures, text);
      expect(names()).toEqual(['goblin']);
      const [copy = ''] = await damagedCopies();
      expect(await readFile(join(paths.assets, copy), 'utf8')).toBe(text);
    },
  );

  test('one bad creature does not take the others with it', async () => {
    const text = JSON.stringify({ version: 1, creatures: [creature('wolf'), { id: 'ghost' }] });
    await writeFile(paths.creatures, text);
    expect(names()).toEqual(['wolf']);
    expect(names()).toEqual(['wolf']);
    const copies = await damagedCopies();
    expect(copies).toHaveLength(1);
    expect(await readFile(join(paths.assets, copies[0] ?? ''), 'utf8')).toBe(text);
  });

  test('a library from a newer version is left alone', async () => {
    const text = JSON.stringify({ version: 2, beasts: {} });
    await writeFile(paths.creatures, text);
    const refusal = expect.objectContaining({ reason: 'newerVersion' }) as Error; // asymmetric matchers are typed loosely
    expect(() => library.list()).toThrow(refusal);
    expect(() => library.save(creature('wolf'))).toThrow(refusal);
    await prepareStorage(paths, true);
    expect(await readFile(paths.creatures, 'utf8')).toBe(text);
    expect(await damagedCopies()).toEqual([]);
  });

  describe('tidying at the start', () => {
    const pictures = async (): Promise<readonly string[]> =>
      (await readdir(paths.images)).toSorted();
    const addOldPicture = async (digit: string): Promise<void> => {
      const path = join(paths.images, `${imageId(digit)}.webp`);
      await writeFile(path, digit);
      await utimes(path, 0, 0);
    };

    beforeEach(async () => {
      await createCampaign(
        paths.campaigns,
        'Кампания',
        withCreatures(creature('goblin', { imageId: imageId('a') })),
      );
      await Promise.all(['a', 'b', 'c'].map(addOldPicture));
    });

    test('spares the pictures of the library', async () => {
      library.save(creature('wolf', { imageId: imageId('b') }));
      await prepareStorage(paths, true);
      expect(await pictures()).toEqual([`${imageId('a')}.webp`, `${imageId('b')}.webp`]);
    });

    test('spares everything while the library is unreadable, then what its remains mention', async () => {
      library.save(creature('wolf', { imageId: imageId('b') }));
      const text = await readFile(paths.creatures, 'utf8');
      await writeFile(paths.creatures, text.slice(0, -5));
      await prepareStorage(paths, true);
      expect(await pictures()).toHaveLength(3);
      expect(names()).toEqual(['goblin']);
      await prepareStorage(paths, true);
      expect(await pictures()).toEqual([`${imageId('a')}.webp`, `${imageId('b')}.webp`]);
    });

    test('collects the creatures before their campaign can be deleted', async () => {
      await prepareStorage(paths, true);
      await rm(paths.campaigns, { recursive: true });
      await mkdir(paths.campaigns);
      expect(names()).toEqual(['goblin']);
    });
  });
});
