import type { DicePattern } from '@shared/rules/dice-skin';
import { seededRandom } from './seeded-random';

/** Draws over the colour of the die on a square with the corner at the origin and sides of 1. */
type PatternPainter = (
  context: CanvasRenderingContext2D,
  accent: string,
  random: () => number,
) => void;

const FULL_TURN = Math.PI * 2;

const VEINS = 7;
const VEIN_STEPS = 14;
const CLOUDS = 5;

const paintMarble: PatternPainter = (context, accent, random) => {
  for (let index = 0; index < CLOUDS; index += 1) {
    const [x, y, radius] = [random(), random(), 0.2 + random() * 0.25];
    const cloud = context.createRadialGradient(x, y, 0, x, y, radius);
    cloud.addColorStop(0, accent);
    cloud.addColorStop(1, `${accent}00`);
    context.globalAlpha = 0.4;
    context.fillStyle = cloud;
    context.fillRect(0, 0, 1, 1);
  }
  for (let vein = 0; vein < VEINS; vein += 1) {
    const isMain = vein < 2;
    let angle = 0.5 + random() * 0.6;
    let x = -0.1 + random() * 0.6;
    let y = -0.1;
    if (vein % 2) [x, y] = [y, x];
    context.globalAlpha = isMain ? 0.9 : 0.55;
    for (let step = 0; step < VEIN_STEPS; step += 1) {
      context.beginPath();
      context.moveTo(x, y);
      angle += (random() - 0.5) * 0.9;
      x += Math.cos(angle) * 0.11;
      y += Math.sin(angle) * 0.11;
      context.lineTo(x, y);
      context.lineWidth = (isMain ? 0.024 : 0.01) * (0.5 + random());
      context.stroke();
    }
  }
};

const DUST = 80;
const BIG_STARS = 14;

const paintStars: PatternPainter = (context, accent, random) => {
  for (let index = 0; index < DUST; index += 1) {
    context.globalAlpha = 0.35 + random() * 0.6;
    context.beginPath();
    context.arc(random(), random(), 0.004 + random() * 0.007, 0, FULL_TURN);
    context.fill();
  }
  for (let index = 0; index < BIG_STARS; index += 1) {
    const [x, y, size] = [random(), random(), 0.045 + random() * 0.06];
    const glow = context.createRadialGradient(x, y, 0, x, y, size);
    glow.addColorStop(0, accent);
    glow.addColorStop(1, `${accent}00`);
    context.globalAlpha = 0.45;
    context.fillStyle = glow;
    context.fillRect(x - size, y - size, size * 2, size * 2);
    context.globalAlpha = 1;
    context.fillStyle = accent;
    context.beginPath();
    context.moveTo(x, y - size);
    context.quadraticCurveTo(x, y, x + size, y);
    context.quadraticCurveTo(x, y, x, y + size);
    context.quadraticCurveTo(x, y, x - size, y);
    context.quadraticCurveTo(x, y, x, y - size);
    context.fill();
  }
};

const STRIPE_STEP = 0.2;

const paintStripes: PatternPainter = (context) => {
  context.globalAlpha = 0.85;
  for (let start = -1; start < 1; start += STRIPE_STEP) {
    for (const [shift, width] of [
      [0, 0.07],
      [0.1, 0.012],
    ] as const) {
      context.lineWidth = width;
      context.beginPath();
      context.moveTo(start + shift - 0.1, 1.1);
      context.lineTo(start + shift + 1.1, -0.1);
      context.stroke();
    }
  }
};

const SCALE_COLUMNS = 7;
const SCALE_ROWS = 12;

const paintScales: PatternPainter = (context, accent) => {
  const radius = 0.5 / SCALE_COLUMNS;
  const base = context.fillStyle;
  // From the bottom up, so that every row overlaps the one below it.
  for (let row = SCALE_ROWS; row >= -1; row -= 1) {
    for (let column = -1; column <= SCALE_COLUMNS; column += 1) {
      const x = (column * 2 + 1 + (row % 2 ? 1 : 0)) * radius;
      const y = row / SCALE_ROWS;
      context.beginPath();
      context.arc(x, y, radius, 0, FULL_TURN);
      context.globalAlpha = 1;
      context.fillStyle = base;
      context.fill();
      const sheen = context.createLinearGradient(x, y - radius * 0.2, x, y + radius);
      sheen.addColorStop(0, `${accent}00`);
      sheen.addColorStop(1, accent);
      context.globalAlpha = 0.5;
      context.fillStyle = sheen;
      context.fill();
      context.globalAlpha = 0.8;
      context.lineWidth = 0.006;
      context.stroke();
    }
  }
};

const SCRATCHES = 260;

const paintMetal: PatternPainter = (context, accent, random) => {
  for (let index = 0; index < SCRATCHES; index += 1) {
    const [x, y, length] = [random() * 1.4 - 0.4, random(), 0.2 + random() * 0.6];
    context.strokeStyle = index % 2 ? accent : '#000000';
    context.globalAlpha = 0.05 + random() * 0.17;
    context.lineWidth = 0.002 + random() * 0.003;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + length, y);
    context.stroke();
  }
};

const PAINTERS: Readonly<Partial<Record<DicePattern, PatternPainter>>> = {
  marble: paintMarble,
  stars: paintStars,
  stripes: paintStripes,
  scales: paintScales,
  metal: paintMetal,
};

interface PatternSquare {
  readonly pattern: DicePattern;
  readonly color: string;
  readonly accent: string;
  readonly left: number;
  readonly top: number;
  readonly size: number;
  /** The same seed always gives the same drawing. */
  readonly seed: string;
}

/** Fills a square with the colour of the die and the pattern on it. */
export function paintPattern(
  context: CanvasRenderingContext2D,
  { pattern, color, accent, left, top, size, seed }: PatternSquare,
): void {
  context.save();
  context.translate(left, top);
  context.scale(size, size);
  context.beginPath();
  context.rect(0, 0, 1, 1);
  context.clip();
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  context.lineCap = 'round';
  context.strokeStyle = accent;
  if (pattern !== 'scales') context.fillStyle = accent;
  PAINTERS[pattern]?.(context, accent, seededRandom(`${pattern}/${seed}`));
  context.restore();
}
