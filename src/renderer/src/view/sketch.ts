import { Container, Graphics, Text } from 'pixi.js';
import type { AreaFigure } from '@shared/game/areas';
import type { Point } from '@shared/geometry';
import type { Grid } from '@shared/grid';
import { drawArea } from './area-layer';

/** What the user is drawing at the moment; not a part of the game. World coordinates. */
export type Sketch =
  | { readonly kind: 'rectangle'; readonly from: Point; readonly to: Point }
  | { readonly kind: 'path'; readonly points: readonly Point[] }
  | { readonly kind: 'brush'; readonly points: readonly Point[]; readonly radius: number }
  | {
      readonly kind: 'pen';
      readonly points: readonly Point[];
      readonly width: number;
      readonly color: string;
    }
  | {
      readonly kind: 'area';
      readonly area: AreaFigure;
      readonly grid: Grid;
      readonly color: string;
    }
  | { readonly kind: 'spot'; readonly at: Point; readonly radius: number };

type Project = (point: Point) => Point;

const ACCENT = '#d9a441';
const FILL_OPACITY = 0.2;
const LINE_WIDTH = 2;
const DOT_RADIUS = 5;
const PULSE_MS = 700;
const POINTER_LIFETIME_MS = 2800;
const PULSE_RADIUS = 38;

type Drawer<TKind extends Sketch['kind']> = (
  graphics: Graphics,
  sketch: Extract<Sketch, { kind: TKind }>,
  project: Project,
  scale: number,
) => void;

const drawers: { readonly [TKind in Sketch['kind']]: Drawer<TKind> } = {
  rectangle: (graphics, sketch, project) => {
    const [a, b] = [project(sketch.from), project(sketch.to)];
    graphics
      .rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
      .fill({ color: ACCENT, alpha: FILL_OPACITY })
      .stroke({ width: LINE_WIDTH, color: ACCENT });
  },
  path: (graphics, sketch, project) => {
    const points = sketch.points.map(project);
    const [first, ...rest] = points;
    if (!first) return;
    graphics.moveTo(first.x, first.y);
    rest.forEach(({ x, y }) => {
      graphics.lineTo(x, y);
    });
    graphics.stroke({ width: LINE_WIDTH + 1, color: ACCENT, cap: 'round', join: 'round' });
    points.forEach(({ x, y }) => {
      graphics.circle(x, y, DOT_RADIUS);
    });
    graphics.fill(ACCENT);
  },
  brush: (graphics, { points, radius }, project, scale) => {
    const [first, ...rest] = points.map(project);
    if (!first) return;
    if (!rest.length) {
      graphics
        .circle(first.x, first.y, radius * scale)
        .fill({ color: ACCENT, alpha: FILL_OPACITY });
      return;
    }
    graphics.moveTo(first.x, first.y);
    rest.forEach(({ x, y }) => {
      graphics.lineTo(x, y);
    });
    graphics.stroke({
      width: 2 * radius * scale,
      color: ACCENT,
      alpha: FILL_OPACITY,
      cap: 'round',
      join: 'round',
    });
  },
  pen: (graphics, { points, width, color }, project, scale) => {
    const [first, ...rest] = points.map(project);
    if (!first) return;
    // A press without a movement leaves a dot.
    graphics.circle(first.x, first.y, (width * scale) / 2).fill(color);
    if (!rest.length) return;
    graphics.moveTo(first.x, first.y);
    rest.forEach(({ x, y }) => {
      graphics.lineTo(x, y);
    });
    graphics.stroke({ width: width * scale, color, cap: 'round', join: 'round' });
  },
  area: (graphics, { area, grid, color }, project) => {
    drawArea(graphics, { area, grid, color, project, lineWidth: LINE_WIDTH });
  },
  spot: (graphics, { at, radius }, project, scale) => {
    const { x, y } = project(at);
    graphics.circle(x, y, radius * scale).stroke({ width: LINE_WIDTH, color: ACCENT });
  },
};

export function drawSketch(
  graphics: Graphics,
  sketch: Sketch,
  project: Project,
  scale: number,
): void {
  // The table above pairs every kind with its own drawer; a lookup loses that pairing.
  const draw = drawers[sketch.kind] as Drawer<Sketch['kind']>;
  draw(graphics, sketch, project, scale);
}

interface PointerMark {
  readonly container: Container;
  readonly ring: Graphics;
  readonly color: string;
  readonly point: Point;
  readonly since: number;
}

/** "Look here": rings that pulse for a few seconds with the name of whoever pointed. */
export class PointerMarks {
  readonly container = new Container();
  #marks: readonly PointerMark[] = [];

  add(name: string, color: string, point: Point): void {
    const ring = new Graphics();
    const label = new Text({
      text: name,
      anchor: { x: 0.5, y: 0 },
      position: { x: 0, y: PULSE_RADIUS / 2 },
      style: {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: 15,
        fontWeight: '700',
        fill: '#ffffff',
        stroke: { color: '#101816', width: 4, join: 'round' },
      },
    });
    const container = new Container({ children: [ring, label] });
    this.container.addChild(container);
    this.#marks = [...this.#marks, { container, ring, color, point, since: performance.now() }];
  }

  /** Returns whether another frame is needed. */
  draw(project: Project, now: number): boolean {
    const [alive, expired] = [
      this.#marks.filter(({ since }) => now - since < POINTER_LIFETIME_MS),
      this.#marks.filter(({ since }) => now - since >= POINTER_LIFETIME_MS),
    ];
    expired.forEach(({ container }) => {
      container.destroy({ children: true });
    });
    alive.forEach(({ container, ring, color, point, since }) => {
      const { x, y } = project(point);
      const phase = ((now - since) % PULSE_MS) / PULSE_MS;
      container.position.set(x, y);
      ring.clear();
      ring.circle(0, 0, DOT_RADIUS + 1).fill(color);
      ring.circle(0, 0, PULSE_RADIUS * phase).stroke({ width: 3, color, alpha: 1 - phase });
    });
    this.#marks = alive;
    return Boolean(alive.length);
  }
}
