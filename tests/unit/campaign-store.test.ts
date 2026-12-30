import { mkdtemp, rm, truncate, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { applyChanges, type Change } from '@shared/game/changes';
import type { GameState } from '@shared/game/state';
import {
  CAMPAIGN_FORMAT,
  CampaignStore,
  CampaignStoreError,
  readCampaignSummary,
} from '../../src/main/session/campaign-store';
import { MASTER, play, tavern } from './game-fixtures';

const moveHero = (state: GameState, x: number): readonly Change[] => {
  const hero = state.tokens['hero'];
  if (!hero) throw new Error('The test tavern has lost its hero');
  return [{ table: 'tokens', id: 'hero', value: { ...hero, x } }];
};

/** Saves `count` moves the way a running game does. */
const record = (store: CampaignStore, from: GameState, count: number): GameState =>
  Array.from({ length: count }).reduce<GameState>((state, _, index) => {
    const changes = moveHero(state, index);
    const next = applyChanges(state, changes);
    store.append(changes, next);
    return next;
  }, from);

describe('campaign on disk', () => {
  let directory = '';
  let path = '';

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'maptool-lite-campaign-'));
    path = join(directory, 'campaign.db');
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(directory, { recursive: true });
  });

  test.each([{ count: 0 }, { count: 3 }, { count: 200 }, { count: 203 }])(
    'survives a crash after $count changes',
    ({ count }) => {
      const crashed = CampaignStore.create(path, tavern());
      const state = record(crashed, tavern(), count);
      // No finish(): the process is assumed to have died here.
      crashed.close();
      const opened = CampaignStore.open(path);
      expect(opened).toMatchObject({ recovered: false });
      expect(opened.state).toEqual(state);
      const continued = record(opened.store, opened.state, 5);
      opened.store.finish(continued);
      const again = CampaignStore.open(path);
      expect(again.state).toEqual(continued);
      again.store.close();
    },
  );

  test('the summary shows the latest name and map', () => {
    const store = CampaignStore.create(path, tavern());
    const renamed = play(tavern(), MASTER, { type: 'campaign.rename', name: 'Новое имя' });
    store.finish(renamed);
    expect(readCampaignSummary(path)).toMatchObject({
      name: 'Новое имя',
      mapId: renamed.scenes['tavern']?.mapId,
    });
  });

  test('restore points bring the old game back; only automatic ones are thinned out', () => {
    const store = CampaignStore.create(path, tavern());
    store.addRestorePoint(tavern(), 'Перед боем', false);
    const later = record(store, tavern(), 2);
    Array.from({ length: 12 }).forEach(() => {
      store.addRestorePoint(later, '', true);
    });
    const points = store.listRestorePoints();
    expect(points.filter(({ automatic }) => automatic)).toHaveLength(10);
    const own = points.find(({ name }) => name === 'Перед боем');
    expect(own && store.readRestorePoint(own.id)).toEqual(tavern());
    store.close();
  });

  test('an unreadable game falls back to the newest restore point', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const store = CampaignStore.create(path, tavern());
    store.addRestorePoint(tavern(), '', true);
    record(store, tavern(), 3);
    store.close();
    const database = new DatabaseSync(path);
    database.exec(`UPDATE changes SET changes = '[{"table":"tokens"}]' WHERE revision = 2`);
    database.close();
    const opened = CampaignStore.open(path);
    expect(opened.recovered).toBe(true);
    expect(opened.state).toEqual(tavern());
    record(opened.store, opened.state, 1);
    opened.store.close();
    const again = CampaignStore.open(path);
    expect(again.recovered).toBe(false);
    again.store.close();
  });

  test('two copies of the application cannot open one campaign', () => {
    const store = CampaignStore.create(path, tavern());
    expect(() => CampaignStore.open(path)).toThrow(
      expect.objectContaining({ reason: 'busy' }) as CampaignStoreError, // asymmetric matchers are typed loosely
    );
    store.close();
    CampaignStore.open(path).store.close();
  });

  test('explains what is wrong with a file it cannot open', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await writeFile(path, 'это не база данных, а просто какой-то текст');
    expect(() => CampaignStore.open(path)).toThrow(
      expect.objectContaining({ reason: 'damaged' }) as CampaignStoreError, // asymmetric matchers are typed loosely
    );
    await truncate(path, 0);
    const store = CampaignStore.create(path, tavern());
    store.close();
    const database = new DatabaseSync(path);
    database.exec(`UPDATE meta SET value = '99' WHERE key = 'format'`);
    database.close();
    expect(() => CampaignStore.open(path)).toThrow(
      expect.objectContaining({ reason: 'newerVersion' }) as CampaignStoreError, // as above
    );
  });

  test('opens a campaign from before creatures and battles, and marks it as new', () => {
    const added = ['creatures', 'battle', 'creatureId', 'drawings', 'curtain'];
    const old = JSON.stringify(tavern(), (key, value: unknown) =>
      added.includes(key) ? undefined : value,
    );
    expect(old).not.toContain('creature');
    CampaignStore.create(path, tavern()).close();
    const database = new DatabaseSync(path);
    database.exec("UPDATE meta SET value = '1' WHERE key = 'format'");
    database.prepare('UPDATE snapshot SET state = ?').run(old);
    database.close();

    const opened = CampaignStore.open(path);
    expect(opened.recovered).toBe(false);
    expect(opened.state).toEqual(tavern());
    opened.store.close();
    const check = new DatabaseSync(path);
    expect(check.prepare("SELECT value FROM meta WHERE key = 'format'").get()).toEqual({
      value: String(CAMPAIGN_FORMAT),
    });
    check.close();
  });
});
