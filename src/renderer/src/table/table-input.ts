import { canChangeArea, canMoveToken, type User } from '@shared/game/apply-command';
import { angleTo, type AreaFigure } from '@shared/game/areas';
import { sceneDrawings, touches } from '@shared/game/drawings';
import { activeScene, type Area, type GameState, type Scene, type Token } from '@shared/game/state';
import type { Point } from '@shared/geometry';
import { distanceInCells, snapToGrid, snapTokenCenter } from '@shared/grid';
import { FEET_PER_CELL, SIZE_CELLS } from '@shared/rules/conditions';
import type { GameClient } from '../game/game-client';
import type { MapView } from '../view/map-view';

export const TOOLS = ['select', 'ruler', 'pointer', 'draw', 'area', 'fog', 'cell'] as const;
export type Tool = (typeof TOOLS)[number];

export interface FogBrush {
  readonly operation: 'reveal' | 'hide';
  readonly kind: 'rectangle' | 'brush';
  /** Diameter of the brush in cells. */
  readonly cells: number;
}

export interface Pen {
  readonly color: string;
  readonly erases: boolean;
}

/** The spell about to be put on the map. */
export type AreaPen = Pick<Area, 'shape' | 'length' | 'width' | 'color'>;

/** What the pointer needs to know about the rest of the screen; replaced on every render. */
export interface InputContext {
  readonly state: GameState;
  readonly user: User;
  readonly tool: Tool;
  readonly fogBrush: FogBrush;
  readonly pen: Pen;
  readonly areaPen: AreaPen;
  readonly selection: ReadonlySet<string>;
  /** Multiplies what one notch of the wheel does. */
  readonly zoomSpeed: number;
  /** What the icons below a token mean, for a tooltip. */
  readonly describe: (token: Token) => string;
  readonly onSelect: (ids: ReadonlySet<string>) => void;
  readonly onOutline: (from: Point, to: Point) => void;
  /** Distance in feet to show next to the pointer, or undefined to hide it. */
  readonly onMeasure: (feet: number | undefined) => void;
  readonly onTokenMenu: (token: Token, at: Point) => void;
  readonly onAreaMenu: (area: Area, at: Point) => void;
  readonly onTokenOpen: (token: Token) => void;
}

interface PressedAt {
  readonly screen: Point;
  readonly world: Point;
  readonly free: boolean;
}

/** One press-drag-release. `end` runs only when it was not interrupted. */
interface Gesture {
  readonly move: (screen: Point, world: Point, free: boolean) => void;
  readonly end: (world: Point, free: boolean) => void;
  readonly cancel: () => void;
  /** The space bar: the rest of the way is measured from here, so that it can go round a corner. */
  readonly turn?: () => void;
}

const MouseButton = { Left: 0, Middle: 1, Right: 2 } as const;
const WHEEL_SENSITIVITY = 0.0015;
/** Some mice report lines rather than pixels. */
const PIXELS_PER_LINE = 33;
/** A shaky click must not nudge the token. */
const DRAG_THRESHOLD = 4;
const SEND_EVERY_MS = 60;
/** Points of a brush stroke are kept only this far apart, in brush radiuses. */
const BRUSH_SPACING = 0.25;
const MAX_BRUSH_POINTS = 1500;
/** Thickness of a drawn line, in cells. */
const PEN_WIDTH = 0.08;
/** On screen: finer movements only make the line heavier to store. */
const PEN_STEP = 3;
const MAX_PEN_POINTS = 1500;
/** On screen, how far from a line the eraser still catches it. */
const ERASER_REACH = 8;
/** If the host has not answered a drop by then, the token goes back to where it was. */
const DROP_TIMEOUT_MS = 3000;

const TURNABLE: readonly Area['shape'][] = ['cone', 'line'];

const nothing = (): void => undefined;
const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Turns mouse movements over the map into camera moves, sketches and commands to the game. */
export class TableInput {
  #gesture: Gesture | undefined;
  #context: InputContext | undefined;
  /** Where the last cone or line pointed; the next one starts from there. */
  #angle = 0;
  readonly #abort = new AbortController();

  constructor(
    private readonly host: HTMLElement,
    private readonly view: MapView,
    private readonly client: GameClient,
  ) {
    const { signal } = this.#abort;
    host.addEventListener('pointerdown', this.#press, { signal });
    host.addEventListener('pointermove', this.#move, { signal });
    host.addEventListener('pointerleave', this.#leave, { signal });
    host.addEventListener('pointerup', this.#release, { signal });
    host.addEventListener('pointercancel', this.cancel, { signal });
    host.addEventListener('dblclick', this.#open, { signal });
    host.addEventListener('contextmenu', this.#menu, { signal });
    // Captured, or the space bar would also press whichever button was clicked last.
    window.addEventListener('keydown', this.#key, { signal, capture: true });
    // Not passive, or the page itself would zoom together with the map.
    host.addEventListener('wheel', this.#wheel, { signal, passive: false });
  }

  setContext(context: InputContext): void {
    this.#context = context;
  }

  readonly cancel = (): void => {
    this.#gesture?.cancel();
    this.#gesture = undefined;
  };

  destroy(): void {
    this.cancel();
    this.#abort.abort();
  }

  #local({ clientX, clientY }: MouseEvent): Point {
    const { left, top } = this.host.getBoundingClientRect();
    return { x: clientX - left, y: clientY - top };
  }

  readonly #press = (event: PointerEvent): void => {
    const context = this.#context;
    const scene = context && activeScene(context.state);
    if (!scene || this.#gesture || event.button === MouseButton.Right) return;
    this.host.setPointerCapture(event.pointerId);
    const screen = this.#local(event);
    const pressed: PressedAt = { screen, world: this.view.toWorld(screen), free: event.altKey };
    if (event.button === MouseButton.Middle) {
      this.#gesture = this.#pan(pressed);
      return;
    }
    const starters: Readonly<Record<Tool, () => Gesture>> = {
      select: () => this.#select(context, scene, pressed, event.shiftKey || event.ctrlKey),
      ruler: () => this.#measure(context, scene, pressed),
      pointer: () => this.#point(pressed),
      draw: () =>
        context.pen.erases
          ? this.#erase(context.user, scene, pressed)
          : this.#draw(context.pen.color, scene, pressed),
      area: () => this.#placeArea(context, scene, pressed),
      fog: () => this.#paintFog(context, scene, pressed),
      cell: () => this.#outline(context, pressed),
    };
    this.#gesture = starters[context.tool]();
  };

  readonly #move = (event: PointerEvent): void => {
    const screen = this.#local(event);
    const world = this.view.toWorld(screen);
    if (this.#gesture) {
      this.#gesture.move(screen, world, event.altKey);
      return;
    }
    const context = this.#context;
    const scene = context && activeScene(context.state);
    if (!scene) return;
    if (context.tool === 'fog' && context.fogBrush.kind === 'brush') {
      const radius = (context.fogBrush.cells * scene.grid.size) / 2;
      this.view.setSketch({ kind: 'spot', at: world, radius });
      return;
    }
    if (context.tool === 'area') {
      const handle = this.#ownHandleAt(context, world);
      this.host.dataset['hover'] = handle ? 'movable' : '';
      if (handle) this.view.setSketch(undefined);
      else
        this.#showArea(context.areaPen, scene, this.#figureAt(context, scene, world, event.altKey));
      return;
    }
    const token = context.tool === 'select' ? this.view.tokenAt(world) : undefined;
    this.host.dataset['hover'] = token ? this.#hoverKind(context, token) : '';
    this.host.title = token ? context.describe(token) : '';
    this.view.setHovered(token?.id);
  };

  readonly #leave = (): void => {
    if (this.#gesture) return;
    this.view.setHovered(undefined);
    if (this.#context?.tool === 'area') this.view.setSketch(undefined);
  };

  readonly #release = (event: PointerEvent): void => {
    const gesture = this.#gesture;
    this.#gesture = undefined;
    gesture?.end(this.view.toWorld(this.#local(event)), event.altKey);
  };

  readonly #key = (event: KeyboardEvent): void => {
    if (event.code !== 'Space' || !this.#gesture) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) this.#gesture.turn?.();
  };

  readonly #wheel = (event: WheelEvent): void => {
    event.preventDefault();
    const isLines = event.deltaMode === WheelEvent.DOM_DELTA_LINE;
    const pixels = isLines ? event.deltaY * PIXELS_PER_LINE : event.deltaY;
    const speed = WHEEL_SENSITIVITY * (this.#context?.zoomSpeed ?? 1);
    this.view.zoom(Math.exp(-pixels * speed), this.#local(event));
  };

  readonly #open = (event: MouseEvent): void => {
    if (this.#context?.tool !== 'select') return;
    const token = this.view.tokenAt(this.view.toWorld(this.#local(event)));
    if (token) this.#context.onTokenOpen(token);
  };

  readonly #menu = (event: MouseEvent): void => {
    event.preventDefault();
    const context = this.#context;
    if (!context) return;
    const world = this.view.toWorld(this.#local(event));
    const at = { x: event.clientX, y: event.clientY };
    const token = context.tool === 'area' ? undefined : this.view.tokenAt(world);
    if (!token) {
      const area = this.view.areaAt(world);
      if (area && canChangeArea(context.user, area)) context.onAreaMenu(area, at);
      return;
    }
    if (!context.selection.has(token.id)) context.onSelect(new Set([token.id]));
    context.onTokenMenu(token, at);
  };

  #hoverKind({ state, user }: InputContext, token: Token): 'movable' | 'fixed' {
    return canMoveToken(state, user, token) ? 'movable' : 'fixed';
  }

  #pan({ screen }: PressedAt): Gesture {
    let last = screen;
    return {
      move: (current) => {
        this.view.pan({ x: current.x - last.x, y: current.y - last.y });
        last = current;
      },
      end: nothing,
      cancel: nothing,
    };
  }

  /**
   * Press on a token picks it up. Elsewhere the Master draws a frame around tokens, since the middle
   * button moves the map; a player, who has one token, moves the map with either button.
   */
  #select(context: InputContext, scene: Scene, pressed: PressedAt, additive: boolean): Gesture {
    const { selection, onSelect } = context;
    const token = this.view.tokenAt(pressed.world);
    if (!token) {
      const area = this.#ownHandleAt(context, pressed.world);
      if (area) return this.#carryArea(area, scene);
      if (additive || context.user.role === 'master') {
        return this.#frameSelect(context, scene, pressed, additive);
      }
      const pan = this.#pan(pressed);
      return {
        ...pan,
        end: (world) => {
          if (distance(world, pressed.world) * this.view.camera.scale < 1) onSelect(new Set());
        },
      };
    }
    if (additive) {
      const rest = [...selection].filter((id) => id !== token.id);
      onSelect(new Set(selection.has(token.id) ? rest : [...rest, token.id]));
      return { move: nothing, end: nothing, cancel: nothing };
    }
    const picked = selection.has(token.id) ? selection : new Set([token.id]);
    if (picked !== selection) onSelect(picked);
    return this.#carry(context, scene, pressed, token, picked);
  }

  #frameSelect(
    context: InputContext,
    scene: Scene,
    { world: from }: PressedAt,
    additive: boolean,
  ): Gesture {
    return {
      move: (_screen, to) => {
        this.view.setSketch({ kind: 'rectangle', from, to });
      },
      end: (to) => {
        this.view.setSketch(undefined);
        const [left, right] = [Math.min(from.x, to.x), Math.max(from.x, to.x)];
        const [top, bottom] = [Math.min(from.y, to.y), Math.max(from.y, to.y)];
        const inside = Object.values(context.state.tokens).filter(({ sceneId, x, y, size }) => {
          // Touching is enough: nobody has to draw round the whole of a dragon.
          const radius = (SIZE_CELLS[size] * scene.grid.size) / 2;
          const nearest = {
            x: Math.min(right, Math.max(left, x)),
            y: Math.min(bottom, Math.max(top, y)),
          };
          return sceneId === scene.id && distance(nearest, { x, y }) < radius;
        });
        const kept = additive ? context.selection : [];
        context.onSelect(new Set([...kept, ...inside.map(({ id }) => id)]));
      },
      cancel: () => {
        this.view.setSketch(undefined);
      },
    };
  }

  #carry(
    context: InputContext,
    scene: Scene,
    pressed: PressedAt,
    lead: Token,
    picked: ReadonlySet<string>,
  ): Gesture {
    const { state, user, onMeasure } = context;
    const carried = Object.values(state.tokens).filter(
      (token) => picked.has(token.id) && canMoveToken(state, user, token),
    );
    if (!carried.some(({ id }) => id === lead.id)) return this.#pan(pressed);
    let isMoving = false;
    let sentAt = 0;
    /** Where the leading token would stand if it were put down now. */
    let target: Point = lead;
    const route = new Route(scene.grid, lead);

    /** The whole group keeps its formation: only the token under the pointer meets the grid. */
    const shift = (world: Point, free: boolean): Point => {
      const hand = {
        x: lead.x + world.x - pressed.world.x,
        y: lead.y + world.y - pressed.world.y,
      };
      const placed =
        free || lead.offGrid ? hand : snapTokenCenter(scene.grid, hand, SIZE_CELLS[lead.size]);
      return { x: placed.x - lead.x, y: placed.y - lead.y };
    };
    const placeAll = (by: Point): readonly (Point & { readonly id: string })[] =>
      carried.map(({ id, x, y }) => ({ id, x: x + by.x, y: y + by.y }));
    const show = (): void => {
      this.view.setSketch({ kind: 'path', points: route.to(target) });
      onMeasure(route.cells(target) * FEET_PER_CELL);
    };
    const putDown = (): void => {
      onMeasure(undefined);
      this.view.setSketch(undefined);
    };
    const putBack = (): void => {
      putDown();
      carried.forEach(({ id }) => {
        this.view.holdToken(id, null, false);
      });
      if (isMoving) this.client.send({ type: 'drag', tokens: [...placeAll({ x: 0, y: 0 })] });
    };

    return {
      move: (screen, world, free) => {
        isMoving ||= distance(screen, pressed.screen) >= DRAG_THRESHOLD;
        if (!isMoving) return;
        const hand = { x: world.x - pressed.world.x, y: world.y - pressed.world.y };
        const tokens = placeAll(hand);
        tokens.forEach(({ id, x, y }) => {
          this.view.holdToken(id, { x, y }, true);
        });
        const by = shift(world, free);
        target = { x: lead.x + by.x, y: lead.y + by.y };
        show();
        const now = performance.now();
        if (now - sentAt < SEND_EVERY_MS) return;
        sentAt = now;
        this.client.send({ type: 'drag', tokens: [...tokens] });
      },
      end: (world, free) => {
        if (!isMoving) return;
        const by = shift(world, free);
        if (!by.x && !by.y) {
          putBack();
          return;
        }
        putDown();
        const moves = placeAll(by);
        moves.forEach(({ id, x, y }) => {
          this.view.holdToken(id, { x, y }, false);
        });
        this.client.run({ type: 'token.move', moves: [...moves] });
        setTimeout(() => {
          moves.forEach(({ id }) => {
            this.view.holdToken(id, null, false);
          });
        }, DROP_TIMEOUT_MS);
      },
      cancel: putBack,
      turn: () => {
        if (!isMoving) return;
        route.turnAt(target);
        show();
      },
    };
  }

  #measure({ onMeasure }: InputContext, { grid }: Scene, { world: from }: PressedAt): Gesture {
    const stop = (): void => {
      onMeasure(undefined);
      this.view.setSketch(undefined);
    };
    const route = new Route(grid, from);
    let end = from;
    const show = (): void => {
      this.view.setSketch({ kind: 'path', points: route.to(end) });
      onMeasure(Math.round(route.cells(end)) * FEET_PER_CELL);
    };
    return {
      move: (_screen, to) => {
        end = to;
        show();
      },
      end: stop,
      cancel: stop,
      turn: () => {
        route.turnAt(end);
        show();
      },
    };
  }

  #point({ world }: PressedAt): Gesture {
    const { user, state } = this.#context ?? {};
    if (user && state) {
      this.view.addPointer(user.name, state.players[user.id]?.color ?? '#d9a441', world);
      this.client.send({ type: 'pointer', point: world });
    }
    return { move: nothing, end: nothing, cancel: nothing };
  }

  #draw(color: string, scene: Scene, { world: from }: PressedAt): Gesture {
    const width = scene.grid.size * PEN_WIDTH;
    let points: readonly Point[] = [from];
    const show = (): void => {
      this.view.setSketch({ kind: 'pen', points, width, color });
    };
    const send = (): void => {
      const drawing = {
        id: crypto.randomUUID(),
        sceneId: scene.id,
        color,
        width,
        // Fractions of a pixel cannot be seen, but would triple the size of a line.
        points: points.map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) })),
      };
      this.client.run({ type: 'drawing.add', drawing });
    };
    show();
    return {
      move: (_screen, to) => {
        const last = points.at(-1) ?? from;
        if (distance(last, to) * this.view.camera.scale < PEN_STEP) return;
        points = [...points, to];
        if (points.length >= MAX_PEN_POINTS) {
          send();
          points = [to];
        }
        show();
      },
      end: () => {
        this.view.setSketch(undefined);
        send();
      },
      cancel: () => {
        this.view.setSketch(undefined);
      },
    };
  }

  /** Takes away whole lines. A player's eraser does not touch what others have drawn. */
  #erase(user: User, scene: Scene, { world }: PressedAt): Gesture {
    const erased = new Set<string>();
    const wipe = (point: Point): void => {
      const { state } = this.#context ?? {};
      if (!state) return;
      const reach = ERASER_REACH / this.view.camera.scale;
      const ids = sceneDrawings(state, scene.id)
        .filter(
          ({ id, authorId }) => !erased.has(id) && (user.role === 'master' || authorId === user.id),
        )
        .filter((drawing) => touches(drawing, point, reach))
        .map(({ id }) => id);
      if (!ids.length) return;
      ids.forEach((id) => erased.add(id));
      this.client.run({ type: 'drawing.erase', ids });
    };
    wipe(world);
    return {
      move: (_screen, to) => {
        wipe(to);
      },
      end: nothing,
      cancel: nothing,
    };
  }

  #ownHandleAt({ user }: InputContext, world: Point): Area | undefined {
    const area = this.view.areaHandleAt(world);
    return area && canChangeArea(user, area) ? area : undefined;
  }

  #figureAt({ areaPen }: InputContext, { grid }: Scene, world: Point, free: boolean): AreaFigure {
    const { shape, length, width } = areaPen;
    const origin = free ? world : snapAreaOrigin(grid, world, areaPen);
    return { shape, length, width, ...origin, angle: this.#angle };
  }

  #showArea({ color }: AreaPen, { grid }: Scene, area: AreaFigure): void {
    this.view.setSketch({ kind: 'area', area, grid, color });
  }

  /** A press chooses the point; a cone or a line is then turned by moving the mouse. */
  #placeArea(context: InputContext, scene: Scene, pressed: PressedAt): Gesture {
    const handle = this.#ownHandleAt(context, pressed.world);
    if (handle) return this.#carryArea(handle, scene);
    const { areaPen } = context;
    let figure = this.#figureAt(context, scene, pressed.world, pressed.free);
    this.#showArea(areaPen, scene, figure);
    return {
      move: (screen, world, free) => {
        if (!TURNABLE.includes(areaPen.shape)) {
          figure = this.#figureAt(context, scene, world, free);
        } else if (distance(screen, pressed.screen) >= DRAG_THRESHOLD) {
          this.#angle = angleTo(figure, world);
          figure = { ...figure, angle: this.#angle };
        }
        this.#showArea(areaPen, scene, figure);
      },
      end: () => {
        this.view.setSketch(undefined);
        const area = {
          ...figure,
          id: crypto.randomUUID(),
          sceneId: scene.id,
          color: areaPen.color,
        };
        this.client.run({ type: 'area.add', area });
      },
      cancel: () => {
        this.view.setSketch(undefined);
      },
    };
  }

  #carryArea(area: Area, { grid }: Scene): Gesture {
    this.view.setSketch(undefined);
    let target: Point | undefined;
    return {
      move: (_screen, world, free) => {
        target = free ? world : snapAreaOrigin(grid, world, area);
        this.view.holdArea(area.id, target);
      },
      end: () => {
        if (!target) return;
        const { id, angle } = area;
        this.client.run({ type: 'area.move', id, x: target.x, y: target.y, angle });
        setTimeout(() => {
          this.view.holdArea(id, null);
        }, DROP_TIMEOUT_MS);
      },
      cancel: () => {
        this.view.holdArea(area.id, null);
      },
    };
  }

  #paintFog({ fogBrush }: InputContext, scene: Scene, { world: from }: PressedAt): Gesture {
    const { operation, kind, cells } = fogBrush;
    const clear = (): void => {
      this.view.setSketch(undefined);
    };
    const draw = (shape: Parameters<typeof this.sendFog>[1]): void => {
      this.sendFog(scene.id, shape);
    };
    if (kind === 'rectangle') {
      const corners = (to: Point, free: boolean): { from: Point; to: Point } =>
        free ? { from, to } : cellRectangle(scene, from, to);
      return {
        move: (_screen, to, free) => {
          this.view.setSketch({ kind: 'rectangle', ...corners(to, free) });
        },
        end: (to, free) => {
          clear();
          draw({ kind, operation, ...corners(to, free) });
        },
        cancel: clear,
      };
    }
    const radius = (cells * scene.grid.size) / 2;
    let points: readonly Point[] = [from];
    return {
      move: (_screen, to) => {
        const last = points.at(-1) ?? from;
        if (distance(last, to) < radius * BRUSH_SPACING) return;
        points = [...points, to];
        if (points.length >= MAX_BRUSH_POINTS) {
          draw({ kind, operation, radius, points: [...points] });
          points = [to];
        }
        this.view.setSketch({ kind: 'brush', points, radius });
      },
      end: () => {
        clear();
        draw({ kind, operation, radius, points: [...points] });
      },
      cancel: clear,
    };
  }

  private sendFog(
    sceneId: string,
    shape: Extract<Parameters<GameClient['run']>[0], { type: 'fog.draw' }>['shape'],
  ): void {
    this.client.run({ type: 'fog.draw', id: crypto.randomUUID(), sceneId, shape });
  }

  #outline({ onOutline }: InputContext, { world: from }: PressedAt): Gesture {
    return {
      move: (_screen, to) => {
        this.view.setSketch({ kind: 'rectangle', from, to });
      },
      end: (to) => {
        this.view.setSketch(undefined);
        onOutline(from, to);
      },
      cancel: () => {
        this.view.setSketch(undefined);
      },
    };
  }
}

/** A way with corners: from the start through every point where the space bar was pressed. */
class Route {
  #corners: readonly Point[];

  constructor(
    private readonly grid: Scene['grid'],
    start: Point,
  ) {
    this.#corners = [start];
  }

  turnAt(point: Point): void {
    const last = this.#corners.at(-1);
    if (last?.x !== point.x || last.y !== point.y) this.#corners = [...this.#corners, point];
  }

  to(end: Point): readonly Point[] {
    return [...this.#corners, end];
  }

  cells(end: Point): number {
    return this.to(end).reduce((sum, point, index, points) => {
      const previous = points[index - 1];
      return previous ? sum + distanceInCells(this.grid, previous, point) : sum;
    }, 0);
  }
}

/** A cube lines up with the cells; the others start at a corner, a side or the middle of one. */
const snapAreaOrigin = (
  grid: Scene['grid'],
  point: Point,
  { shape, length }: Pick<Area, 'shape' | 'length'>,
): Point => {
  if (shape === 'cube') return snapTokenCenter(grid, point, length / FEET_PER_CELL);
  const step = grid.size / 2;
  const snap = (value: number, offset: number): number =>
    Math.round((value - offset) / step) * step + offset;
  return { x: snap(point.x, grid.offsetX), y: snap(point.y, grid.offsetY) };
};

/** Every cell touched by the frame, whole. */
function cellRectangle({ grid }: Scene, from: Point, to: Point): { from: Point; to: Point } {
  const first = snapToGrid(grid, { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y) });
  const last = snapToGrid(grid, { x: Math.max(from.x, to.x), y: Math.max(from.y, to.y) });
  return { from: first, to: { x: last.x + grid.size, y: last.y + grid.size } };
}
