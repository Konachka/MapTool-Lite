import { randomUUID } from 'node:crypto';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { CampaignListItem } from '@shared/campaigns';
import { createGameState, IdSchema, type GameState } from '@shared/game/state';
import type { MapInfo } from '@shared/maps';
import { CampaignStore, problemOf, readCampaignSummary } from './campaign-store';

const DATABASE_FILE = 'campaign.db';

export const databasePath = (directory: string, id: string): string =>
  join(directory, IdSchema.parse(id), DATABASE_FILE);

const describe = (directory: string, id: string): CampaignListItem => {
  try {
    return { id, ...readCampaignSummary(databasePath(directory, id)), problem: undefined };
  } catch (error) {
    const problem = problemOf(error);
    console.warn(`Campaign ${id} cannot be described: ${problem}`, error);
    return { id, name: '', updatedAt: 0, mapId: null, problem };
  }
};

/** Most recently played first. */
export async function listCampaigns(directory: string): Promise<readonly CampaignListItem[]> {
  await mkdir(directory, { recursive: true });
  const entries = await readdir(directory, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => describe(directory, name))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function createCampaign(
  directory: string,
  name: string,
  fill: (empty: GameState) => GameState = (empty) => empty,
): Promise<string> {
  const id = randomUUID();
  await mkdir(join(directory, id), { recursive: true });
  const state = fill(createGameState(id, name));
  CampaignStore.create(databasePath(directory, id), state).close();
  return id;
}

export const openCampaign = (
  directory: string,
  id: string,
): ReturnType<typeof CampaignStore.open> => CampaignStore.open(databasePath(directory, id));

export async function deleteCampaign(directory: string, id: string): Promise<void> {
  await rm(join(directory, IdSchema.parse(id)), { recursive: true, force: true, maxRetries: 10 });
}

/** One scene per map, for maps imported before campaigns existed. */
export const sceneState = (empty: GameState, maps: readonly MapInfo[]): GameState => {
  const scenes = maps.map((map, index) => ({
    id: randomUUID(),
    name: map.name,
    mapId: map.id,
    width: map.width,
    height: map.height,
    grid: map.grid,
    fogEnabled: false,
    playersCanMove: true,
    order: maps.length - index,
  }));
  const [first] = scenes;
  return {
    ...empty,
    campaign: Object.fromEntries(
      Object.entries(empty.campaign).map(([key, campaign]) => [
        key,
        { ...campaign, activeSceneId: first?.id ?? null },
      ]),
    ),
    scenes: Object.fromEntries(scenes.map((scene) => [scene.id, scene])),
  };
};
