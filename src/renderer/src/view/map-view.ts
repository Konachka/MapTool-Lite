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
import type { Area, Drawing, FogStroke, Scene, Token } from '@shared/game/state';
import type { Point, Size } from '@shared/geometry';
import type { Grid } from '@shared/grid';
import { AreaLayer } from './area-layer';
import { DrawingLayer } from './drawing-layer';
import { FogLayer } from './fog-layer';
import { drawSketch, PointerMarks, type Sketch } from './sketch';
import { TileLayer, type TileStats } from './tile-layer';
import {
  DEFAULT_TOKEN_OPTIONS,
  TokenLayer,
  type TokenModel,
  type TokenOptions,
} from './token-layer';

export interface SceneModel {
  readonly scene: Scene;
  readonly tokens: readonly TokenModel[];
  readonly fog: readonly FogStroke[];
  readonly drawings: readonly Drawing[];
  readonly areas: readonly Area[];
  readonly isMaster: boolean;
}

export interface ViewStats extends TileStats {
  readonly scale: number;
  readonly center: Point;
}

export interface MapViewEvents {
  readonly onDraw: (stats: ViewStats) => void;
  /** The scene whose map can be looked at; undefined while there is none. */
  readonly onLoad: (sceneId: string | undefined) => void;
}

interface Stage {
  /** Whether everything the first view of the scene needs has arrived. */
  isLoaded: boolean;
  readonly scene: Scene;
  readonly tiles: TileLayer;
  readonly tokens: TokenLayer;
  readonly fog: FogLayer;
  readonly drawings: DrawingLayer;
  readonly areas: AreaLayer;
}

const BACKGROUND = '#18211f';
/** Physical pixels per CSS pixel at which weak computers draw a sharp enough map. */
const ECONOMY_RATIO = 0.75;
/** Below this the lines merge into a solid colour and only hide the map. */
const MIN_CELL_ON_SCREEN = 5;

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
  readonly #gridLines = new Graphics();
  readonly #overWorld = new Container();
  readonly #overlay = new Graphics();
  readonly #pointers = new PointerMarks();
  readonly #resizeObserver: ResizeObserver;
  #stage: Stage | undefined;
  #camera: Camera = { center: { x: 0, y: 0 }, scale: 1 };
  #sketch: Sketch | undefined;
  #tokenOptions = DEFAULT_TOKEN_OPTIONS;
  #hovered: string | undefined;
  #frame: number | undefined;
  #isDestroyed = false;
  #isEconomical = false;
  readonly #watchers = new Set<() => void>();

  private constructor(
    app: Application,
    private readonly host: HTMLElement,
    private readonly events: MapViewEvents,
  ) {
    this.#app = app;
    app.stage.addChild(
      this.#world,
      this.#gridLines,
      this.#overWorld,
      this.#overlay,
      this.#pointers.container,
    );
    host.append(app.canvas);
    this.#resizeObserver = new ResizeObserver(() => {
      this.#resize();
    });
    this.#resizeObserver.observe(host);
  }

  static async create(host: HTMLElement, events: MapViewEvents): Promise<MapView> {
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
    return new MapView(app, host, events);
  }

  destroy(): void {
    this.#isDestroyed = true;
    this.#resizeObserver.disconnect();
    if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);
    this.#clearStage();
    this.#app.destroy({ removeView: true }, { children: true });
  }

  /** Shows the scene, keeping the camera while it is still the same one. */
  show(model: SceneModel | undefined): void {
    if (!model) {
      this.#clearStage();
      this.#invalidate();
      return;
    }
    const { scene, tokens, fog, drawings, areas, isMaster } = model;
    const previous = this.#stage;
    const isNew = previous?.scene.id !== scene.id || previous.scene.mapId !== scene.mapId;
    const stage = isNew ? this.#buildStage(scene, isMaster) : { ...previous, scene };
    const isFogMoved = previous?.scene.fogEnabled !== scene.fogEnabled;
    this.#stage = stage;
    stage.tokens.update(tokens, scene.grid);
    stage.drawings.update(drawings);
    stage.areas.update(areas, scene.grid);
    if (stage.fog.update(scene.fogEnabled, fog, scene.grid.size) || isFogMoved) stage.tiles.retry();
    if (isNew) this.fit();
    this.#invalidate();
  }

  setEconomy(isEconomical: boolean): void {
    if (this.#isEconomical === isEconomical) return;
    this.#isEconomical = isEconomical;
    this.#resize();
  }

  /** Calls back whenever the map may have moved on the screen. Returns how to stop. */
  watch(listener: () => void): () => void {
    this.#watchers.add(listener);
    return () => {
      this.#watchers.delete(listener);
    };
  }

  /** Where a point of the map is, in CSS pixels from the corner of the canvas. */
  readonly toScreen = (point: Point): Point => worldToScreen(this.#camera, this.viewport, point);

  setSketch(sketch: Sketch | undefined): void {
    this.#sketch = sketch;
    this.#invalidate();
  }

  select(ids: ReadonlySet<string>): void {
    this.#stage?.tokens.select(ids);
    this.#invalidate();
  }

  setTokenOptions(options: TokenOptions): void {
    this.#tokenOptions = options;
    this.#stage?.tokens.setOptions(options);
    this.#invalidate();
  }

  /** Cheap to call on every move of the pointer. */
  setHovered(id: string | undefined): void {
    if (id === this.#hovered) return;
    this.#hovered = id;
    this.#stage?.tokens.setHovered(id);
    this.#invalidate();
  }

  holdToken(id: string, point: Point | null, immediately: boolean): void {
    this.#stage?.tokens.hold(id, point, immediately);
    this.#invalidate();
  }

  /** Shows an area where a hand holds it; `null` puts it back. */
  holdArea(id: string, point: Point | null): void {
    this.#stage?.areas.hold(id, point);
    this.#invalidate();
  }

  /** The area whose starting point is under the pointer. */
  areaHandleAt(point: Point): Area | undefined {
    return this.#stage?.areas.handleAt(point, this.#camera.scale);
  }

  /** The topmost area that covers the point. */
  areaAt(point: Point): Area | undefined {
    return this.#stage?.areas.at(point);
  }

  tokenAt(point: Point): Token | undefined {
    return this.#stage?.tokens.at(point);
  }

  addPointer(name: string, color: string, point: Point): void {
    this.#pointers.add(name, color, point);
    this.#invalidate();
  }

  fit(): void {
    if (this.#stage) this.#moveCamera(fitCamera(this.#stage.scene, this.viewport));
  }

  centerOn(point: Point): void {
    this.#moveCamera({ ...this.#camera, center: point });
  }

  pan(delta: Point): void {
    this.#moveCamera(panBy(this.#camera, delta));
  }

  zoom(factor: number, anchor: Point): void {
    if (!this.#stage) return;
    this.#moveCamera(zoomAt(this.#camera, this.#stage.scene, this.viewport, anchor, factor));
  }

  toWorld(point: Point): Point {
    return screenToWorld(this.#camera, this.viewport, point);
  }

  get camera(): Camera {
    return this.#camera;
  }

  get #pixelRatio(): number {
    return this.#isEconomical ? ECONOMY_RATIO : window.devicePixelRatio;
  }

  get viewport(): Size {
    return { width: this.#app.screen.width, height: this.#app.screen.height };
  }

  #buildStage(scene: Scene, isMaster: boolean): Stage {
    this.#clearStage();
    const redraw = (): void => {
      this.#invalidate();
    };
    const tiles = new TileLayer(scene, redraw);
    const tokens = new TokenLayer(redraw);
    tokens.setOptions(this.#tokenOptions);
    tokens.setHovered(this.#hovered);
    const fog = new FogLayer(scene, isMaster);
    this.#world.addChild(tiles.container);
    const drawings = new DrawingLayer();
    const areas = new AreaLayer();
    this.#overWorld.addChild(areas.container, drawings.container, fog.container, tokens.container);
    return { isLoaded: false, scene, tiles, tokens, fog, drawings, areas };
  }

  #clearStage(): void {
    if (this.#stage) this.events.onLoad(undefined);
    this.#stage?.tiles.destroy();
    this.#stage?.fog.destroy();
    this.#stage?.drawings.destroy();
    this.#stage?.areas.destroy();
    this.#stage?.tokens.destroy();
    this.#stage = undefined;
  }

  #moveCamera(camera: Camera): void {
    if (!this.#stage) return;
    this.#camera = constrainCamera(camera, this.#stage.scene, this.viewport);
    this.#invalidate();
  }

  #resize(): void {
    const { clientWidth, clientHeight } = this.host;
    if (!clientWidth || !clientHeight) return; // minimised window
    const { renderer } = this.#app;
    // Pixi ignores a new size with the same count of physical pixels, which is what scaling the
    // interface gives; by way of another size it notices.
    if (renderer.resolution !== this.#pixelRatio) renderer.resize(1, 1, this.#pixelRatio);
    renderer.resize(clientWidth, clientHeight, this.#pixelRatio);
    this.#moveCamera(this.#camera);
    this.#draw(); // the resized canvas is blank until drawn; waiting a frame would flicker
  }

  #invalidate(): void {
    // Parts of the interface let go of the view after it is gone; drawing would then fail.
    if (this.#isDestroyed) return;
    this.#frame ??= requestAnimationFrame(() => {
      this.#draw();
    });
  }

  #draw(): void {
    if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);
    this.#frame = undefined;
    const { scale, center } = this.#camera;
    const viewport = this.viewport;
    [this.#world, this.#overWorld].forEach((container) => {
      container.scale.set(scale);
      container.position.set(
        viewport.width / 2 - center.x * scale,
        viewport.height / 2 - center.y * scale,
      );
    });
    this.#stage?.tiles.update(this.#camera, viewport, this.#pixelRatio);
    const isGliding = this.#stage?.tokens.draw(scale) ?? false;
    this.#gridLines.clear();
    if (this.#stage) this.#drawGrid(this.#stage.scene, this.#stage.scene.grid);
    const toScreen = (point: Point): Point => worldToScreen(this.#camera, viewport, point);
    this.#overlay.clear();
    if (this.#sketch) drawSketch(this.#overlay, this.#sketch, toScreen, scale);
    const isPointing = this.#pointers.draw(toScreen, performance.now());
    this.#app.render();
    this.#watchers.forEach((listener) => {
      listener();
    });
    if (this.#stage) this.#report(this.#stage);
    if (isGliding || isPointing) this.#invalidate();
  }

  #report(stage: Stage): void {
    const { stats } = stage.tiles;
    this.events.onDraw({ ...stats, ...this.#camera });
    if (stage.isLoaded || stats.pending) return;
    stage.isLoaded = true;
    this.events.onLoad(stage.scene.id);
  }

  #drawGrid(map: Size, grid: Grid): void {
    if (!grid.visible || grid.size * this.#camera.scale < MIN_CELL_ON_SCREEN) return;
    const viewport = this.viewport;
    const from = this.toWorld({ x: 0, y: 0 });
    const to = this.toWorld({ x: viewport.width, y: viewport.height });
    const left = Math.max(0, from.x);
    const top = Math.max(0, from.y);
    const right = Math.min(map.width, to.x);
    const bottom = Math.min(map.height, to.y);
    const line = (start: Point, end: Point): void => {
      const a = worldToScreen(this.#camera, viewport, start);
      const b = worldToScreen(this.#camera, viewport, end);
      this.#gridLines.moveTo(a.x, a.y).lineTo(b.x, b.y);
    };
    linePositions(left, right, grid.size, grid.offsetX).forEach((x) => {
      line({ x, y: top }, { x, y: bottom });
    });
    linePositions(top, bottom, grid.size, grid.offsetY).forEach((y) => {
      line({ x: left, y }, { x: right, y });
    });
    this.#gridLines.stroke({ width: 1, color: grid.color, alpha: grid.opacity });
  }
}
