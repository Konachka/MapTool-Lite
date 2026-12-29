import { ARENA } from './simulate';

export const FIELD_OF_VIEW = 25;
const HALF_VIEW = Math.tan((FIELD_OF_VIEW * Math.PI) / 360);

/** Distance to the table at which the arena is in view even under its ceiling, where perspective shows the least. */
export const cameraHeight = (aspect: number): number =>
  ARENA.height + Math.max(ARENA.depth, ARENA.width / aspect) / 2 / HALF_VIEW;
