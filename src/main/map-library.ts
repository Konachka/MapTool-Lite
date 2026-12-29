import { readFileSync } from 'node:fs';
import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Grid } from '@shared/grid';
import { MapInfoSchema, type MapInfo } from '@shared/maps';
import { FileErrorCode, hasErrorCode } from './errors';
import { writeJsonFile } from './json-file';
import { renameWhenReleased } from './rename';

export const MAP_INFO_FILE = 'map.json';
/** Prefix of folders still being imported or deleted; a leftover one means it was interrupted. */
export const PARTIAL_PREFIX = 'partial-';

export async function readMap(library: string, id: string): Promise<MapInfo | undefined> {
  try {
    return MapInfoSchema.parse(
      JSON.parse(await readFile(join(library, id, MAP_INFO_FILE), 'utf8')),
    );
  } catch (error) {
    if (!hasErrorCode(error, FileErrorCode.Missing)) {
      console.warn(`Map ${id} is unreadable and will not be listed`, error);
    }
    return undefined;
  }
}

/** Newest first. */
export async function listMaps(library: string): Promise<readonly MapInfo[]> {
  await mkdir(library, { recursive: true });
  const entries = await readdir(library);
  const maps = await Promise.all(
    entries.filter((name) => !name.startsWith(PARTIAL_PREFIX)).map((id) => readMap(library, id)),
  );
  return maps
    .filter((map) => map !== undefined)
    .sort((a, b) => b.importedAt.localeCompare(a.importedAt));
}

/** Synchronous so that quick successive edits, as when dragging a slider, are saved in order. */
export function saveGrid(library: string, id: string, grid: Grid): void {
  const path = join(library, id, MAP_INFO_FILE);
  writeJsonFile(path, { ...MapInfoSchema.parse(JSON.parse(readFileSync(path, 'utf8'))), grid });
}

/**
 * Renames the folder first: the map leaves the library at once, and if deleting the thousands of
 * tiles is interrupted, the next start finishes the job.
 */
export async function deleteMap(library: string, id: string): Promise<void> {
  const discarded = join(library, `${PARTIAL_PREFIX}deleted-${id}`);
  await renameWhenReleased(join(library, id), discarded);
  await rm(discarded, { recursive: true, force: true, maxRetries: 10 });
}

export async function removePartialImports(library: string): Promise<void> {
  await mkdir(library, { recursive: true });
  const entries = await readdir(library);
  await Promise.all(
    entries
      .filter((name) => name.startsWith(PARTIAL_PREFIX))
      .map((name) => rm(join(library, name), { recursive: true, force: true, maxRetries: 10 })),
  );
}
