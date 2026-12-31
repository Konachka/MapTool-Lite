/** The largest picture file that is accepted, before it is made smaller for storing. */
export const MAX_IMAGE_BYTES = 10 * 1024 ** 2;

export type ImageFailure = 'unsupported' | 'tooLarge' | 'diskFull' | 'unknown';

export type ImageResult =
  | { readonly status: 'stored'; readonly imageId: string }
  | { readonly status: 'failed'; readonly reason: ImageFailure };
