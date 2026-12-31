import { Texture } from 'pixi.js';
import type { Token } from '@shared/game/state';
import type { Point } from '@shared/geometry';

/** Wings and shadow of a flying token. Everything is in sides of the token, from its middle. */
export const FLIGHT = { lift: 0.07, width: 2.4, height: 1.6 } as const;

const PIXELS_PER_SIDE = 256;
/** The picture of a token has round corners; the wings meet it a little below its edge. */
const TOKEN = { radius: 0.49, corner: 0.1 } as const;
const SHADOW = { drop: 0.13, reach: 0.6, flatness: 0.92, opacity: 0.55 } as const;
const COLORS = {
  outline: '#26302d',
  crease: '#8d8a7c',
  root: '#cfcbbb',
  tip: '#fffdf4',
} as const;
/** Without the outline pale wings would be lost on a pale map. */
const OUTLINE = 0.05;
const CREASE = 0.012;
/** Thickness of the front edge, which covers the roots of the feathers. */
const EDGE = 0.05;

interface Feather {
  readonly from: Point;
  /** Degrees, clockwise from the direction away from the token. */
  readonly angle: number;
  readonly length: number;
  readonly width: number;
}

interface FeatherRow {
  readonly count: number;
  /** Places on the arm where the row starts and ends: 0 at the token, 1 at the end of the wing. */
  readonly along: readonly [number, number];
  readonly angle: readonly [number, number];
  readonly length: readonly [number, number];
  readonly width: number;
}

/** The bone the feathers grow from, for the wing on the right: a curve through three points. */
const ARM: readonly [Point, Point, Point] = [
  { x: 0.34, y: 0.06 },
  { x: 0.56, y: -0.42 },
  { x: 0.8, y: -0.44 },
];
/** From the lowest layer to the highest. */
const ROWS: readonly FeatherRow[] = [
  { count: 11, along: [0.12, 1], angle: [88, -8], length: [0.3, 0.32], width: 0.058 },
  { count: 9, along: [0.14, 0.94], angle: [82, 6], length: [0.19, 0.2], width: 0.052 },
  { count: 8, along: [0.14, 0.9], angle: [70, 4], length: [0.1, 0.11], width: 0.045 },
];

const between = ([from, to]: readonly [number, number], share: number): number =>
  from + (to - from) * share;

const onArm = (share: number): Point => {
  const [start, bend, end] = ARM;
  const mix = (axis: 'x' | 'y'): number =>
    (1 - share) ** 2 * start[axis] + 2 * (1 - share) * share * bend[axis] + share ** 2 * end[axis];
  return { x: mix('x'), y: mix('y') };
};

/** The outermost feather comes last, so that it lies on top of its neighbours. */
const feathersOf = ({ count, along, angle, length, width }: FeatherRow): readonly Feather[] =>
  Array.from({ length: count }, (_, index) => {
    const share = index / (count - 1);
    return {
      from: onArm(between(along, share)),
      angle: between(angle, share),
      length: between(length, share),
      width,
    };
  });

const FEATHERS = ROWS.flatMap(feathersOf);

function featherPath({ from, angle, length, width }: Feather): Path2D {
  const path = new Path2D();
  path.moveTo(0, 0);
  path.bezierCurveTo(length * 0.25, -width, length * 0.85, -width, length, 0);
  path.bezierCurveTo(length * 0.9, width, length * 0.3, width, 0, 0);
  const placed = new Path2D();
  placed.addPath(path, new DOMMatrix().translate(from.x, from.y).rotate(angle));
  return placed;
}

function armPath(): Path2D {
  const [start, bend, end] = ARM;
  const path = new Path2D();
  path.moveTo(start.x, start.y);
  path.quadraticCurveTo(bend.x, bend.y, end.x, end.y);
  return path;
}

function drawWing(context: OffscreenCanvasRenderingContext2D): void {
  const paths = FEATHERS.map(featherPath);
  const arm = armPath();
  context.strokeStyle = COLORS.outline;
  context.lineWidth = OUTLINE;
  paths.forEach((path) => {
    context.stroke(path);
  });
  context.lineWidth = EDGE + OUTLINE;
  context.stroke(arm);
  const [start, , end] = ARM;
  const shine = context.createLinearGradient(start.x, 0, end.x, 0);
  shine.addColorStop(0, COLORS.root);
  shine.addColorStop(1, COLORS.tip);
  context.fillStyle = shine;
  context.strokeStyle = COLORS.crease;
  context.lineWidth = CREASE;
  paths.forEach((path) => {
    context.fill(path);
    context.stroke(path);
  });
  context.lineWidth = EDGE + 2 * CREASE;
  context.stroke(arm);
  context.strokeStyle = shine;
  context.lineWidth = EDGE;
  context.stroke(arm);
}

function drawShadow(context: OffscreenCanvasRenderingContext2D): void {
  const { drop, reach, flatness, opacity } = SHADOW;
  context.save();
  context.translate(0, FLIGHT.lift + drop);
  context.scale(1, flatness);
  const shade = context.createRadialGradient(0, 0, 0, 0, 0, reach);
  shade.addColorStop(0, `rgb(0 0 0 / ${opacity})`);
  shade.addColorStop(0.7, `rgb(0 0 0 / ${opacity})`);
  shade.addColorStop(1, 'rgb(0 0 0 / 0)');
  context.fillStyle = shade;
  context.fillRect(-reach, -reach, 2 * reach, 2 * reach);
  context.restore();
}

/** What is hidden by the token is cut out, or it would show through one that is half visible. */
function cutToken(context: OffscreenCanvasRenderingContext2D, shape: Token['shape']): void {
  const { radius, corner } = TOKEN;
  context.globalCompositeOperation = 'destination-out';
  context.beginPath();
  if (shape === 'circle') context.arc(0, 0, radius, 0, 2 * Math.PI);
  else context.roundRect(-radius, -radius, 2 * radius, 2 * radius, corner);
  context.fill();
}

function createFlightTexture(shape: Token['shape']): Texture {
  const canvas = new OffscreenCanvas(
    FLIGHT.width * PIXELS_PER_SIDE,
    FLIGHT.height * PIXELS_PER_SIDE,
  );
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas');
  context.translate(canvas.width / 2, canvas.height / 2);
  context.scale(PIXELS_PER_SIDE, PIXELS_PER_SIDE);
  context.lineJoin = 'round';
  context.lineCap = 'round';
  drawShadow(context);
  drawWing(context);
  context.scale(-1, 1);
  drawWing(context);
  cutToken(context, shape);
  const texture = Texture.from(canvas.transferToImageBitmap());
  texture.source.autoGenerateMipmaps = true;
  texture.source.updateMipmaps();
  return texture;
}

/** One picture for all flying tokens of a shape, drawn when the first of them takes off. */
export class FlightTextures {
  readonly #textures = new Map<Token['shape'], Texture>();

  get(shape: Token['shape']): Texture {
    const texture = this.#textures.get(shape) ?? createFlightTexture(shape);
    this.#textures.set(shape, texture);
    return texture;
  }

  destroy(): void {
    this.#textures.forEach((texture) => {
      texture.destroy(true);
    });
    this.#textures.clear();
  }
}
