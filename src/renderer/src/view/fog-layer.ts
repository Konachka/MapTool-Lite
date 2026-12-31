import { Container, Sprite, Texture } from 'pixi.js';
import { rectangleArea } from '@shared/game/fog';
import type { FogShape, FogStroke } from '@shared/game/state';
import type { Size } from '@shared/geometry';

const LONGEST_SIDE = 2048;
const FOG_COLOR = '#0b100f';
/** The Master must see through the fog what is going on beneath it. */
const MASTER_OPACITY = 0.55;

/** How far the fog reaches into what is revealed, in cells. */
const FEATHER_CELLS = 0.2;
/** Laid over itself this many times, the blurred fog is almost solid where the hard edge begins. */
const FEATHER_DOUBLINGS = 2;

/** One dark sheet over the map with holes where the players may look. */
export class FogLayer {
  readonly container = new Container();
  /** What is covered, with hard edges. */
  readonly #mask: CanvasRenderingContext2D;
  /** What is shown: the same with edges that fade inwards, never past what is revealed. */
  readonly #sheet: CanvasRenderingContext2D;
  readonly #texture: Texture;
  readonly #scale: number;
  #drawn: readonly FogStroke[] = [];
  #cell = 0;

  constructor(map: Size, isMaster: boolean) {
    this.#scale = Math.min(1, LONGEST_SIDE / Math.max(map.width, map.height));
    this.#mask = this.#createCanvas(map);
    this.#sheet = this.#createCanvas(map);
    this.#cover();
    this.#texture = Texture.from(this.#sheet.canvas);
    const sprite = new Sprite(this.#texture);
    sprite.setSize(map.width, map.height);
    sprite.alpha = isMaster ? MASTER_OPACITY : 1;
    this.container.addChild(sprite);
  }

  /** Returns whether the holes in the fog are different now. */
  update(enabled: boolean, strokes: readonly FogStroke[], cell: number): boolean {
    this.container.visible = enabled;
    const isContinued = this.#drawn.every((stroke, index) => stroke.id === strokes[index]?.id);
    const isSame = isContinued && strokes.length === this.#drawn.length;
    if (isSame && cell === this.#cell) return false;
    this.#cell = cell;
    if (!isContinued) this.#cover();
    strokes.slice(isContinued ? this.#drawn.length : 0).forEach(({ shape }) => {
      this.#draw(shape);
    });
    this.#drawn = strokes;
    this.#soften();
    this.#texture.source.update();
    return !isSame;
  }

  destroy(): void {
    this.container.destroy({ children: true });
    this.#texture.destroy(true);
  }

  #createCanvas(map: Size): CanvasRenderingContext2D {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(map.width * this.#scale);
    canvas.height = Math.ceil(map.height * this.#scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No 2D canvas');
    return context;
  }

  #cover(): void {
    const { canvas } = this.#mask;
    this.#mask.globalCompositeOperation = 'source-over';
    this.#mask.fillStyle = FOG_COLOR;
    this.#mask.fillRect(0, 0, canvas.width, canvas.height);
  }

  #soften(): void {
    const sheet = this.#sheet;
    const { canvas } = sheet;
    sheet.clearRect(0, 0, canvas.width, canvas.height);
    sheet.filter = `blur(${FEATHER_CELLS * this.#cell * this.#scale}px)`;
    sheet.drawImage(this.#mask.canvas, 0, 0);
    sheet.filter = 'none';
    Array.from({ length: FEATHER_DOUBLINGS }).forEach(() => {
      sheet.drawImage(canvas, 0, 0);
    });
    sheet.drawImage(this.#mask.canvas, 0, 0);
  }

  #draw(shape: FogShape): void {
    const context = this.#mask;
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
