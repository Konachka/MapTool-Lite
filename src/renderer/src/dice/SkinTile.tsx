import { useEffect, useRef, type ReactElement } from 'react';
import type { DiceSkin } from '@shared/rules/dice-skin';
import { paintPattern } from './die-patterns';
import { drawLabel, labelStyleOf } from './die-texture';
import { contrastingInk, skinOfColor } from './skins';

const SIZE = 144;
const CORNERS = 6;
const OUTER = 0.49;
const INNER = 0.31;
const DIGITS = 0.24;
const WHITE = '#ffffff';
const BLACK = '#000000';

/** Light on the facets around the front one, clockwise from the upper right; negative is shade. */
const FACET_LIGHT = [0.12, -0.12, -0.3, -0.38, -0.05, 0.22] as const;

const corner = (index: number, radius: number): readonly [number, number] => {
  const angle = (index / CORNERS) * Math.PI * 2 - Math.PI / 2;
  return [(0.5 + Math.cos(angle) * radius) * SIZE, (0.5 + Math.sin(angle) * radius) * SIZE];
};

function tracePolygon(
  context: CanvasRenderingContext2D,
  points: readonly (readonly [number, number])[],
): void {
  context.beginPath();
  for (const [x, y] of points) context.lineTo(x, y);
  context.closePath();
}

/** A d20 seen from the front, drawn flat. */
function paintTile(context: CanvasRenderingContext2D, skin: DiceSkin, isPlain: boolean): void {
  context.clearRect(0, 0, SIZE, SIZE);
  context.save();
  const outline = Array.from({ length: CORNERS }, (_, index) => corner(index, OUTER));
  tracePolygon(context, outline);
  context.clip();
  paintPattern(context, { ...skin, left: 0, top: 0, size: SIZE, seed: 'tile' });
  const front = [0, 2, 4].map((index) => corner(index, INNER));
  FACET_LIGHT.forEach((light, index) => {
    const start = corner(index, OUTER);
    const end = corner(index + 1, OUTER);
    const near = front[Math.floor(index / 2)];
    const far = front[Math.floor((index + 1) / 2) % front.length];
    if (!near || !far) return;
    tracePolygon(context, near === far ? [start, end, near] : [start, end, far, near]);
    context.globalAlpha = Math.abs(light);
    context.fillStyle = light > 0 ? WHITE : BLACK;
    context.fill();
  });
  context.globalAlpha = 1;
  context.translate(SIZE / 2, SIZE / 2);
  const style = isPlain ? { ink: contrastingInk(skin.color) } : labelStyleOf(skin);
  drawLabel(context, '20', SIZE * DIGITS, style);
  context.restore();
}

interface SkinTileProps {
  readonly name: string;
  readonly skin: DiceSkin | null;
  readonly playerColor: string;
  readonly selected: boolean;
  readonly onSelect: () => void;
}

export function SkinTile({
  name,
  skin,
  playerColor,
  selected,
  onSelect,
}: SkinTileProps): ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (context) paintTile(context, skin ?? skinOfColor(playerColor), !skin);
  }, [skin, playerColor]);
  return (
    <button type="button" className="dice-skins-tile" aria-pressed={selected} onClick={onSelect}>
      <canvas ref={ref} width={SIZE} height={SIZE} aria-hidden="true" />
      {name}
    </button>
  );
}
