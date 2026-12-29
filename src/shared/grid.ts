import { z } from 'zod';
import type { Point } from './geometry';

export const GRID_SIZE_LIMITS = { min: 8, max: 2000 } as const;
const OFFSET_LIMIT = GRID_SIZE_LIMITS.max;

export const GridSchema = z.object({
  /** Side of one 5-foot cell, in pixels of the original map image. */
  size: z.number().min(GRID_SIZE_LIMITS.min).max(GRID_SIZE_LIMITS.max),
  offsetX: z.number().min(0).max(OFFSET_LIMIT),
  offsetY: z.number().min(0).max(OFFSET_LIMIT),
  // Six hex digits after "#". Matches "#1a2B3c"; rejects "#fff" and "red".
  // https://regex101.com/?flavor=javascript&regex=%5E%23%5B0-9a-f%5D%7B6%7D%24&flags=gmi&testString=%231a2B3c%0A%23fff%0Ared
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  opacity: z.number().min(0).max(1),
  visible: z.boolean(),
});

export type Grid = Readonly<z.infer<typeof GridSchema>>;

export const DEFAULT_GRID: Grid = {
  size: 100,
  offsetX: 0,
  offsetY: 0,
  color: '#000000',
  opacity: 0.4,
  visible: true,
};

const HUNDREDTHS = 100;
const roundToHundredths = (value: number): number => Math.round(value * HUNDREDTHS) / HUNDREDTHS;

/** Remainder that is never negative, unlike `%`. */
const wrap = (value: number, period: number): number => ((value % period) + period) % period;

export const worldToCell = (grid: Grid, point: Point): Point => ({
  x: Math.floor((point.x - grid.offsetX) / grid.size),
  y: Math.floor((point.y - grid.offsetY) / grid.size),
});

/** Top-left corner of the cell that contains the point. */
export const snapToGrid = (grid: Grid, point: Point): Point => {
  const cell = worldToCell(grid, point);
  return { x: cell.x * grid.size + grid.offsetX, y: cell.y * grid.size + grid.offsetY };
};

/**
 * Fits the grid to a square the user outlined around `cells` × `cells` map cells.
 * Returns undefined when the outline is too small to be a deliberate one.
 */
export function gridFromOutline(
  grid: Grid,
  from: Point,
  to: Point,
  cells: number,
): Grid | undefined {
  const side = (Math.abs(to.x - from.x) + Math.abs(to.y - from.y)) / 2;
  const size = roundToHundredths(side / cells);
  if (size < GRID_SIZE_LIMITS.min || size > GRID_SIZE_LIMITS.max) return undefined;
  return {
    ...grid,
    size,
    offsetX: roundToHundredths(wrap(Math.min(from.x, to.x), size)),
    offsetY: roundToHundredths(wrap(Math.min(from.y, to.y), size)),
  };
}
