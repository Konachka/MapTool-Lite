import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { applyCommand } from '@shared/game/apply-command';
import { applyChanges } from '@shared/game/changes';
import type { Command } from '@shared/game/commands';
import type { GameState } from '@shared/game/state';
import { CampaignStore } from '../../src/main/session/campaign-store';
import { referencedAssets, removeUnusedAssets } from '../../src/main/session/unused-assets';
import { MASTER, tavern, testEnvironment } from './game-fixtures';

const SHOWN = 'a'.repeat(64);
const DELETED = 'b'.repeat(64);
const FORGOTTEN = 'c'.repeat(64);
const LONG_AGO = new Date(2020, 1, 1);

const picture = (id: string, imageId: string): Command => ({
  type: 'handout.add',
  handout: { id, name: id, imageId },
});

test('a picture to show is kept, also while its deletion can be undone', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'maptool-lite-unused-'));
  try {
    const database = join(directory, 'campaign.db');
    const images = join(directory, 'images');
    const store = CampaignStore.create(database, tavern());
    const commands = [
      picture('letter', SHOWN),
      picture('map', DELETED),
      { type: 'handout.delete', id: 'map' },
    ] as const satisfies readonly Command[];
    commands.reduce<GameState>((state, command) => {
      const result = applyCommand(state, command, MASTER, testEnvironment());
      if (!result.accepted) throw new Error(result.reason);
      const next = applyChanges(state, result.changes);
      store.append(result.changes, next);
      return next;
    }, tavern());
    store.close();

    await mkdir(images);
    for (const id of [SHOWN, DELETED, FORGOTTEN]) {
      const path = join(images, `${id}.webp`);
      await writeFile(path, 'x');
      await utimes(path, LONG_AGO, LONG_AGO);
    }
    await removeUnusedAssets([images], new Set(referencedAssets(database)));
    expect((await readdir(images)).sort()).toEqual([`${SHOWN}.webp`, `${DELETED}.webp`]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
