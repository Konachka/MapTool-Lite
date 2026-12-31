import type { GameState } from '@shared/game/state';

export const ARCHIVE_FORMAT = 'mtlite';
export const ARCHIVE_VERSION = 4;
export const MANIFEST_ENTRY = 'manifest.json';
export const STATE_ENTRY = 'state.json';
export const MAP_ARCHIVE_EXTENSIONS = ['png', 'jpg'] as const;

const MEBIBYTE = 1024 ** 2;
/** Unpacked bytes. Export obeys them too, so that it cannot write a file import would refuse. */
export const MAX_BYTES = {
  manifest: MEBIBYTE,
  state: 64 * MEBIBYTE,
  image: 20 * MEBIBYTE,
  map: 2048 * MEBIBYTE,
} as const;
export const MAX_ENTRIES = 10_000;

export type ArchiveFailure = 'notCampaign' | 'newerVersion' | 'damaged' | 'diskFull';

export class CampaignArchiveError extends Error {
  override readonly name = 'CampaignArchiveError';

  constructor(
    readonly reason: ArchiveFailure,
    options?: ErrorOptions,
  ) {
    super(`Campaign archive failed: ${reason}`, options);
  }
}

export const mapIdsOf = (state: GameState): ReadonlySet<string> =>
  new Set(Object.values(state.scenes).map((scene) => scene.mapId));

export const imageIdsOf = (state: GameState): ReadonlySet<string> =>
  new Set(
    [
      ...Object.values(state.tokens).map((token) => token.imageId),
      ...Object.values(state.creatures).map((creature) => creature.imageId),
      ...Object.values(state.handouts).map((handout) => handout.imageId),
      ...Object.values(state.characters).map((character) => character.portraitId),
    ].filter((id) => id !== null),
  );

const PERCENT = 100;

/** Reports only whole percents: a large file arrives in tens of thousands of chunks. */
export function countProgress(
  total: number,
  onProgress: (fraction: number) => void,
): (bytes: number) => void {
  let done = 0;
  let reported = 0;
  return (bytes) => {
    done += bytes;
    const percent = Math.min(PERCENT, Math.floor((done / total) * PERCENT));
    if (percent === reported) return;
    reported = percent;
    onProgress(percent / PERCENT);
  };
}
