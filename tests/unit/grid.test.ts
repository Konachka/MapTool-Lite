import { describe, expect, test } from 'vitest';
import { DEFAULT_GRID, gridFromOutline, GridSchema, snapToGrid, worldToCell } from '@shared/grid';

const grid = { ...DEFAULT_GRID, size: 70, offsetX: 15, offsetY: 5 };

describe('grid', () => {
  test.each([
    { point: { x: 15, y: 5 }, cell: { x: 0, y: 0 } },
    { point: { x: 84.9, y: 74.9 }, cell: { x: 0, y: 0 } },
    { point: { x: 85, y: 75 }, cell: { x: 1, y: 1 } },
    { point: { x: 0, y: 0 }, cell: { x: -1, y: -1 } },
  ])('$point.x, $point.y is in cell $cell.x, $cell.y', ({ point, cell }) => {
    expect(worldToCell(grid, point)).toEqual(cell);
  });

  test('snapping returns the corner of the cell', () => {
    expect(snapToGrid(grid, { x: 100, y: 100 })).toEqual({ x: 85, y: 75 });
  });

  test('an outline drawn in any direction recovers the grid', () => {
    const from = { x: 15 + 70 * 8, y: 5 + 70 * 9 };
    const to = { x: 15 + 70 * 3, y: 5 + 70 * 4 };
    const fitted = gridFromOutline(DEFAULT_GRID, from, to, 5);
    expect(fitted).toMatchObject({ size: 70, offsetX: 15, offsetY: 5 });
    expect(GridSchema.safeParse(fitted).success).toBe(true);
  });

  test('an accidental click is ignored', () => {
    expect(gridFromOutline(grid, { x: 5, y: 5 }, { x: 6, y: 6 }, 1)).toBeUndefined();
  });
});
