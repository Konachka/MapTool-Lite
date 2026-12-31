import type { Point } from '../geometry';
import { distanceInCells, worldToCell, type Grid } from '../grid';
import { FEET_PER_CELL } from '../rules/conditions';
import type { Area, GameState } from './state';

/** What an area looks like, whether it is already on the map or still in the hand. */
export type AreaFigure = Pick<Area, 'shape' | 'x' | 'y' | 'angle' | 'length' | 'width'>;

const DEGREES_PER_RADIAN = 180 / Math.PI;
const FULL_CIRCLE = 360;
/** By the rules a cone is as wide as it is far from its point. */
const CONE_HALF_WIDTH = 0.5;
const ARC_STEPS = 64;
/** A cell cut exactly in half counts as covered, whatever the rounding did. */
const TOLERANCE = 0.001;

export const sceneAreas = (state: GameState, sceneId: string): readonly Area[] =>
  Object.values(state.areas)
    .filter((area) => area.sceneId === sceneId)
    .sort((a, b) => a.order - b.order);

/** Degrees, clockwise from the right, never negative. */
export const angleTo = (from: Point, to: Point): number => {
  const angle = Math.atan2(to.y - from.y, to.x - from.x) * DEGREES_PER_RADIAN;
  return (angle + FULL_CIRCLE) % FULL_CIRCLE;
};

/** Along and across the direction of the area, in cells from its starting point. */
const toOwnAxes = ({ x, y, angle }: AreaFigure, grid: Grid, point: Point): Point => {
  const radians = angle / DEGREES_PER_RADIAN;
  const [dx, dy] = [(point.x - x) / grid.size, (point.y - y) / grid.size];
  return {
    x: dx * Math.cos(radians) + dy * Math.sin(radians),
    y: dy * Math.cos(radians) - dx * Math.sin(radians),
  };
};

const tests: Readonly<
  Record<Area['shape'], (area: AreaFigure, grid: Grid, point: Point) => boolean>
> = {
  circle: ({ x, y, length }, grid, point) =>
    Math.hypot(point.x - x, point.y - y) / grid.size <= length / FEET_PER_CELL + TOLERANCE,
  cube: ({ x, y, length }, grid, point) =>
    distanceInCells(grid, { x, y }, point) <= length / FEET_PER_CELL / 2 + TOLERANCE,
  cone: (area, grid, point) => {
    const { x: along, y: across } = toOwnAxes(area, grid, point);
    return (
      along >= 0 &&
      along <= area.length / FEET_PER_CELL + TOLERANCE &&
      Math.abs(across) <= along * CONE_HALF_WIDTH + TOLERANCE
    );
  },
  line: (area, grid, point) => {
    const { x: along, y: across } = toOwnAxes(area, grid, point);
    const half = area.width / FEET_PER_CELL / 2;
    return (
      along >= -TOLERANCE &&
      along <= area.length / FEET_PER_CELL + TOLERANCE &&
      // Only one of the edges counts, or a line between two rows of cells would cover both.
      across > TOLERANCE - half &&
      across <= half + TOLERANCE
    );
  },
};

export const isInArea = (area: AreaFigure, grid: Grid, point: Point): boolean =>
  tests[area.shape](area, grid, point);

/** The corners of the figure in world units; a circle is given as a polygon fine enough to pass. */
export function areaOutline(area: AreaFigure, grid: Grid): readonly Point[] {
  const cells = area.length / FEET_PER_CELL;
  const half = area.width / FEET_PER_CELL / 2;
  const corners: Readonly<Record<Area['shape'], () => readonly Point[]>> = {
    circle: () =>
      Array.from({ length: ARC_STEPS }, (_, step) => {
        const turn = (step / ARC_STEPS) * 2 * Math.PI;
        return { x: Math.cos(turn) * cells, y: Math.sin(turn) * cells };
      }),
    cube: () => [
      { x: -cells / 2, y: -cells / 2 },
      { x: cells / 2, y: -cells / 2 },
      { x: cells / 2, y: cells / 2 },
      { x: -cells / 2, y: cells / 2 },
    ],
    cone: () => [
      { x: 0, y: 0 },
      { x: cells, y: -cells * CONE_HALF_WIDTH },
      { x: cells, y: cells * CONE_HALF_WIDTH },
    ],
    line: () => [
      { x: 0, y: -half },
      { x: cells, y: -half },
      { x: cells, y: half },
      { x: 0, y: half },
    ],
  };
  // A cube keeps to the grid whichever way it was drawn.
  const radians = area.shape === 'cube' ? 0 : area.angle / DEGREES_PER_RADIAN;
  const [cos, sin] = [Math.cos(radians), Math.sin(radians)];
  return corners[area.shape]().map(({ x, y }) => ({
    x: area.x + (x * cos - y * sin) * grid.size,
    y: area.y + (x * sin + y * cos) * grid.size,
  }));
}

/** Centres of the cells the area covers: a cell counts when its centre is inside. */
export function coveredCells(area: AreaFigure, grid: Grid): readonly Point[] {
  const outline = areaOutline(area, grid);
  const [xs, ys] = [outline.map(({ x }) => x), outline.map(({ y }) => y)];
  const first = worldToCell(grid, { x: Math.min(...xs), y: Math.min(...ys) });
  const last = worldToCell(grid, { x: Math.max(...xs), y: Math.max(...ys) });
  const rows = Array.from({ length: last.y - first.y + 1 }, (_, row) => first.y + row);
  const columns = Array.from({ length: last.x - first.x + 1 }, (_, column) => first.x + column);
  return rows
    .flatMap((row) =>
      columns.map((column) => ({
        x: grid.offsetX + (column + 0.5) * grid.size,
        y: grid.offsetY + (row + 0.5) * grid.size,
      })),
    )
    .filter((center) => isInArea(area, grid, center));
}
