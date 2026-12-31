import { Container, Sprite, Texture } from 'pixi.js';
import type { Condition } from '@shared/rules/conditions';
import { CONDITION_ICONS, ICON_EDGE, ICON_GRID, ICON_INK } from '../conditions/condition-icons';
import { layOutIcons } from './icon-layout';

/** Four times the largest icon, so that its smaller copies match the pixels of the screen. */
const TEXTURE_SIDE = 72;
const REST_BACKGROUND = '#3a4541';
const REST_FONT = '700 12px "Segoe UI", system-ui, sans-serif';
const REST_WIDTH = 18;

/** Icons shared by all tokens of the scene; each is drawn once, when first needed. */
export class IconTextures {
  readonly #textures = new Map<string, Texture>();

  condition(condition: Condition): Texture {
    const { background, layers } = CONDITION_ICONS[condition];
    return this.#get(condition, background, (context) => {
      layers.forEach(({ path, width, isGap }) => {
        const shape = new Path2D(path);
        const color = isGap ? background : ICON_INK;
        if (!width) {
          context.fillStyle = color;
          context.fill(shape);
          return;
        }
        context.strokeStyle = color;
        context.lineWidth = width;
        context.stroke(shape);
      });
    });
  }

  /** "+3": so many more did not fit. */
  rest(count: number): Texture {
    const text = `+${count}`;
    return this.#get(text, REST_BACKGROUND, (context) => {
      context.fillStyle = ICON_INK;
      context.font = REST_FONT;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(text, ICON_GRID / 2, ICON_GRID / 2 + 0.5, REST_WIDTH);
    });
  }

  destroy(): void {
    this.#textures.forEach((texture) => {
      texture.destroy(true);
    });
    this.#textures.clear();
  }

  #get(
    key: string,
    background: string,
    draw: (context: OffscreenCanvasRenderingContext2D) => void,
  ): Texture {
    const known = this.#textures.get(key);
    if (known) return known;
    const canvas = new OffscreenCanvas(TEXTURE_SIDE, TEXTURE_SIDE);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No 2D canvas');
    context.scale(TEXTURE_SIDE / ICON_GRID, TEXTURE_SIDE / ICON_GRID);
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.beginPath();
    context.arc(ICON_GRID / 2, ICON_GRID / 2, ICON_EDGE.radius, 0, 2 * Math.PI);
    context.fillStyle = background;
    context.fill();
    context.strokeStyle = ICON_EDGE.color;
    context.lineWidth = ICON_EDGE.width;
    context.stroke();
    draw(context);
    const texture = Texture.from(canvas.transferToImageBitmap());
    texture.source.autoGenerateMipmaps = true;
    texture.source.updateMipmaps();
    this.#textures.set(key, texture);
    return texture;
  }
}

/** Icons of conditions below one token, laid out in pixels of the screen. */
export class ConditionRow {
  readonly container = new Container<Sprite>();
  #conditions: readonly Condition[] = [];

  constructor(private readonly textures: IconTextures) {}

  update(conditions: readonly Condition[]): void {
    // The token itself is crossed out when dead.
    this.#conditions = conditions.filter((condition) => condition !== 'dead');
    const missing = this.#conditions.length - this.container.children.length;
    Array.from({ length: Math.max(0, missing) }).forEach(() => {
      this.container.addChild(new Sprite({ anchor: 0.5, roundPixels: true }));
    });
  }

  /** Runs in every frame, so it only moves the sprites there are. Returns the height taken. */
  arrange(tokenWidth: number): number {
    const { size, step, perRow, places, rest, height } = layOutIcons(
      this.#conditions.length,
      tokenWidth,
    );
    this.container.children.forEach((sprite, index) => {
      const condition = this.#conditions[index];
      sprite.visible = index < places && condition !== undefined;
      if (!sprite.visible || !condition) return;
      const isRest = rest > 0 && index === places - 1;
      sprite.texture = isRest ? this.textures.rest(rest) : this.textures.condition(condition);
      sprite.setSize(size);
      const row = Math.floor(index / perRow);
      const inRow = Math.min(perRow, places - row * perRow);
      sprite.position.set(((index % perRow) - (inRow - 1) / 2) * step, row * step + size / 2);
    });
    return height;
  }
}
