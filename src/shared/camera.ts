import { clamp, type Point, type Size } from './geometry';

/** World units are pixels of the original map image; `scale` is screen pixels per world unit. */
export interface Camera {
  readonly center: Point;
  readonly scale: number;
}

export const MAX_SCALE = 8;
const FIT_MARGIN = 0.95;
const SMALLEST_SCALE_RELATIVE_TO_FIT = 0.5;

export const screenToWorld = (camera: Camera, viewport: Size, point: Point): Point => ({
  x: camera.center.x + (point.x - viewport.width / 2) / camera.scale,
  y: camera.center.y + (point.y - viewport.height / 2) / camera.scale,
});

export const worldToScreen = (camera: Camera, viewport: Size, point: Point): Point => ({
  x: (point.x - camera.center.x) * camera.scale + viewport.width / 2,
  y: (point.y - camera.center.y) * camera.scale + viewport.height / 2,
});

export const fitCamera = (map: Size, viewport: Size): Camera => ({
  center: { x: map.width / 2, y: map.height / 2 },
  scale: Math.min(
    MAX_SCALE,
    FIT_MARGIN * Math.min(viewport.width / map.width, viewport.height / map.height),
  ),
});

/** Keeps the centre over the map, so the map can never be lost off screen. */
export const constrainCamera = (camera: Camera, map: Size, viewport: Size): Camera => ({
  center: {
    x: clamp(camera.center.x, 0, map.width),
    y: clamp(camera.center.y, 0, map.height),
  },
  scale: clamp(
    camera.scale,
    fitCamera(map, viewport).scale * SMALLEST_SCALE_RELATIVE_TO_FIT,
    MAX_SCALE,
  ),
});

export const panBy = (camera: Camera, screenDelta: Point): Camera => ({
  ...camera,
  center: {
    x: camera.center.x - screenDelta.x / camera.scale,
    y: camera.center.y - screenDelta.y / camera.scale,
  },
});

/** Zooms so that the world point under `anchor` stays under it. */
export function zoomAt(
  camera: Camera,
  map: Size,
  viewport: Size,
  anchor: Point,
  factor: number,
): Camera {
  const { scale } = constrainCamera({ ...camera, scale: camera.scale * factor }, map, viewport);
  const fixed = screenToWorld(camera, viewport, anchor);
  return {
    scale,
    center: {
      x: fixed.x - (anchor.x - viewport.width / 2) / scale,
      y: fixed.y - (anchor.y - viewport.height / 2) / scale,
    },
  };
}
