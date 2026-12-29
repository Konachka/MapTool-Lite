import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { AssetAddress } from '@shared/assets';
import { assetPath } from '@shared/assets';
import { FileErrorCode, hasErrorCode } from '../errors';

/** Finds the bytes of a picture, or undefined when there is none for this viewer. */
export type AssetSource = (asset: AssetAddress) => Promise<Uint8Array | undefined>;

const readIfPresent = async (path: string): Promise<Uint8Array | undefined> => {
  try {
    return await readFile(path);
  } catch (error) {
    if (hasErrorCode(error, FileErrorCode.Missing)) return undefined;
    throw error;
  }
};

export const localAssets =
  (directory: string): AssetSource =>
  (asset) =>
    readIfPresent(join(directory, assetPath(asset)));

/** Names are hashes of the content, so what was downloaded once never becomes outdated. */
export const cachedAssets =
  (cache: string, fetchAsset: (path: string) => Promise<Uint8Array | undefined>): AssetSource =>
  async (asset) => {
    const path = join(cache, assetPath(asset));
    const cached = await readIfPresent(path);
    if (cached?.length) return cached;
    const data = await fetchAsset(assetPath(asset));
    if (!data) return undefined;
    try {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, data);
    } catch (error) {
      // A full disk costs a second download later, not the picture now.
      console.warn('A picture was not cached', error);
    }
    return data;
  };
