import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { listMaps, removePartialImports } from './map-library';
import { createCampaign, databasePath, sceneState } from './session/campaign-library';
import { referencedAssets, removeUnusedAssets } from './session/unused-assets';

export interface AppPaths {
  readonly assets: string;
  readonly maps: string;
  readonly images: string;
  readonly campaigns: string;
  /** Pictures downloaded from other people's games. */
  readonly cache: string;
  readonly identity: string;
}

/** Name of the campaign that collects maps added before campaigns existed. */
const FIRST_CAMPAIGN_NAME = 'Мои карты';

export const appPaths = (userData: string): AppPaths => ({
  assets: userData,
  maps: join(userData, 'maps'),
  images: join(userData, 'images'),
  campaigns: join(userData, 'campaigns'),
  cache: join(userData, 'game-cache'),
  identity: join(userData, 'identity.json'),
});

/** Never deletes anything unless every campaign could be asked what it still needs. */
async function tidyAssets({ campaigns, maps, images }: AppPaths): Promise<void> {
  try {
    const ids = await readdir(campaigns);
    const referenced = ids.flatMap((id) => referencedAssets(databasePath(campaigns, id)));
    await removeUnusedAssets([maps, images], new Set(referenced));
  } catch (error) {
    console.warn('Unused maps and pictures were left in place', error);
  }
}

export async function prepareStorage(paths: AppPaths, mayTidy: boolean): Promise<void> {
  await Promise.all(
    [paths.maps, paths.images, paths.campaigns].map((path) => mkdir(path, { recursive: true })),
  );
  if (!mayTidy) return;
  await Promise.all([removePartialImports(paths.maps), removePartialImports(paths.images)]);
  if ((await readdir(paths.campaigns)).length) {
    await tidyAssets(paths);
    return;
  }
  const maps = await listMaps(paths.maps);
  if (maps.length) {
    await createCampaign(paths.campaigns, FIRST_CAMPAIGN_NAME, (empty) => sceneState(empty, maps));
  }
}
