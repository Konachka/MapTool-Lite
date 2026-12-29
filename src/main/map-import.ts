import { createHash } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import { copyFile, mkdtemp, readdir, rename, rm } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import sharp, { type Metadata } from 'sharp';
import { DEFAULT_GRID } from '@shared/grid';
import type { Size } from '@shared/geometry';
import {
  MAP_FILE_VERSION,
  MAX_MAP_SIDE,
  THUMBNAIL_FILE,
  TILES_DIRECTORY,
  type ImportFailure,
  type MapInfo,
} from '@shared/maps';
import { baseLevelOf, levelTileCount, maxLevelOf, TILE_SIZE } from '@shared/tiles';
import { FileErrorCode, hasErrorCode } from './errors';
import { writeJsonFile } from './json-file';
import { MAP_INFO_FILE, PARTIAL_PREFIX, readMap } from './map-library';

export class MapImportError extends Error {
  override readonly name = 'MapImportError';

  constructor(
    readonly reason: ImportFailure,
    options?: ErrorOptions,
  ) {
    super(`Map import failed: ${reason}`, options);
  }
}

const SUPPORTED_FORMATS: readonly (string | undefined)[] = ['png', 'jpeg'];
const PNG_FORMAT = 'png';
const NORMAL_ORIENTATION = 1;
const TILE_WEBP = { quality: 85, effort: 2 } as const;
const THUMBNAIL_SIZE = 256;
const HELD_FILE_CODES = ['EPERM', 'EACCES', 'EBUSY'] as const;
const RENAME_RETRY_MS = 250;
const PROGRESS_INTERVAL_MS = 250;
const READ_OPTIONS = { limitInputPixels: MAX_MAP_SIDE ** 2, sequentialRead: true } as const;

// libvips keeps recently used files open, and Windows refuses to move or delete an open file.
sharp.cache(false);

const toImportError = (error: unknown): MapImportError => {
  if (error instanceof MapImportError) return error;
  const reason = hasErrorCode(error, FileErrorCode.DiskFull) ? 'diskFull' : 'unreadable';
  return new MapImportError(reason, { cause: error });
};

async function hashFile(path: string): Promise<string> {
  const hash = createHash('sha256');
  try {
    await pipeline(createReadStream(path), hash);
    return hash.digest('hex');
  } catch (error) {
    throw toImportError(error);
  }
}

async function readMetadata(source: string): Promise<Metadata> {
  try {
    return await sharp(source, READ_OPTIONS).metadata();
  } catch (error) {
    throw new MapImportError('unsupported', { cause: error });
  }
}

async function inspect(source: string): Promise<Metadata> {
  const metadata = await readMetadata(source);
  if (!SUPPORTED_FORMATS.includes(metadata.format)) throw new MapImportError('unsupported');
  if (Math.max(metadata.width, metadata.height) > MAX_MAP_SIDE)
    throw new MapImportError('tooLarge');
  return metadata;
}

/** libvips reports no progress, so it is measured by the full-size tiles already on disk. */
function watchTiles(
  directory: string,
  map: Size,
  onProgress: (fraction: number) => void,
): () => void {
  const level = maxLevelOf(map);
  const { width, height } = levelTileCount(map, level);
  const levelDirectory = join(directory, String(level));
  const report = async (): Promise<void> => {
    try {
      onProgress((await readdir(levelDirectory)).length / (width * height));
    } catch (error) {
      if (!hasErrorCode(error, FileErrorCode.Missing)) console.warn('No import progress', error);
    }
  };
  const timer = setInterval(() => void report(), PROGRESS_INTERVAL_MS);
  return () => {
    clearInterval(timer);
  };
}

/** Antivirus software on Windows briefly holds freshly written files, which blocks the rename. */
async function renameWhenReleased(from: string, to: string, attemptsLeft = 20): Promise<void> {
  try {
    await rename(from, to);
  } catch (error) {
    const held = HELD_FILE_CODES.some((code) => hasErrorCode(error, code));
    if (!held || !attemptsLeft) throw error;
    await delay(RENAME_RETRY_MS);
    await renameWhenReleased(from, to, attemptsLeft - 1);
  }
}

/**
 * Cuts an image into tiles inside `library`. The work happens in a `partial-` folder that is
 * renamed only when complete, so the library never contains a half-imported map.
 */
export async function importMap(
  source: string,
  library: string,
  onProgress: (fraction: number) => void = () => undefined,
): Promise<MapInfo> {
  const metadata = await inspect(source);
  const id = await hashFile(source);
  const existing = await readMap(library, id);
  if (existing) return existing;

  const rotated = (metadata.orientation ?? NORMAL_ORIENTATION) !== NORMAL_ORIENTATION;
  const { width, height } = metadata.autoOrient;
  const extension = metadata.format === PNG_FORMAT ? 'png' : 'jpg';
  const work = await mkdtemp(join(library, PARTIAL_PREFIX));
  const stopWatching = watchTiles(join(work, TILES_DIRECTORY), { width, height }, onProgress);
  try {
    // Rotating needs the whole image at once, so it is requested only when the photo asks for it.
    const image = sharp(source, READ_OPTIONS);
    await (rotated ? image.autoOrient() : image)
      .webp(TILE_WEBP)
      .tile({ size: TILE_SIZE, overlap: 0, layout: 'dz' })
      .toFile(join(work, 'tiles.dz'));
    // Made from the tile that holds the whole map: decoding a huge original again takes as long as
    // cutting it did.
    const wholeMap = join(
      work,
      TILES_DIRECTORY,
      String(baseLevelOf({ width, height })),
      '0_0.webp',
    );
    await sharp(wholeMap)
      .resize(THUMBNAIL_SIZE, THUMBNAIL_SIZE, { fit: 'inside', withoutEnlargement: true })
      .webp()
      .toFile(join(work, THUMBNAIL_FILE));
    await copyFile(source, join(work, `original.${extension}`), constants.COPYFILE_FICLONE);
    const map: MapInfo = {
      version: MAP_FILE_VERSION,
      id,
      name: basename(source, extname(source)),
      width,
      height,
      importedAt: new Date().toISOString(),
      grid: DEFAULT_GRID,
    };
    writeJsonFile(join(work, MAP_INFO_FILE), map);
    // A folder already there is one whose map.json was unreadable; the fresh import replaces it.
    await rm(join(library, id), { recursive: true, force: true });
    await renameWhenReleased(work, join(library, id));
    return map;
  } catch (error) {
    await rm(work, { recursive: true, force: true, maxRetries: 10 });
    throw toImportError(error);
  } finally {
    stopWatching();
  }
}
