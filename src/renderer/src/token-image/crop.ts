import { clamp, type Point, type Size } from '@shared/geometry';

/** The square part of the picture that the token shows, in pixels of the picture. */
export interface Crop {
  readonly center: Point;
  readonly side: number;
}

export interface CropArea {
  readonly left: number;
  readonly top: number;
  readonly side: number;
}

export interface CropLimits {
  readonly picture: Size;
  /** A transparent picture may leave a part of the frame empty, an opaque one must fill it. */
  readonly transparent: boolean;
}

/** Fewer pixels than this turn into an unrecognisable blur on the map. */
const SMALLEST_SIDE = 64;

const sideRange = ({
  picture,
  transparent,
}: CropLimits): { readonly min: number; readonly max: number } => {
  const max = (transparent ? Math.max : Math.min)(picture.width, picture.height);
  return { min: Math.min(SMALLEST_SIDE, max), max };
};

/** Along an axis where the frame is longer than the picture, the picture stays inside the frame. */
const constrainAxis = (center: number, side: number, length: number): number =>
  clamp(center, Math.min(side / 2, length - side / 2), Math.max(side / 2, length - side / 2));

export function constrainCrop({ center, side }: Crop, limits: CropLimits): Crop {
  const { min, max } = sideRange(limits);
  const allowed = clamp(side, min, max);
  return {
    side: allowed,
    center: {
      x: constrainAxis(center.x, allowed, limits.picture.width),
      y: constrainAxis(center.y, allowed, limits.picture.height),
    },
  };
}

/** As much of the picture as the limits allow, in the middle. */
export const initialCrop = (limits: CropLimits): Crop => ({
  center: { x: limits.picture.width / 2, y: limits.picture.height / 2 },
  side: sideRange(limits).max,
});

/** Moves the picture, not the frame. `delta` is a fraction of the frame. */
export const panCrop = ({ center, side }: Crop, limits: CropLimits, delta: Point): Crop =>
  constrainCrop(
    { side, center: { x: center.x - delta.x * side, y: center.y - delta.y * side } },
    limits,
  );

/**
 * Enlarges the picture `factor` times. The point under `anchor`, a fraction of the frame, stays in
 * place unless the picture would leave the frame.
 */
export function zoomCrop(crop: Crop, limits: CropLimits, factor: number, anchor: Point): Crop {
  const { side } = constrainCrop({ ...crop, side: crop.side / factor }, limits);
  const shift = crop.side - side;
  return constrainCrop(
    {
      side,
      center: {
        x: crop.center.x + (anchor.x - 0.5) * shift,
        y: crop.center.y + (anchor.y - 0.5) * shift,
      },
    },
    limits,
  );
}

/** From 0, the whole picture, to 1, the closest view; equal steps enlarge equally many times. */
export function zoomLevel({ side }: Crop, limits: CropLimits): number {
  const { min, max } = sideRange(limits);
  return max > min ? Math.log(max / side) / Math.log(max / min) : 0;
}

export function withZoomLevel(crop: Crop, limits: CropLimits, level: number): Crop {
  const { min, max } = sideRange(limits);
  return constrainCrop({ ...crop, side: max * (min / max) ** level }, limits);
}

export const canZoom = (limits: CropLimits): boolean => {
  const { min, max } = sideRange(limits);
  return max > min;
};

/** Whole pixels, so that a small picture is copied exactly rather than smoothed. */
export function cropArea(crop: Crop, limits: CropLimits): CropArea {
  const side = Math.max(1, Math.round(crop.side));
  const { center } = constrainCrop({ ...crop, side }, limits);
  return { left: Math.round(center.x - side / 2), top: Math.round(center.y - side / 2), side };
}
