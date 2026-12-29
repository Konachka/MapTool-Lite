import { createReadStream, createWriteStream } from 'node:fs';
import { rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';
import type { GameState } from '@shared/game/state';
import {
  ARCHIVE_FORMAT,
  ARCHIVE_VERSION,
  CampaignArchiveError,
  countProgress,
  imageIdsOf,
  MANIFEST_ENTRY,
  MAP_ARCHIVE_EXTENSIONS,
  mapIdsOf,
  MAX_BYTES,
  MAX_ENTRIES,
  STATE_ENTRY,
} from './archive-format';
import { FileErrorCode, hasErrorCode } from './errors';
import { renameWhenReleased } from './rename';

export interface ArchiveSource {
  readonly state: GameState;
  readonly mapsDirectory: string;
  /** Pictures of tokens and portraits, named `<sha256>.webp`. */
  readonly imagesDirectory: string;
}

interface PackedFile {
  readonly id: string;
  readonly entry: string;
  readonly path: string;
  readonly size: number;
}

async function findFile(
  id: string,
  entry: string,
  path: string,
  limit: number,
): Promise<PackedFile | undefined> {
  try {
    const { size } = await stat(path);
    if (size > limit) throw new RangeError(`${path} is too large for a campaign archive`);
    return { id, entry, path, size };
  } catch (error) {
    if (hasErrorCode(error, FileErrorCode.Missing)) return undefined;
    throw error;
  }
}

async function findMap(library: string, id: string): Promise<PackedFile | undefined> {
  const candidates = await Promise.all(
    MAP_ARCHIVE_EXTENSIONS.map((extension) =>
      findFile(
        id,
        `maps/${id}.${extension}`,
        join(library, id, `original.${extension}`),
        MAX_BYTES.map,
      ),
    ),
  );
  return candidates.find((file) => file !== undefined);
}

const filterTable = <TEntity>(
  table: Readonly<Record<string, TEntity>>,
  keep: (entity: TEntity) => boolean,
): Readonly<Record<string, TEntity>> =>
  Object.fromEntries(Object.entries(table).filter(([, entity]) => keep(entity)));

/** A scene without its map cannot be opened, and import refuses an archive that has one. */
function dropScenesWithoutMap(state: GameState, packedMaps: ReadonlySet<string>): GameState {
  const dropped = new Set(
    Object.values(state.scenes)
      .filter((scene) => !packedMaps.has(scene.mapId))
      .map((scene) => scene.id),
  );
  if (!dropped.size) return state;
  console.warn('Scenes left out of the archive because their maps are missing', [...dropped]);
  return {
    ...state,
    campaign: Object.fromEntries(
      Object.entries(state.campaign).map(([key, campaign]) => [
        key,
        campaign.activeSceneId && dropped.has(campaign.activeSceneId)
          ? { ...campaign, activeSceneId: null }
          : campaign,
      ]),
    ),
    scenes: filterTable(state.scenes, (scene) => !dropped.has(scene.id)),
    tokens: filterTable(state.tokens, (token) => !dropped.has(token.sceneId)),
    fog: filterTable(state.fog, (stroke) => !dropped.has(stroke.sceneId)),
  };
}

async function writeArchive(
  state: Buffer,
  files: readonly PackedFile[],
  path: string,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<void> {
  // yazl neither closes its inputs nor stops when one of them or the output fails.
  const failure = new AbortController();
  const stop = AbortSignal.any([signal, failure.signal]);
  const fail = (error: unknown): void => {
    failure.abort(error);
  };
  const zip = new ZipFile();
  zip.on('error', fail);
  zip.addBuffer(
    Buffer.from(JSON.stringify({ format: ARCHIVE_FORMAT, version: ARCHIVE_VERSION })),
    MANIFEST_ENTRY,
  );
  zip.addBuffer(state, STATE_ENTRY);
  for (const file of files) {
    zip.addReadStreamLazy(file.entry, { size: file.size, compress: false }, (provide) => {
      provide(null, createReadStream(file.path, { signal: stop }).on('error', fail));
    });
  }
  zip.end();

  const total = files.reduce((sum, { size }) => sum + size, state.length);
  const count = countProgress(total, onProgress);
  // Flushed so that a power cut after the rename cannot leave an empty file in place of the old one.
  const output = createWriteStream(path, { flush: true });
  try {
    await pipeline(
      zip.outputStream,
      async function* (chunks: AsyncIterable<string | Buffer>) {
        for await (const chunk of chunks) {
          count(chunk.length);
          yield chunk;
        }
      },
      output,
      { signal: stop },
    );
  } catch (error) {
    stop.throwIfAborted();
    throw error;
  } finally {
    fail(new Error('The archive is closed'));
    // Windows cannot be relied on to delete a file that is still open.
    if (!output.closed) {
      await new Promise<void>((resolve) => {
        output.once('close', () => {
          resolve();
        });
      });
    }
  }
}

/**
 * Replaces `target` only with a complete archive. Missing pictures are left out, and so are scenes
 * whose map is missing, together with their tokens and fog.
 */
export async function exportCampaign(
  source: ArchiveSource,
  target: string,
  onProgress: (fraction: number) => void = () => undefined,
  signal: AbortSignal = new AbortController().signal,
): Promise<void> {
  signal.throwIfAborted();
  const maps = (
    await Promise.all([...mapIdsOf(source.state)].map((id) => findMap(source.mapsDirectory, id)))
  ).filter((file) => file !== undefined);
  const state = dropScenesWithoutMap(source.state, new Set(maps.map(({ id }) => id)));
  const imageIds = [...imageIdsOf(state)];
  const images = (
    await Promise.all(
      imageIds.map((id) =>
        findFile(
          id,
          `images/${id}.webp`,
          join(source.imagesDirectory, `${id}.webp`),
          MAX_BYTES.image,
        ),
      ),
    )
  ).filter((file) => file !== undefined);
  if (images.length < imageIds.length) {
    console.warn(`${imageIds.length - images.length} missing pictures left out of the archive`);
  }

  const files = [...maps, ...images];
  const json = Buffer.from(JSON.stringify(state));
  if (json.length > MAX_BYTES.state || files.length + 2 > MAX_ENTRIES) {
    throw new RangeError('The campaign is too large for an archive');
  }

  const temporary = `${target}.tmp`;
  try {
    await writeArchive(json, files, temporary, onProgress, signal);
    signal.throwIfAborted();
    await renameWhenReleased(temporary, target);
    onProgress(1);
  } catch (error) {
    await rm(temporary, { force: true });
    if (hasErrorCode(error, FileErrorCode.DiskFull)) {
      throw new CampaignArchiveError('diskFull', { cause: error });
    }
    throw error;
  }
}
