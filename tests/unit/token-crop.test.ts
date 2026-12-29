import { describe, expect, test } from 'vitest';
import {
  canZoom,
  constrainCrop,
  cropArea,
  initialCrop,
  panCrop,
  withZoomLevel,
  zoomCrop,
  zoomLevel,
  type Crop,
  type CropLimits,
} from '../../src/renderer/src/token-image/crop';

const PHOTO: CropLimits = { picture: { width: 1200, height: 800 }, transparent: false };
const CUTOUT: CropLimits = { ...PHOTO, transparent: true };
const MIDDLE = { x: 0.5, y: 0.5 };

const isFilled = ({ center, side }: Crop, { picture }: CropLimits): boolean =>
  center.x - side / 2 >= 0 &&
  center.y - side / 2 >= 0 &&
  center.x + side / 2 <= picture.width &&
  center.y + side / 2 <= picture.height;

describe('token crop', () => {
  test('starts with as much of the picture as fits', () => {
    expect(initialCrop(PHOTO)).toEqual({ center: { x: 600, y: 400 }, side: 800 });
    expect(initialCrop(CUTOUT)).toEqual({ center: { x: 600, y: 400 }, side: 1200 });
  });

  test('an opaque picture fills the frame whatever the user does', () => {
    const moves = [-5, -0.3, 0, 0.3, 5];
    for (const x of moves) {
      for (const y of moves) {
        for (const factor of [0.01, 0.5, 1, 3, 100]) {
          const zoomed = zoomCrop(initialCrop(PHOTO), PHOTO, factor, { x: 0.1, y: 0.9 });
          const panned = panCrop(zoomed, PHOTO, { x, y });
          expect(isFilled(panned, PHOTO)).toBe(true);
          expect(isFilled(zoomCrop(panned, PHOTO, 1 / factor, MIDDLE), PHOTO)).toBe(true);
        }
      }
    }
  });

  test('a transparent picture can be seen whole but not pushed out of the frame', () => {
    const { side, center } = panCrop(initialCrop(CUTOUT), CUTOUT, { x: 5, y: 5 });
    expect(side).toBe(1200);
    expect(center.x).toBe(600);
    expect(center.y + side / 2).toBeGreaterThanOrEqual(800);
    expect(center.y - side / 2).toBe(-400);
  });

  test('the picture follows the pointer', () => {
    const crop = constrainCrop({ center: { x: 600, y: 400 }, side: 400 }, PHOTO);
    expect(panCrop(crop, PHOTO, { x: 0.25, y: -0.25 }).center).toEqual({ x: 500, y: 500 });
  });

  test('zooming keeps the point under the cursor', () => {
    const crop: Crop = { center: { x: 600, y: 400 }, side: 400 };
    const anchor = { x: 0.25, y: 0.75 };
    const under = ({ center, side }: Crop): readonly number[] => [
      center.x + (anchor.x - 0.5) * side,
      center.y + (anchor.y - 0.5) * side,
    ];
    const zoomed = zoomCrop(crop, PHOTO, 2, anchor);
    expect(zoomed.side).toBe(200);
    expect(under(zoomed)).toEqual(under(crop));
  });

  test('zooming past the limit does not move the picture', () => {
    const closest = withZoomLevel(initialCrop(PHOTO), PHOTO, 1);
    expect(closest.side).toBeCloseTo(64);
    expect(zoomCrop(closest, PHOTO, 2, { x: 0, y: 0 }).center.x).toBeCloseTo(closest.center.x);
  });

  test('the slider position and the crop agree', () => {
    for (const level of [0, 0.25, 0.5, 1]) {
      expect(zoomLevel(withZoomLevel(initialCrop(PHOTO), PHOTO, level), PHOTO)).toBeCloseTo(level);
    }
  });

  test.each([
    { width: 1, height: 1 },
    { width: 40, height: 30 },
    { width: 1, height: 9000 },
  ])('a $width × $height picture cannot be zoomed and is cut out whole pixels', (picture) => {
    const limits = { picture, transparent: false };
    const crop = zoomCrop(initialCrop(limits), limits, 4, MIDDLE);
    const side = Math.min(picture.width, picture.height);
    expect(canZoom(limits)).toBe(false);
    expect(zoomLevel(crop, limits)).toBe(0);
    expect(cropArea(crop, limits).side).toBe(side);
  });

  test('rounding to whole pixels never reaches outside an opaque picture', () => {
    for (let step = 0; step <= 40; step += 1) {
      const zoomed = withZoomLevel(initialCrop(PHOTO), PHOTO, step / 40);
      const area = cropArea(panCrop(zoomed, PHOTO, { x: -9, y: 9 }), PHOTO);
      expect(Object.values(area).every(Number.isInteger)).toBe(true);
      expect(area.top).toBe(0);
      expect(area.left + area.side).toBe(1200);
    }
  });
});
