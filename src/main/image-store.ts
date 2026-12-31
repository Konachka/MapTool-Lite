import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp, { type Metadata } from 'sharp';
import { ImageIdSchema } from '@shared/game/state';
import { MAX_IMAGE_BYTES, type ImageResult } from '@shared/images';
import { FileErrorCode, hasErrorCode } from './errors';
import { PARTIAL_PREFIX } from './map-library';
import { renameWhenReleased } from './rename';

export class ImageStoreError extends Error {
  override readonly name = 'ImageStoreError';

  constructor(
    readonly reason: 'unsupported' | 'tooLarge' | 'diskFull',
    options?: ErrorOptions,
  ) {
    super(`Image was not stored: ${reason}`, options);
  }
}

const MAX_PIXELS = 40_000_000;
/** Pixels: a token stays small on any screen, a picture shown to the players fills theirs. */
const MAX_STORED_SIDE = { token: 512, handout: 2048 } as const;
type Purpose = keyof typeof MAX_STORED_SIDE;
const STORED_WEBP = { quality: 90 } as const;

interface Signature {
  readonly offset: number;
  readonly bytes: readonly number[];
}

const PNG: Signature = { offset: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] };
const JPEG: Signature = { offset: 0, bytes: [0xff, 0xd8, 0xff] };
/** "RIFF", four bytes of length, "WEBP". */
const WEBP_CONTAINER: Signature = { offset: 0, bytes: [0x52, 0x49, 0x46, 0x46] };
const WEBP_TYPE: Signature = { offset: 8, bytes: [0x57, 0x45, 0x42, 0x50] };
const SUPPORTED: readonly (readonly Signature[])[] = [[PNG], [JPEG], [WEBP_CONTAINER, WEBP_TYPE]];

// libvips keeps recently used files open, and Windows refuses to move or delete an open file.
sharp.cache(false);

/**
 * Asked before libvips sees the data: it would also open SVG, TIFF and others, and their parsers
 * need not be exposed to strangers.
 */
const isSupported = (data: Uint8Array): boolean =>
  SUPPORTED.some((signatures) =>
    signatures.every(({ offset, bytes }) =>
      bytes.every((byte, index) => data[offset + index] === byte),
    ),
  );

async function readMetadata(data: Uint8Array): Promise<Metadata> {
  try {
    return await sharp(data).metadata();
  } catch (error) {
    throw new ImageStoreError('unsupported', { cause: error });
  }
}

/** Drawing the picture anew also drops its metadata, such as the place where a photo was taken. */
async function encode(data: Uint8Array, side: number): Promise<Buffer> {
  try {
    return await sharp(data, { limitInputPixels: MAX_PIXELS })
      .autoOrient()
      .resize(side, side, { fit: 'inside', withoutEnlargement: true })
      .webp(STORED_WEBP)
      .toBuffer();
  } catch (error) {
    throw new ImageStoreError('unsupported', { cause: error });
  }
}

/** The size is compared too, so a file cut short by a power failure gets written again. */
async function isStored(path: string, size: number): Promise<boolean> {
  try {
    return (await stat(path)).size === size;
  } catch (error) {
    if (hasErrorCode(error, FileErrorCode.Missing)) return false;
    throw error;
  }
}

export const imagePath = (directory: string, id: string): string =>
  join(directory, `${ImageIdSchema.parse(id)}.webp`);

async function store(directory: string, id: string, image: Buffer): Promise<void> {
  await mkdir(directory, { recursive: true });
  const path = imagePath(directory, id);
  if (await isStored(path, image.byteLength)) return;
  const partial = join(directory, `${PARTIAL_PREFIX}${randomUUID()}`);
  try {
    await writeFile(partial, image);
    await renameWhenReleased(partial, path);
  } catch (error) {
    await rm(partial, { force: true, maxRetries: 10 });
    // On Windows the rename fails when a parallel save of the same picture is already being read.
    if (!(await isStored(path, image.byteLength))) throw error;
  }
}

/**
 * Checks and re-encodes whatever a player sent; the id is the sha256 of the stored file.
 * Disk trouble other than a full disk is thrown as it came.
 */
export async function saveImage(
  directory: string,
  data: Uint8Array,
  purpose: Purpose = 'token',
): Promise<string> {
  if (data.byteLength > MAX_IMAGE_BYTES) throw new ImageStoreError('tooLarge');
  if (!isSupported(data)) throw new ImageStoreError('unsupported');
  const { width, height } = await readMetadata(data);
  if (width * height > MAX_PIXELS) throw new ImageStoreError('tooLarge');

  const image = await encode(data, MAX_STORED_SIDE[purpose]);
  const id = createHash('sha256').update(image).digest('hex');
  try {
    await store(directory, id, image);
  } catch (error) {
    if (hasErrorCode(error, FileErrorCode.DiskFull)) {
      throw new ImageStoreError('diskFull', { cause: error });
    }
    throw error;
  }
  return id;
}

/** Says what was wrong instead of throwing: an error loses its reason on the way to the window. */
export async function saveHandoutImage(directory: string, data: Uint8Array): Promise<ImageResult> {
  try {
    return { status: 'stored', imageId: await saveImage(directory, data, 'handout') };
  } catch (error) {
    if (error instanceof ImageStoreError) return { status: 'failed', reason: error.reason };
    console.error('A picture to show was not stored', error);
    return { status: 'failed', reason: 'unknown' };
  }
}
