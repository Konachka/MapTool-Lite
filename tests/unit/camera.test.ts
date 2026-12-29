import { describe, expect, test } from 'vitest';
import {
  constrainCamera,
  fitCamera,
  MAX_SCALE,
  panBy,
  screenToWorld,
  worldToScreen,
  zoomAt,
  type Camera,
} from '@shared/camera';

const viewport = { width: 1920, height: 1080 };
const map = { width: 16384, height: 8192 };
const camera: Camera = { center: { x: 5000, y: 3000 }, scale: 0.37 };

describe('camera', () => {
  test('screen and world conversions are inverse', () => {
    const point = { x: 123, y: 987 };
    const back = worldToScreen(camera, viewport, screenToWorld(camera, viewport, point));
    expect(back.x).toBeCloseTo(point.x);
    expect(back.y).toBeCloseTo(point.y);
  });

  test.each([{ factor: 1.2 }, { factor: 0.8 }, { factor: 1000 }])(
    'zooming by $factor keeps the point under the cursor',
    ({ factor }) => {
      const anchor = { x: 300, y: 200 };
      const before = screenToWorld(camera, viewport, anchor);
      const after = screenToWorld(zoomAt(camera, map, viewport, anchor, factor), viewport, anchor);
      expect(after.x).toBeCloseTo(before.x);
      expect(after.y).toBeCloseTo(before.y);
    },
  );

  test('panning moves the map with the cursor', () => {
    const moved = panBy(camera, { x: 37, y: 0 });
    expect(moved.center.x).toBeCloseTo(4900);
  });

  test('fit shows the whole map', () => {
    const fitted = fitCamera(map, viewport);
    const corner = worldToScreen(fitted, viewport, { x: 0, y: 0 });
    expect(corner.x).toBeGreaterThanOrEqual(0);
    expect(corner.y).toBeGreaterThanOrEqual(0);
  });

  test('the map cannot be lost or zoomed without limit', () => {
    const lost = { center: { x: -99_999, y: 99_999 }, scale: 1e6 };
    expect(constrainCamera(lost, map, viewport)).toEqual({
      center: { x: 0, y: map.height },
      scale: MAX_SCALE,
    });
  });
});
