import { Container, Graphics } from 'pixi.js';
import { areaOutline, coveredCells, isInArea, type AreaFigure } from '@shared/game/areas';
import type { Area } from '@shared/game/state';
import type { Point } from '@shared/geometry';
import type { Grid } from '@shared/grid';

interface AreaDrawing {
  readonly area: AreaFigure;
  readonly grid: Grid;
  readonly color: string;
  readonly project: (point: Point) => Point;
  readonly lineWidth: number;
}

const FIGURE_OPACITY = 0.16;
const CELL_OPACITY = 0.2;
/** Of the starting point, in widths of the outline. */
const HANDLE_RADIUS = 3;
/** Thickness of the outline on the map, in cells. */
const OUTLINE = 0.04;
/** On screen, how far from the starting point it can still be picked up. */
const HANDLE_REACH = 14;

/** The exact figure, the cells that count as covered and the point it starts from. */
export function drawArea(
  graphics: Graphics,
  { area, grid, color, project, lineWidth }: AreaDrawing,
): void {
  const half = grid.size / 2;
  coveredCells(area, grid).forEach(({ x, y }) => {
    const from = project({ x: x - half, y: y - half });
    const to = project({ x: x + half, y: y + half });
    graphics.rect(from.x, from.y, to.x - from.x, to.y - from.y);
  });
  graphics.fill({ color, alpha: CELL_OPACITY });
  const corners = areaOutline(area, grid).map(project);
  graphics
    .poly(corners.flatMap(({ x, y }) => [x, y]))
    .fill({ color, alpha: FIGURE_OPACITY })
    .stroke({ width: lineWidth, color, join: 'round' });
  const origin = project(area);
  graphics.circle(origin.x, origin.y, HANDLE_RADIUS * lineWidth).fill(color);
}

interface AreaView {
  readonly graphics: Graphics;
  model: Area;
  held: Point | undefined;
}

const unchanged = (point: Point): Point => point;

/** The areas of spells. Lie under the fog and the tokens. */
export class AreaLayer {
  readonly container = new Container();
  readonly #views = new Map<string, AreaView>();
  #grid: Grid | undefined;

  /** In the order they were put down, the latest last. */
  update(areas: readonly Area[], grid: Grid): void {
    const isGridNew = grid !== this.#grid;
    this.#grid = grid;
    const present = new Set(areas.map(({ id }) => id));
    this.#views.forEach(({ graphics }, id) => {
      if (present.has(id)) return;
      graphics.destroy();
      this.#views.delete(id);
    });
    areas.forEach((model) => {
      const view = this.#views.get(model.id) ?? this.#create(model);
      if (view.model !== model) {
        view.model = model;
        // The host has answered the drag, so its word replaces the hand's.
        view.held = undefined;
      } else if (!isGridNew && view.graphics.visible) return;
      this.#dress(view);
    });
  }

  hold(id: string, point: Point | null): void {
    const view = this.#views.get(id);
    if (!view || (!point && !view.held)) return;
    view.held = point ?? undefined;
    this.#dress(view);
  }

  handleAt(point: Point, scale: number): Area | undefined {
    return this.#latest(({ x, y }) => Math.hypot(point.x - x, point.y - y) * scale <= HANDLE_REACH);
  }

  at(point: Point): Area | undefined {
    const grid = this.#grid;
    return grid && this.#latest((area) => isInArea(area, grid, point));
  }

  destroy(): void {
    this.container.destroy({ children: true });
    this.#views.clear();
  }

  #latest(test: (area: Area) => boolean): Area | undefined {
    return [...this.#views.values()].map(({ model }) => model).findLast(test);
  }

  #create(model: Area): AreaView {
    const graphics = new Graphics();
    // Until it has been drawn for the first time.
    graphics.visible = false;
    this.container.addChild(graphics);
    const view = { graphics, model, held: undefined };
    this.#views.set(model.id, view);
    return view;
  }

  #dress({ graphics, model, held }: AreaView): void {
    const grid = this.#grid;
    if (!grid) return;
    graphics.clear();
    graphics.visible = true;
    drawArea(graphics, {
      area: { ...model, ...held },
      grid,
      color: model.color,
      project: unchanged,
      lineWidth: grid.size * OUTLINE,
    });
  }
}
