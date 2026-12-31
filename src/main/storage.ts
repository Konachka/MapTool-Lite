import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { CreatureLibrary } from './creature-library';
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
  /** The library of creatures, shared by all campaigns. */
  readonly creatures: string;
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
  creatures: join(userData, 'creatures.json'),
});

/** Never deletes anything unless every campaign and the library could be asked what they need. */
async function tidyAssets(paths: AppPaths): Promise<void> {
  const { campaigns, maps, images } = paths;
  try {
    const ids = await readdir(campaigns);
    const referenced = [
      ...ids.flatMap((id) => referencedAssets(databasePath(campaigns, id))),
      ...new CreatureLibrary(paths).referencedImages(),
    ];
    await removeUnusedAssets([maps, images], new Set(referenced));
  } catch (error) {
    console.warn('Unused maps and pictures were left in place', error);
  }
}

/** Now rather than when the library is opened: by then a campaign could have been deleted. */
function prepareLibrary(paths: AppPaths): void {
  try {
    new CreatureLibrary(paths).list();
  } catch (error) {
    // Nor may it stop the application from starting; the library itself will say what is wrong.
    console.warn('The library of creatures is not ready', error);
  }
}

async function adoptMaps({ maps: directory, campaigns }: AppPaths): Promise<void> {
  const maps = await listMaps(directory);
  if (!maps.length) return;
  await createCampaign(campaigns, FIRST_CAMPAIGN_NAME, (empty) => sceneState(empty, maps));
}

export async function prepareStorage(paths: AppPaths, mayTidy: boolean): Promise<void> {
  await Promise.all(
    [paths.maps, paths.images, paths.campaigns].map((path) => mkdir(path, { recursive: true })),
  );
  if (!mayTidy) return;
  await Promise.all([removePartialImports(paths.maps), removePartialImports(paths.images)]);
  if ((await readdir(paths.campaigns)).length) await tidyAssets(paths);
  else await adoptMaps(paths);
  // Last, because an unreadable library is replaced with a new one, and tidying has to see that.
  prepareLibrary(paths);
}
