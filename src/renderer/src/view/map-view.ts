import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics } from 'pixi.js';
import {
  constrainCamera,
  fitCamera,
  panBy,
  screenToWorld,
  worldToScreen,
  zoomAt,
  type Camera,
} from '@shared/camera';
import type { Point, Size } from '@shared/geometry';
import type { Grid } from '@shared/grid';
import type { MapInfo } from '@shared/maps';
import { TileLayer, type TileStats } from './tile-layer';

interface Outline {
  readonly from: Point;
  readonly to: Point;
}

export interface ViewStats extends TileStats {
  readonly scale: number;
}

const BACKGROUND = '#18211f';
const ACCENT = '#d9a441';
/** Below this the lines merge into a solid colour and only hide the map. */
const MIN_CELL_ON_SCREEN = 5;
const OUTLINE_FILL_OPACITY = 0.2;
const OUTLINE_WIDTH = 2;

const linePositions = (
  from: number,
  to: number,
  step: number,
  offset: number,
): readonly number[] => {
  const first = Math.ceil((from - offset) / step);
  const last = Math.floor((to - offset) / step);
  return Array.from(
    { length: Math.max(0, last - first + 1) },
    (_, i) => (first + i) * step + offset,
  );
};

/** The battle map on a canvas. Draws only when something changed. */
export class MapView {
  readonly #app: Application;
  readonly #world = new Container();
  readonly #overlay = new Graphics();
  readonly #resizeObserver: ResizeObserver;
  #scene: { readonly map: MapInfo; readonly tiles: TileLayer } | undefined;
  #camera: Camera = { center: { x: 0, y: 0 }, scale: 1 };
  #grid: Grid | undefined;
  #outline: Outline | undefined;
  #frame: number | undefined;

  private constructor(
    app: Application,
    private readonly host: HTMLElement,
    private readonly onDraw: (stats: ViewStats) => void,
  ) {
    this.#app = app;
    app.stage.addChild(this.#world, this.#overlay);
    host.append(app.canvas);
    this.#resizeObserver = new ResizeObserver(() => {
      this.#resize();
    });
    this.#resizeObserver.observe(host);
  }

  static async create(host: HTMLElement, onDraw: (stats: ViewStats) => void): Promise<MapView> {
    const app = new Application();
    await app.init({
      preference: 'webgl',
      background: BACKGROUND,
      width: host.clientWidth,
      height: host.clientHeight,
      resolution: window.devicePixelRatio,
      autoDensity: true,
      autoStart: false,
      sharedTicker: false,
    });
    return new MapView(app, host, onDraw);
  }

  destroy(): void {
    this.#resizeObserver.disconnect();
    if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);
    this.#scene?.tiles.destroy();
    this.#app.destroy({ removeView: true }, { children: true });
  }

  clear(): void {
    this.#scene?.tiles.destroy();
    this.#scene = undefined;
    this.#invalidate();
  }

  showMap(map: MapInfo): void {
    this.#scene?.tiles.destroy();
    const tiles = new TileLayer(map, () => {
      this.#invalidate();
    });
    this.#scene = { map, tiles };
    this.#world.addChild(tiles.container);
    this.#grid = map.grid;
    this.fit();
  }

  setGrid(grid: Grid): void {
    this.#grid = grid;
    this.#invalidate();
  }

  setOutline(outline: Outline | undefined): void {
    this.#outline = outline;
    this.#invalidate();
  }

  fit(): void {
    if (this.#scene) this.#moveCamera(fitCamera(this.#scene.map, this.#viewport));
  }

  pan(delta: Point): void {
    this.#moveCamera(panBy(this.#camera, delta));
  }

  zoom(factor: number, anchor?: Point): void {
    if (!this.#scene) return;
    const { width, height } = this.#viewport;
    const at = anchor ?? { x: width / 2, y: height / 2 };
    this.#moveCamera(zoomAt(this.#camera, this.#scene.map, this.#viewport, at, factor));
  }

  toWorld(point: Point): Point {
    return screenToWorld(this.#camera, this.#viewport, point);
  }

  get #viewport(): Size {
    return { width: this.#app.screen.width, height: this.#app.screen.height };
  }

  #moveCamera(camera: Camera): void {
    if (!this.#scene) return;
    this.#camera = constrainCamera(camera, this.#scene.map, this.#viewport);
    this.#invalidate();
  }

  #resize(): void {
    const { clientWidth, clientHeight } = this.host;
    if (!clientWidth || !clientHeight) return; // minimised window
    this.#app.renderer.resize(clientWidth, clientHeight, window.devicePixelRatio);
    this.#moveCamera(this.#camera);
    this.#draw(); // the resized canvas is blank until drawn; waiting a frame would flicker
  }

  #invalidate(): void {
    this.#frame ??= requestAnimationFrame(() => {
      this.#draw();
    });
  }

  #draw(): void {
    if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);
    this.#frame = undefined;
    const { scale, center } = this.#camera;
    const { width, height } = this.#viewport;
    this.#world.scale.set(scale);
    this.#world.position.set(width / 2 - center.x * scale, height / 2 - center.y * scale);
    this.#scene?.tiles.update(this.#camera, this.#viewport, window.devicePixelRatio);
    this.#overlay.clear();
    this.#drawGrid();
    this.#drawOutline();
    this.#app.render();
    if (this.#scene) this.onDraw({ ...this.#scene.tiles.stats, scale });
  }

  #drawGrid(): void {
    const grid = this.#grid;
    if (!this.#scene || !grid?.visible) return;
    if (grid.size * this.#camera.scale < MIN_CELL_ON_SCREEN) return;
    const { map } = this.#scene;
    const viewport = this.#viewport;
    const from = this.toWorld({ x: 0, y: 0 });
    const to = this.toWorld({ x: viewport.width, y: viewport.height });
    const left = Math.max(0, from.x);
    const top = Math.max(0, from.y);
    const right = Math.min(map.width, to.x);
    const bottom = Math.min(map.height, to.y);
    const line = (start: Point, end: Point): void => {
      const a = worldToScreen(this.#camera, viewport, start);
      const b = worldToScreen(this.#camera, viewport, end);
      this.#overlay.moveTo(a.x, a.y).lineTo(b.x, b.y);
    };
    linePositions(left, right, grid.size, grid.offsetX).forEach((x) => {
      line({ x, y: top }, { x, y: bottom });
    });
    linePositions(top, bottom, grid.size, grid.offsetY).forEach((y) => {
      line({ x: left, y }, { x: right, y });
    });
    this.#overlay.stroke({ width: 1, color: grid.color, alpha: grid.opacity });
  }

  #drawOutline(): void {
    if (!this.#outline) return;
    const a = worldToScreen(this.#camera, this.#viewport, this.#outline.from);
    const b = worldToScreen(this.#camera, this.#viewport, this.#outline.to);
    this.#overlay
      .rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
      .fill({ color: ACCENT, alpha: OUTLINE_FILL_OPACITY })
      .stroke({ width: OUTLINE_WIDTH, color: ACCENT });
  }
}
