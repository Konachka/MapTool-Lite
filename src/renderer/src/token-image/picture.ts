import type { Size } from '@shared/geometry';
import type { CropArea, CropLimits } from './crop';

export type PictureFailure = 'unsupported' | 'tooLarge';

export class PictureError extends Error {
  override readonly name = 'PictureError';

  constructor(
    readonly reason: PictureFailure,
    options?: ErrorOptions,
  ) {
    super(`Picture was not opened: ${reason}`, options);
  }
}

export interface Picture extends CropLimits {
  readonly original: ImageBitmap;
  /** A smaller copy: redrawing 40 megapixels on each mouse move would freeze the window. */
  readonly reduced: ImageBitmap;
}

const MAX_PIXELS = 40_000_000;
const REDUCED_SIDE = 2048;
const TRANSPARENCY_SAMPLE_SIDE = 256;
/** Slightly below 255, because scaling an opaque picture can round its opacity down. */
const OPAQUE_ALPHA = 250;
const RGBA_CHANNELS = 4;
const TOKEN_SIDE = 512;
const TOKEN_FORMAT = { type: 'image/webp', quality: 0.92 } as const;

const fitInside = ({ width, height }: Size, side: number): Size => {
  const scale = Math.min(1, side / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
};

/** An image element reads the size from the header, before anything large is unpacked. */
async function readSize(file: Blob): Promise<Size> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<Size>((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        resolve({ width: image.naturalWidth, height: image.naturalHeight });
      };
      image.onerror = () => {
        reject(new PictureError('unsupported'));
      };
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function hasTransparency(bitmap: ImageBitmap): boolean {
  const { width, height } = fitInside(bitmap, TRANSPARENCY_SAMPLE_SIDE);
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No 2D canvas');
  context.drawImage(bitmap, 0, 0, width, height);
  return context
    .getImageData(0, 0, width, height)
    .data.some(
      (value, index) => index % RGBA_CHANNELS === RGBA_CHANNELS - 1 && value < OPAQUE_ALPHA,
    );
}

async function decode(file: Blob, options: ImageBitmapOptions = {}): Promise<ImageBitmap> {
  try {
    // Phones store photos sideways together with a note on how to turn them.
    return await createImageBitmap(file, { imageOrientation: 'from-image', ...options });
  } catch (error) {
    throw new PictureError('unsupported', { cause: error });
  }
}

/** The caller must release the result with `closePicture`. */
export async function openPicture(file: Blob): Promise<Picture> {
  const size = await readSize(file);
  if (size.width * size.height > MAX_PIXELS) throw new PictureError('tooLarge');
  const original = await decode(file);
  try {
    const { width, height } = fitInside(original, REDUCED_SIDE);
    const reduced =
      width < original.width
        ? await createImageBitmap(original, {
            resizeWidth: width,
            resizeHeight: height,
            resizeQuality: 'medium',
          })
        : original;
    return {
      original,
      reduced,
      picture: { width: original.width, height: original.height },
      transparent: hasTransparency(reduced),
    };
  } catch (error) {
    original.close();
    throw error;
  }
}

export function closePicture({ original, reduced }: Picture): void {
  original.close();
  reduced.close();
}

/** Fills a square canvas of `side` pixels with the area; outside the picture it stays empty. */
export function drawArea(
  context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  { original, reduced }: Picture,
  area: CropArea,
  side: number,
): void {
  const ratio = reduced.width / original.width;
  const source = area.side * ratio >= side ? reduced : original;
  const scale = source === reduced ? ratio : 1;
  context.clearRect(0, 0, side, side);
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    source,
    area.left * scale,
    area.top * scale,
    area.side * scale,
    area.side * scale,
    0,
    0,
    side,
    side,
  );
}

/** WebP, or PNG where the browser cannot write WebP. Never larger than the area itself. */
export async function renderToken(picture: Picture, area: CropArea): Promise<Blob> {
  const side = Math.min(TOKEN_SIDE, area.side);
  const canvas = new OffscreenCanvas(side, side);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas');
  drawArea(context, picture, area, side);
  return await canvas.convertToBlob(TOKEN_FORMAT);
}
