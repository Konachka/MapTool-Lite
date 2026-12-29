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
