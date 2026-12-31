import type { Point } from '../geometry';
import { distanceToPath } from './fog';
import type { Drawing, GameState } from './state';

export const sceneDrawings = (state: GameState, sceneId: string): readonly Drawing[] =>
  Object.values(state.drawings)
    .filter((drawing) => drawing.sceneId === sceneId)
    .sort((a, b) => a.order - b.order);

/** Whether a line passes within `reach` of the point. */
export const touches = ({ points, width }: Drawing, point: Point, reach: number): boolean =>
  distanceToPath(point, points) <= reach + width / 2;
