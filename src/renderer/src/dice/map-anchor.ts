import type { Point, Size } from '@shared/geometry';
import { WHOLE_VIEW, type DiceView } from './camera';

/** The part of the map view that dice need in order to lie on the map. */
export interface MapPlace {
  readonly camera: { readonly center: Point; readonly scale: number };
  readonly viewport: Size;
  readonly toScreen: (point: Point) => Point;
}

/** Width of a cell on the screen at which dice are thrown in their full size. */
const FULL_SIZE_CELL = 75;
/** Smaller dice could not be read. */
const SMALLEST = 0.4;

/**
 * Remembers where on the map a roll was made. The result tells how to show those dice after the
 * map has been moved or zoomed. They are never thrown larger than the screen has room for, but
 * grow beyond that when somebody zooms in on them.
 */
export function anchorDice(map: MapPlace, cell: number): () => DiceView {
  const { center, scale } = map.camera;
  const thrown = Math.min(1, Math.max(SMALLEST, (cell * scale) / FULL_SIZE_CELL));
  return () => {
    const { x, y } = map.toScreen(center);
    const { width, height } = map.viewport;
    if (!width || !height) return WHOLE_VIEW;
    const zoom = Math.max(SMALLEST, (thrown * map.camera.scale) / scale);
    return { zoom, x: x - width / 2, y: y - height / 2 };
  };
}
