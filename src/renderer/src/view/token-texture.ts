import { Texture } from 'pixi.js';
import { assetUrl } from '@shared/assets';
import type { Token } from '@shared/game/state';

export type TokenLook = Pick<Token, 'imageId' | 'shape' | 'frameColor' | 'name'>;

const SIDE = 256;
const FRAME = 12;
const CORNER = 28;
const PLACEHOLDER = '#2f3d38';
const LETTER_COLOR = '#ece6d6';
const LETTER_FONT = '600 120px "Segoe UI", system-ui, sans-serif';

/** Everything that shows in the texture; tokens with the same key share one. */
export const lookKey = ({ imageId, shape, frameColor, name }: TokenLook): string =>
  `${shape}/${frameColor}/${imageId ?? `letter:${firstLetter(name)}`}`;

const firstLetter = (name: string): string => Array.from(name.trim())[0]?.toUpperCase() ?? '?';

const outline = (
  context: OffscreenCanvasRenderingContext2D,
  look: TokenLook,
  inset: number,
): void => {
  const side = SIDE - 2 * inset;
  context.beginPath();
  if (look.shape === 'circle') context.arc(SIDE / 2, SIDE / 2, side / 2, 0, 2 * Math.PI);
  else context.roundRect(inset, inset, side, side, CORNER - inset);
};

async function loadImage(imageId: string): Promise<ImageBitmap | undefined> {
  try {
    const response = await fetch(assetUrl({ kind: 'image', imageId }));
    if (!response.ok) throw new Error(`The picture answered ${response.status}`);
    return await createImageBitmap(await response.blob());
  } catch (error) {
    // The token stays usable with a letter instead of its picture.
    console.warn(`Token picture ${imageId} is missing`, error);
    return undefined;
  }
}

/** Draws picture, mask and frame once, so that on the map a token is a single plain sprite. */
export async function createTokenTexture(look: TokenLook): Promise<Texture> {
  const image = look.imageId ? await loadImage(look.imageId) : undefined;
  const canvas = new OffscreenCanvas(SIDE, SIDE);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas');
  context.save();
  outline(context, look, FRAME / 2);
  context.clip();
  if (image) {
    context.imageSmoothingQuality = 'high';
    const scale = Math.max(SIDE / image.width, SIDE / image.height);
    const [width, height] = [image.width * scale, image.height * scale];
    context.drawImage(image, (SIDE - width) / 2, (SIDE - height) / 2, width, height);
    image.close();
  } else {
    context.fillStyle = PLACEHOLDER;
    context.fillRect(0, 0, SIDE, SIDE);
    context.fillStyle = LETTER_COLOR;
    context.font = LETTER_FONT;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(firstLetter(look.name), SIDE / 2, SIDE / 2);
  }
  context.restore();
  outline(context, look, FRAME / 2);
  context.lineWidth = FRAME;
  context.strokeStyle = look.frameColor;
  context.stroke();
  const texture = Texture.from(canvas.transferToImageBitmap());
  // Without smaller copies a token on a distant map turns into noise.
  texture.source.autoGenerateMipmaps = true;
  texture.source.updateMipmaps();
  return texture;
}
