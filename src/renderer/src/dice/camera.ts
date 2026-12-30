import type { PerspectiveCamera } from 'three';
import { ARENA } from './simulate';

export const FIELD_OF_VIEW = 25;
const HALF_VIEW = Math.tan((FIELD_OF_VIEW * Math.PI) / 360);

/** Distance to the table at which the arena is in view even under its ceiling, where perspective shows the least. */
export const cameraHeight = (aspect: number): number =>
  ARENA.height + Math.max(ARENA.depth, ARENA.width / aspect) / 2 / HALF_VIEW;

/** Zoom and the place of the centre of the picture, in CSS pixels from the centre of the canvas. */
export interface DiceView {
  readonly zoom: number;
  readonly x: number;
  readonly y: number;
}

export const WHOLE_VIEW: DiceView = { zoom: 1, x: 0, y: 0 };

/** Shows an enlarged and shifted picture by narrowing what the camera sees; the perspective stays the same. */
export function applyView(
  camera: PerspectiveCamera,
  { zoom, x, y }: DiceView,
  { width, height }: { readonly width: number; readonly height: number },
): void {
  camera.position.z = cameraHeight(width / height);
  camera.setViewOffset(
    width,
    height,
    width / 2 - (width / 2 + x) / zoom,
    height / 2 - (height / 2 + y) / zoom,
    width / zoom,
    height / zoom,
  );
}
