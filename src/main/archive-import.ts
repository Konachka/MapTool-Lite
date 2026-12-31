import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { access, mkdir, mkdtemp, open, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { crc32 } from 'node:zlib';
import { openPromise, type Entry, type ZipFile } from 'yauzl';
import { z } from 'zod';
import { GameStateSchema, type GameState } from '@shared/game/state';
import type { MapInfo } from '@shared/maps';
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
import { deleteMap, PARTIAL_PREFIX } from './map-library';
import { renameWhenReleased } from './rename';

export interface ImportTarget {
  readonly mapsDirectory: string;
  /** Unpacking happens here in a `partial-` folder; one left by a crash can be deleted. */
  readonly imagesDirectory: string;
  /** Cuts a map into tiles; importing the same file twice is cheap. */
  readonly importMap: (source: string, onProgress: (fraction: number) => void) => Promise<MapInfo>;
}

const ManifestSchema = z.object({
  format: z.literal(ARCHIVE_FORMAT),
  version: z.int().positive(),
});

const ZIP_SIGNATURE = Buffer.from('PK\x03\x04', 'latin1');
/** Pictures barely shrink in a zip, so an archive that promises much more than its size is a bomb. */
const MAX_PICTURE_EXPANSION = 2;
/** Unpacking takes seconds and cutting tiles takes minutes. */
const UNPACKING_SHARE = 0.1;
/** With the extension it still fits the 255 bytes a Linux file name may have. */
const MAX_NAME_LENGTH = 60;
const BAD_MAP_REASONS: readonly unknown[] = ['unsupported', 'tooLarge', 'unreadable'];

// The only files an archive may hold besides the two JSON ones.
// With id = 64 lower-case hex digits: matches "maps/<id>.png" and "images/<id>.webp"; rejects "../maps/<id>.png" and "images/<id>.exe".
// https://regex101.com/?flavor=javascript&regex=%5E%28%3F%3Amaps%5C%2F%5B0-9a-f%5D%7B64%7D%5C.%28%3F%3Apng%7Cjpg%29%7Cimages%5C%2F%5B0-9a-f%5D%7B64%7D%5C.webp%29%24&flags=gm&testString=maps%2F0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.png%0Aimages%2F0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.webp%0A..%2Fmaps%2F0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.png%0Aimages%2F0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef.exe
const PICTURE_ENTRY = /^(?:maps\/[0-9a-f]{64}\.(?:png|jpg)|images\/[0-9a-f]{64}\.webp)$/;

// What a Windows file name may not contain, and the device names it may not be.
// Matches ":" in "Акт 1: Таверна" and "con" in "con"; finds nothing in "Таверна «У дракона»" and "console".
// https://regex101.com/?flavor=javascript&regex=%5B%3C%3E%3A%22%2F%5C%5C%7C%3F%2A%5Cp%7BC%7D%5D%7C%5E%28%3F%3Acon%7Cprn%7Caux%7Cnul%7Ccom%5Cd%7Clpt%5Cd%29%28%3F%3D%5C.%7C%24%29&flags=giu&testString=%D0%90%D0%BA%D1%82%201%3A%20%D0%A2%D0%B0%D0%B2%D0%B5%D1%80%D0%BD%D0%B0
const FORBIDDEN_IN_FILE_NAME = /[<>:"/\\|?*\p{C}]|^(?:con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/giu;

/** The library names a map after its file, so the file is given the name of the scene. */
const fileNameFor = (sceneName: string, id: string): string =>
  Array.from(sceneName.replace(FORBIDDEN_IN_FILE_NAME, '_'))
    .slice(0, MAX_NAME_LENGTH)
    .join('')
    .trim() || id;

const damaged = (cause: unknown): CampaignArchiveError =>
  new CampaignArchiveError('damaged', { cause });

/** Failures of the disk itself say nothing about the archive. */
const isSystemError = (error: unknown): boolean => error instanceof Error && 'syscall' in error;

async function startsLikeZip(path: string): Promise<boolean> {
  const file = await open(path);
  try {
    const { buffer } = await file.read(Buffer.alloc(ZIP_SIGNATURE.length));
    return buffer.equals(ZIP_SIGNATURE);
  } finally {
    await file.close();
  }
}

async function openArchive(source: string): Promise<ZipFile> {
  try {
    const zip = await openPromise(source, { autoClose: false });
    // Without a listener, a failure to close the file would end the application.
    return zip.on('error', (error) => {
      console.warn('Campaign archive', error);
    });
  } catch (error) {
    if (isSystemError(error)) throw error;
    // A file cut short by a broken download has lost its directory, which is at the end.
    throw new CampaignArchiveError((await startsLikeZip(source)) ? 'damaged' : 'notCampaign', {
      cause: error,
    });
  }
}

type Entries = ReadonlyMap<string, Entry>;

async function listEntries(zip: ZipFile, signal: AbortSignal): Promise<Entries> {
  if (zip.entryCount > MAX_ENTRIES) throw damaged('too many entries');
  const entries = new Map<string, Entry>();
  for await (const entry of zip.eachEntry()) {
    signal.throwIfAborted();
    if (entries.has(entry.fileName)) throw damaged(`duplicate entry ${entry.fileName}`);
    entries.set(entry.fileName, entry);
  }
  return entries;
}

/** Counts what really comes out: the size an archive declares cannot be trusted. */
const limitBytes = (limit: number, onBytes: (bytes: number) => void = () => undefined) =>
  async function* (chunks: AsyncIterable<Buffer>): AsyncGenerator<Buffer> {
    let size = 0;
    for await (const chunk of chunks) {
      size += chunk.length;
      if (size > limit) throw damaged(`an entry is larger than ${limit} bytes`);
      onBytes(chunk.length);
      yield chunk;
    }
  };

async function readJson(
  zip: ZipFile,
  entry: Entry,
  limit: number,
  signal: AbortSignal,
): Promise<unknown> {
  const chunks: Buffer[] = [];
  await pipeline(
    await zip.openReadStreamPromise(entry),
    limitBytes(limit),
    async (parts: AsyncIterable<Buffer>) => {
      for await (const part of parts) chunks.push(part);
    },
    { signal },
  );
  const content = Buffer.concat(chunks);
  if (crc32(content) !== entry.crc32) throw damaged(`${entry.fileName} fails its checksum`);
  return JSON.parse(content.toString('utf8'));
}

async function readState(zip: ZipFile, entries: Entries, signal: AbortSignal): Promise<GameState> {
  const manifestEntry = entries.get(MANIFEST_ENTRY);
  if (!manifestEntry) throw new CampaignArchiveError('notCampaign');
  const manifest = ManifestSchema.safeParse(
    await readJson(zip, manifestEntry, MAX_BYTES.manifest, signal),
  );
  if (!manifest.success) throw new CampaignArchiveError('notCampaign', { cause: manifest.error });
  if (manifest.data.version > ARCHIVE_VERSION) throw new CampaignArchiveError('newerVersion');

  // Checked after the version: a newer format may well have files unknown to this one.
  const isKnown = (name: string): boolean =>
    name === MANIFEST_ENTRY || name === STATE_ENTRY || PICTURE_ENTRY.test(name);
  const unknown = [...entries.keys()].find((name) => !isKnown(name));
  if (unknown !== undefined) throw damaged(`unexpected entry ${unknown}`);
  const stateEntry = entries.get(STATE_ENTRY);
  if (!stateEntry) throw damaged('no state');
  return GameStateSchema.parse(await readJson(zip, stateEntry, MAX_BYTES.state, signal));
}

interface PackedPicture {
  readonly id: string;
  readonly entry: Entry;
  readonly limit: number;
  /** Where it is unpacked. */
  readonly path: string;
}

function findMaps(state: GameState, entries: Entries, work: string): readonly PackedPicture[] {
  const scenes = Object.values(state.scenes).sort((a, b) => a.order - b.order);
  return [...mapIdsOf(state)].map((id) => {
    const extension = MAP_ARCHIVE_EXTENSIONS.find((type) => entries.has(`maps/${id}.${type}`));
    const entry = extension && entries.get(`maps/${id}.${extension}`);
    if (!entry) throw damaged(`no map ${id}`);
    const name = fileNameFor(scenes.find((scene) => scene.mapId === id)?.name ?? '', id);
    return { id, entry, limit: MAX_BYTES.map, path: join(work, id, `${name}.${extension}`) };
  });
}

const findImages = (state: GameState, entries: Entries, work: string): readonly PackedPicture[] =>
  [...imageIdsOf(state)].flatMap((id) => {
    const name = `${id}.webp`;
    const entry = entries.get(`images/${name}`);
    return entry ? [{ id, entry, limit: MAX_BYTES.image, path: join(work, name) }] : [];
  });

async function unpackPictures(
  zip: ZipFile,
  pictures: readonly PackedPicture[],
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<void> {
  const total = pictures.reduce((sum, { entry }) => sum + entry.uncompressedSize, 0);
  if (total > zip.fileSize * MAX_PICTURE_EXPANSION) throw damaged('unpacks to far too much');
  const count = countProgress(total, onProgress);
  for (const { id, entry, limit, path } of pictures) {
    await mkdir(dirname(path), { recursive: true });
    const hash = createHash('sha256');
    await pipeline(
      await zip.openReadStreamPromise(entry),
      limitBytes(limit, count),
      async function* (chunks: AsyncIterable<Buffer>) {
        for await (const chunk of chunks) {
          hash.update(chunk);
          yield chunk;
        }
      },
      createWriteStream(path, { flags: 'wx' }),
      { signal },
    );
    if (hash.digest('hex') !== id) throw damaged(`${entry.fileName} has other contents`);
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (hasErrorCode(error, FileErrorCode.Missing)) return false;
    throw error;
  }
}

async function cutMap(
  target: ImportTarget,
  path: string,
  onProgress: (fraction: number) => void,
): Promise<void> {
  try {
    await target.importMap(path, onProgress);
  } catch (error) {
    // Not `instanceof MapImportError`: importing its module would load sharp into the main process.
    const reason = error instanceof Error && 'reason' in error ? error.reason : undefined;
    if (reason === 'diskFull') throw new CampaignArchiveError('diskFull', { cause: error });
    if (BAD_MAP_REASONS.includes(reason)) throw damaged(error);
    throw error;
  }
}

async function importMaps(
  target: ImportTarget,
  maps: readonly PackedPicture[],
  added: string[],
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<void> {
  for (const [index, { id, path }] of maps.entries()) {
    signal.throwIfAborted();
    const isNew = !(await exists(join(target.mapsDirectory, id)));
    await cutMap(target, path, (fraction) => {
      onProgress((index + fraction) / maps.length);
    });
    if (isNew) added.push(id);
    await rm(path);
    onProgress((index + 1) / maps.length);
  }
  signal.throwIfAborted();
}

async function removeMaps(library: string, ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    try {
      await deleteMap(library, id);
    } catch (error) {
      console.warn(`Map ${id} of an unfinished campaign import stays in the library`, error);
    }
  }
}

/** Temporary files are on the same disk as the final ones, so a move is a rename. */
async function addImages(directory: string, images: readonly PackedPicture[]): Promise<void> {
  for (const { id, path } of images) {
    const destination = join(directory, `${id}.webp`);
    if (!(await exists(destination))) await renameWhenReleased(path, destination);
  }
}

const mapTable = <TEntity>(
  table: Readonly<Record<string, TEntity>>,
  change: (entity: TEntity) => TEntity,
): Readonly<Record<string, TEntity>> =>
  Object.fromEntries(Object.entries(table).map(([key, entity]) => [key, change(entity)]));

function adaptState(state: GameState, images: ReadonlySet<string>): GameState {
  const known = (id: string | null): string | null => (id && images.has(id) ? id : null);
  return {
    ...state,
    tokens: mapTable(state.tokens, (token) => ({ ...token, imageId: known(token.imageId) })),
    creatures: mapTable(state.creatures, (creature) => ({
      ...creature,
      imageId: known(creature.imageId),
    })),
    characters: mapTable(state.characters, (character) => ({
      ...character,
      portraitId: known(character.portraitId),
    })),
    // Unlike a token, one of these is nothing without its picture.
    handouts: Object.fromEntries(
      Object.entries(state.handouts).filter(([, { imageId }]) => images.has(imageId)),
    ),
    players: mapTable(state.players, (player) => ({
      ...player,
      online: false,
      loadedSceneId: null,
    })),
  };
}

interface UnpackedCampaign {
  readonly state: GameState;
  readonly maps: readonly PackedPicture[];
  readonly images: readonly PackedPicture[];
}

/** Reads and checks everything, so that a damaged archive fails before the library is touched. */
async function unpackCampaign(
  zip: ZipFile,
  work: string,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<UnpackedCampaign> {
  try {
    const entries = await listEntries(zip, signal);
    const state = await readState(zip, entries, signal);
    const maps = findMaps(state, entries, work);
    const images = findImages(state, entries, work);
    await unpackPictures(zip, [...maps, ...images], onProgress, signal);
    return { state, maps, images };
  } catch (error) {
    if (error instanceof CampaignArchiveError || isSystemError(error)) throw error;
    throw damaged(error);
  }
}

async function installCampaign(
  { state, maps, images }: UnpackedCampaign,
  target: ImportTarget,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<GameState> {
  const added: string[] = [];
  try {
    await importMaps(target, maps, added, onProgress, signal);
    await addImages(target.imagesDirectory, images);
  } catch (error) {
    await removeMaps(target.mapsDirectory, added);
    throw error;
  }
  return adaptState(state, new Set(images.map(({ id }) => id)));
}

/**
 * Archives come from other people, so nothing in one is trusted. A failed or cancelled import
 * leaves neither maps nor pictures behind. Cancelling waits for a running `importMap` to end.
 */
export async function importCampaign(
  source: string,
  target: ImportTarget,
  onProgress: (fraction: number) => void = () => undefined,
  signal: AbortSignal = new AbortController().signal,
): Promise<GameState> {
  signal.throwIfAborted();
  const zip = await openArchive(source);
  try {
    await mkdir(target.mapsDirectory, { recursive: true });
    await mkdir(target.imagesDirectory, { recursive: true });
    const work = await mkdtemp(join(target.imagesDirectory, PARTIAL_PREFIX));
    try {
      const onUnpacked = (fraction: number): void => {
        onProgress(fraction * UNPACKING_SHARE);
      };
      const onInstalled = (fraction: number): void => {
        onProgress(UNPACKING_SHARE + fraction * (1 - UNPACKING_SHARE));
      };
      const unpacked = await unpackCampaign(zip, work, onUnpacked, signal);
      const state = await installCampaign(unpacked, target, onInstalled, signal);
      onProgress(1);
      return state;
    } finally {
      await rm(work, { recursive: true, force: true, maxRetries: 10 });
    }
  } catch (error) {
    signal.throwIfAborted();
    if (hasErrorCode(error, FileErrorCode.DiskFull)) {
      throw new CampaignArchiveError('diskFull', { cause: error });
    }
    throw error;
  } finally {
    zip.close();
  }
}
