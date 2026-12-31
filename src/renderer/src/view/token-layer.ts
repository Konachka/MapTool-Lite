import { Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { Token } from '@shared/game/state';
import type { Point } from '@shared/geometry';
import type { Grid } from '@shared/grid';
import type { HitPoints } from '@shared/rules/character';
import { SIZE_CELLS, type Condition } from '@shared/rules/conditions';
import type { Settings } from '@shared/settings';
import { ConditionRow, IconTextures } from './condition-row';
import { FLIGHT, FlightTextures } from './flight-texture';
import { createTokenTexture, lookKey } from './token-texture';

export interface TokenModel {
  readonly token: Token;
  readonly hitPoints: HitPoints | null;
  /** It is this one's turn in the battle. */
  readonly isActing: boolean;
  readonly conditions: readonly Condition[];
}

export interface TokenOptions {
  /** `hover` names the selected tokens and the one below the pointer. */
  readonly names: Settings['tokenNames'];
  /** Whether to show icons of conditions. */
  readonly conditions: boolean;
}

export const DEFAULT_TOKEN_OPTIONS: TokenOptions = { names: 'always', conditions: true };

interface TokenView {
  readonly container: Container;
  /** Wings and shadow; lies below all tokens, so that it never covers a neighbour. */
  readonly flight: Sprite;
  readonly picture: Sprite;
  readonly marks: Graphics;
  readonly icons: ConditionRow;
  readonly label: Text;
  model: TokenModel;
  look: string;
  /** Where it is drawn now; glides towards the position in the model. */
  shown: Point;
  /** Overrides the model while somebody is dragging it. */
  held: Point | undefined;
}

const GLIDE = 0.3;
const ARRIVED = 0.5;
const HIDDEN_OPACITY = 0.45;
const DEAD_OPACITY = 0.6;
const LABEL_SIZE = 13;
const LABEL_GAP = 3;
/** On screen; a smaller token shows only its picture. */
const SMALLEST_LABELLED = 34;
const SELECTION_COLOR = '#ffffff';
const TURN_COLOR = '#f2c14e';
const TURN_WIDTH = 5;
const DANGER_COLOR = '#d0432f';
const HEALTH_COLORS = [
  [0.5, '#58b368'],
  [0.25, '#d9a441'],
  [0, DANGER_COLOR],
] as const;
const BAR = { width: 0.8, height: 5, inset: 0.08 } as const;

/** All tokens of the scene. Coordinates are those of the world, which the parent scales. */
export class TokenLayer {
  readonly #flights = new Container<Sprite>({ sortableChildren: true });
  readonly #tokens = new Container({ sortableChildren: true });
  readonly container = new Container({ children: [this.#flights, this.#tokens] });
  readonly #views = new Map<string, TokenView>();
  readonly #textures = new Map<string, Promise<Texture>>();
  readonly #iconTextures = new IconTextures();
  readonly #flightTextures = new FlightTextures();
  #selected: ReadonlySet<string> = new Set();
  #hovered: string | undefined;
  #options = DEFAULT_TOKEN_OPTIONS;
  #grid: Grid | undefined;
  #destroyed = false;

  constructor(private readonly onChange: () => void) {}

  update(models: readonly TokenModel[], grid: Grid): void {
    this.#grid = grid;
    const present = new Set(models.map(({ token }) => token.id));
    this.#views.forEach((view, id) => {
      if (present.has(id)) return;
      view.container.destroy({ children: true });
      view.flight.destroy();
      this.#views.delete(id);
    });
    models.forEach((model) => {
      const view = this.#views.get(model.token.id) ?? this.#create(model);
      // The host has answered the drag, so its word replaces the hand's.
      if (view.model.token !== model.token) view.held = undefined;
      view.model = model;
      view.container.zIndex = model.token.order;
      view.flight.zIndex = model.token.order;
      this.#dress(view);
    });
  }

  select(ids: ReadonlySet<string>): void {
    this.#selected = ids;
  }

  setHovered(id: string | undefined): void {
    this.#hovered = id;
  }

  setOptions(options: TokenOptions): void {
    this.#options = options;
  }

  /** Shows tokens where a hand holds them; `null` puts them back. */
  hold(id: string, point: Point | null, immediately: boolean): void {
    const view = this.#views.get(id);
    if (!view) return;
    view.held = point ?? undefined;
    if (point && immediately) view.shown = point;
  }

  /** Topmost first. */
  at(point: Point): Token | undefined {
    return [...this.#views.values()]
      .toSorted((a, b) => b.model.token.order - a.model.token.order)
      .find(({ shown, model }) => {
        const radius = this.#side(model.token) / 2;
        const middle = shown.y - this.#lift(model.token);
        const [dx, dy] = [Math.abs(point.x - shown.x), Math.abs(point.y - middle)];
        return model.token.shape === 'circle'
          ? Math.hypot(dx, dy) <= radius
          : Math.max(dx, dy) <= radius;
      })?.model.token;
  }

  position(id: string): Point | undefined {
    return this.#views.get(id)?.shown;
  }

  /** Moves everything a step closer to its place. Returns whether another frame is needed. */
  draw(scale: number): boolean {
    const moving = [...this.#views.values()].map((view) => {
      const target = view.held ?? view.model.token;
      const [dx, dy] = [target.x - view.shown.x, target.y - view.shown.y];
      const arrived = Math.hypot(dx, dy) * scale < ARRIVED;
      view.shown = arrived
        ? { x: target.x, y: target.y }
        : { x: view.shown.x + dx * GLIDE, y: view.shown.y + dy * GLIDE };
      this.#place(view, scale);
      return !arrived;
    });
    return moving.includes(true);
  }

  destroy(): void {
    this.#destroyed = true;
    this.container.destroy({ children: true });
    this.#textures.forEach((texture) => void release(texture));
    this.#textures.clear();
    this.#iconTextures.destroy();
    this.#flightTextures.destroy();
  }

  #side({ size }: Token): number {
    return (this.#grid?.size ?? 0) * SIZE_CELLS[size];
  }

  /** How far above its place on the ground a token is drawn. */
  #lift(token: Token): number {
    return token.flying ? this.#side(token) * FLIGHT.lift : 0;
  }

  #create(model: TokenModel): TokenView {
    const flight = new Sprite({ texture: Texture.EMPTY, anchor: 0.5 });
    const picture = new Sprite({ texture: Texture.EMPTY, anchor: 0.5 });
    const marks = new Graphics();
    const icons = new ConditionRow(this.#iconTextures);
    const label = new Text({
      anchor: { x: 0.5, y: 0 },
      style: {
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: LABEL_SIZE,
        fontWeight: '600',
        fill: '#ffffff',
        align: 'center',
        stroke: { color: '#101816', width: 4, join: 'round' },
      },
    });
    const container = new Container({ children: [picture, marks, icons.container, label] });
    this.#flights.addChild(flight);
    this.#tokens.addChild(container);
    const view: TokenView = {
      container,
      flight,
      picture,
      marks,
      icons,
      label,
      model,
      look: '',
      shown: { x: model.token.x, y: model.token.y },
      held: undefined,
    };
    this.#views.set(model.token.id, view);
    return view;
  }

  #dress(view: TokenView): void {
    const { token, conditions } = view.model;
    view.label.text = token.name;
    view.icons.update(conditions);
    const look = lookKey(token);
    if (look === view.look) return;
    view.look = look;
    void this.#loadTexture(view, look);
  }

  async #loadTexture(view: TokenView, look: string): Promise<void> {
    const loading = this.#textures.get(look) ?? createTokenTexture(view.model.token);
    this.#textures.set(look, loading);
    try {
      const texture = await loading;
      if (this.#destroyed || view.look !== look || view.picture.destroyed) return;
      view.picture.texture = texture;
      this.onChange();
    } catch (error) {
      console.error('A token could not be drawn', error);
    }
  }

  #place(view: TokenView, scale: number): void {
    const { container, flight, picture, marks, icons, label, model, shown } = view;
    const { token, hitPoints } = model;
    const side = this.#side(token);
    const onScreen = side * scale;
    const isDead = token.conditions.includes('dead');
    container.position.set(shown.x, shown.y);
    // Only its owner and the Master ever receive an invisible token.
    const isUnseen = token.hidden || token.conditions.includes('invisible');
    const opacity = isUnseen ? HIDDEN_OPACITY : 1;
    picture.setSize(side);
    picture.angle = token.rotation;
    picture.alpha = isDead ? opacity * DEAD_OPACITY : opacity;
    marks.alpha = opacity;
    const lift = this.#lift(token);
    picture.y = -lift;
    marks.y = -lift;
    flight.visible = token.flying;
    if (token.flying) {
      flight.texture = this.#flightTextures.get(token.shape);
      flight.setSize(side * FLIGHT.width, side * FLIGHT.height);
      flight.position.set(shown.x, shown.y - lift);
      flight.alpha = picture.alpha;
    }
    const isLarge = onScreen >= SMALLEST_LABELLED;
    const below = side / 2 + LABEL_GAP / scale;
    icons.container.visible = this.#options.conditions && isLarge;
    icons.container.scale.set(1 / scale);
    icons.container.y = below;
    const iconsHeight = icons.container.visible ? icons.arrange(onScreen) : 0;
    label.visible = Boolean(label.text) && isLarge && this.#isNamed(token.id);
    label.scale.set(1 / scale);
    label.y = below + iconsHeight / scale;

    marks.clear();
    if (isDead) this.#drawCross(marks, side);
    if (hitPoints && onScreen >= SMALLEST_LABELLED) drawHealth(marks, hitPoints, side, scale);
    if (model.isActing) {
      drawOutline(marks, token, side / 2 + (2 + TURN_WIDTH) / scale).stroke({
        width: TURN_WIDTH / scale,
        color: TURN_COLOR,
      });
    }
    if (this.#selected.has(token.id)) {
      drawOutline(marks, token, side / 2 + 2 / scale).stroke({
        width: 2.5 / scale,
        color: SELECTION_COLOR,
      });
    }
  }

  #isNamed(id: string): boolean {
    const { names } = this.#options;
    if (names === 'hover') return id === this.#hovered || this.#selected.has(id);
    return names === 'always';
  }

  #drawCross(marks: Graphics, side: number): void {
    const arm = side * 0.32;
    marks
      .moveTo(-arm, -arm)
      .lineTo(arm, arm)
      .moveTo(arm, -arm)
      .lineTo(-arm, arm)
      .stroke({ width: side * 0.07, color: DANGER_COLOR, cap: 'round' });
  }
}

const drawOutline = (marks: Graphics, { shape }: Token, radius: number): Graphics =>
  shape === 'circle'
    ? marks.circle(0, 0, radius)
    : marks.rect(-radius, -radius, 2 * radius, 2 * radius);

const release = async (texture: Promise<Texture>): Promise<void> => {
  try {
    (await texture).destroy(true);
  } catch {
    // It was never created; the failure has already been reported by whoever asked for it.
  }
};

function drawHealth(marks: Graphics, hitPoints: HitPoints, side: number, scale: number): void {
  const { current, max, temporary } = hitPoints;
  if (max <= 0) return;
  const share = Math.min(1, Math.max(0, current / max));
  const color = HEALTH_COLORS.find(([from]) => share > from)?.[1] ?? DANGER_COLOR;
  const width = side * BAR.width;
  const height = BAR.height / scale;
  const [left, top] = [-width / 2, side / 2 - side * BAR.inset - height];
  marks.rect(left, top, width, height).fill({ color: '#101816', alpha: 0.85 });
  marks.rect(left, top, width * share, height).fill(color);
  if (temporary > 0) {
    marks.rect(left, top, width, height).stroke({ width: 1.5 / scale, color: '#7fc4e8' });
  }
}
