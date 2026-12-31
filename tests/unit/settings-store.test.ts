import { MOST_RECENT_GAMES, rememberGame } from '@shared/settings';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@shared/settings';
import { loadSettings, saveSettings } from '../../src/main/settings-store';

describe('settings store', () => {
  let directory = '';
  let path = '';

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'maptool-lite-'));
    path = join(directory, 'settings.json');
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(directory, { recursive: true });
  });

  test('first launch uses defaults', async () => {
    expect(await loadSettings(path)).toEqual(DEFAULT_SETTINGS);
  });

  test('saved settings survive a restart and leave no temporary file', async () => {
    saveSettings(path, { ...DEFAULT_SETTINGS, language: 'en' });
    expect(await loadSettings(path)).toEqual({ ...DEFAULT_SETTINGS, language: 'en' });
    expect(await readdir(directory)).toEqual(['settings.json']);
  });

  test.each([
    { name: 'truncated JSON', content: '{"language":' },
    { name: 'unknown language', content: '{"language":"xx"}' },
  ])('$name falls back to defaults', async ({ content }) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await writeFile(path, content);
    expect(await loadSettings(path)).toEqual(DEFAULT_SETTINGS);
    expect(warn).toHaveBeenCalledOnce();
  });
});

test('recent games: the latest first, one per address, no more than fit', () => {
  const game = (address: string, title = 'Игра') => ({ address, code: '123456', title });
  const many = Array.from({ length: MOST_RECENT_GAMES + 2 }, (_, i) => game(`26.0.0.${i}`));
  const games = many.reduce(rememberGame, []);
  expect(games).toHaveLength(MOST_RECENT_GAMES);
  expect(games[0]).toEqual(many.at(-1));
  const again = rememberGame(games, game('26.0.0.4', 'Новая'));
  expect(again).toHaveLength(MOST_RECENT_GAMES);
  expect(again[0]?.title).toBe('Новая');
});
