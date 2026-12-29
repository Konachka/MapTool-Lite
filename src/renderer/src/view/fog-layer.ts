import { Container, Sprite, Texture } from 'pixi.js';
import { rectangleArea } from '@shared/game/fog';
import type { FogShape, FogStroke } from '@shared/game/state';
import type { Size } from '@shared/geometry';

const LONGEST_SIDE = 2048;
const FOG_COLOR = '#0b100f';
/** The Master must see through the fog what is going on beneath it. */
const MASTER_OPACITY = 0.55;

/** One dark sheet over the map with holes where the players may look. */
export class FogLayer {
  readonly container = new Container();
  readonly #canvas: HTMLCanvasElement;
  readonly #context: CanvasRenderingContext2D;
  readonly #texture: Texture;
  readonly #scale: number;
  #drawn: readonly FogStroke[] = [];

  constructor(map: Size, isMaster: boolean) {
    this.#scale = Math.min(1, LONGEST_SIDE / Math.max(map.width, map.height));
    this.#canvas = document.createElement('canvas');
    this.#canvas.width = Math.ceil(map.width * this.#scale);
    this.#canvas.height = Math.ceil(map.height * this.#scale);
    const context = this.#canvas.getContext('2d');
    if (!context) throw new Error('No 2D canvas');
    this.#context = context;
    this.#cover();
    this.#texture = Texture.from(this.#canvas);
    const sprite = new Sprite(this.#texture);
    sprite.setSize(map.width, map.height);
    sprite.alpha = isMaster ? MASTER_OPACITY : 1;
    this.container.addChild(sprite);
  }

  /** Returns whether the holes in the fog are different now. */
  update(enabled: boolean, strokes: readonly FogStroke[]): boolean {
    this.container.visible = enabled;
    const isContinued = this.#drawn.every((stroke, index) => stroke.id === strokes[index]?.id);
    if (isContinued && strokes.length === this.#drawn.length) return false;
    if (!isContinued) this.#cover();
    strokes.slice(isContinued ? this.#drawn.length : 0).forEach(({ shape }) => {
      this.#draw(shape);
    });
    this.#drawn = strokes;
    this.#texture.source.update();
    return true;
  }

  destroy(): void {
    this.container.destroy({ children: true });
    this.#texture.destroy(true);
  }

  #cover(): void {
    this.#context.globalCompositeOperation = 'source-over';
    this.#context.fillStyle = FOG_COLOR;
    this.#context.fillRect(0, 0, this.#canvas.width, this.#canvas.height);
  }

  #draw(shape: FogShape): void {
    const context = this.#context;
    context.save();
    context.scale(this.#scale, this.#scale);
    context.globalCompositeOperation =
      shape.operation === 'reveal' ? 'destination-out' : 'source-over';
    context.fillStyle = FOG_COLOR;
    context.strokeStyle = FOG_COLOR;
    if (shape.kind === 'rectangle') {
      const { left, top, right, bottom } = rectangleArea(shape.from, shape.to);
      context.fillRect(left, top, right - left, bottom - top);
    } else {
      const [first, ...rest] = shape.points;
      context.lineWidth = 2 * shape.radius;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      if (first) context.moveTo(first.x, first.y);
      // A stroke of a single point still leaves a round spot.
      if (first && !rest.length) context.lineTo(first.x, first.y);
      rest.forEach(({ x, y }) => {
        context.lineTo(x, y);
      });
      context.stroke();
    }
    context.restore();
  }
}
