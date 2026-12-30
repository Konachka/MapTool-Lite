import type { Point, Size } from '../geometry';
import type { FogShape, FogStroke, GameState } from './state';

export interface Area {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const distanceToSegment = (point: Point, from: Point, to: Point): number => {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const lengthSquared = dx * dx + dy * dy;
  const along = lengthSquared
    ? Math.min(1, Math.max(0, ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared))
    : 0;
  return Math.hypot(point.x - (from.x + along * dx), point.y - (from.y + along * dy));
};

export const distanceToPath = (point: Point, points: readonly Point[]): number =>
  Math.min(
    ...points.map((to, index) =>
      distanceToSegment(point, points[Math.max(0, index - 1)] ?? to, to),
    ),
  );

export const rectangleArea = (from: Point, to: Point): Area => ({
  left: Math.min(from.x, to.x),
  top: Math.min(from.y, to.y),
  right: Math.max(from.x, to.x),
  bottom: Math.max(from.y, to.y),
});

const covers = (shape: FogShape, point: Point): boolean => {
  if (shape.kind === 'brush') return distanceToPath(point, shape.points) <= shape.radius;
  const { left, top, right, bottom } = rectangleArea(shape.from, shape.to);
  return point.x >= left && point.x <= right && point.y >= top && point.y <= bottom;
};

export const sceneFog = (state: GameState, sceneId: string): readonly FogStroke[] =>
  Object.values(state.fog)
    .filter((stroke) => stroke.sceneId === sceneId)
    .sort((a, b) => a.order - b.order);

/** `strokes` in drawing order. Whatever no stroke touched is covered. */
export const isRevealed = (strokes: readonly FogStroke[], point: Point): boolean =>
  strokes.findLast(({ shape }) => covers(shape, point))?.shape.operation === 'reveal';

const SAMPLES_PER_SIDE = 16;

const reachesArea = (shape: FogShape, area: Area): boolean => {
  if (shape.kind === 'rectangle') {
    const { left, top, right, bottom } = rectangleArea(shape.from, shape.to);
    return left < area.right && right > area.left && top < area.bottom && bottom > area.top;
  }
  return shape.points.some(
    ({ x, y }) =>
      x > area.left - shape.radius &&
      x < area.right + shape.radius &&
      y > area.top - shape.radius &&
      y < area.bottom + shape.radius,
  );
};

/**
 * Whether players may be sent the piece of the map under `area`. Checked on a lattice of points,
 * plus the points of every revealing stroke, so that a small opening inside a large area counts.
 */
export function isAreaRevealed(strokes: readonly FogStroke[], area: Area): boolean {
  const nearby = strokes.filter(({ shape }) => reachesArea(shape, area));
  if (!nearby.some(({ shape }) => shape.operation === 'reveal')) return false;
  const inside = ({ x, y }: Point): boolean =>
    x >= area.left && x <= area.right && y >= area.top && y <= area.bottom;
  const strokePoints = nearby.flatMap(({ shape }) =>
    shape.kind === 'brush'
      ? shape.points
      : [{ x: (shape.from.x + shape.to.x) / 2, y: (shape.from.y + shape.to.y) / 2 }],
  );
  const steps = Array.from({ length: SAMPLES_PER_SIDE + 1 }, (_, i) => i / SAMPLES_PER_SIDE);
  const lattice = steps.flatMap((v) =>
    steps.map((u) => ({
      x: area.left + u * (area.right - area.left),
      y: area.top + v * (area.bottom - area.top),
    })),
  );
  return [...strokePoints.filter(inside), ...lattice].some((point) => isRevealed(nearby, point));
}

export const wholeMap = ({ width, height }: Size): FogShape => ({
  kind: 'rectangle',
  operation: 'reveal',
  from: { x: 0, y: 0 },
  to: { x: width, y: height },
});
