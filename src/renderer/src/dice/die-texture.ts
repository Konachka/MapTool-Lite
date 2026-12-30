import type { DiceSkin } from '@shared/rules/dice-skin';
import { CanvasTexture, SRGBColorSpace, Vector3 } from 'three';
import { atlasLayout, faceExtent, PLAIN_SPOT, toFacePlane } from './die-geometry';
import { paintPattern } from './die-patterns';
import { labelsOf, solidKindOf, type DieFaces } from './numbering';
import { contrastingInk } from './skins';
import { solidOf, type SolidKind } from './solids';

/** Enough for sharp digits when the map is close. */
const CELL = 512;
/** The chamfers take their colour from this corner; the margin keeps the pattern out of its mipmaps. */
const PLAIN_CORNER = PLAIN_SPOT * 3;
const AMBIGUOUS: readonly string[] = ['6', '9'];

/** Height of the digits as a share of the distance from the face centre to its corner. */
const DIGIT_SIZE: Readonly<Record<SolidKind, number>> = {
  d4: 0.44,
  d6: 0.95,
  d8: 0.72,
  d10: 0.62,
  d12: 0.85,
  d20: 0.62,
};
const D4_CORNER_SHARE = 0.5;
/** The upright faces of a d4 are seen at a steep angle from above, so its digits are drawn tall. */
const D4_STRETCH = 1.7;

/** Faces painted anew; the rest repeat them, which is much faster and hardly noticeable. */
const VARIANTS = 4;

/** Shares of the digit size. */
const OUTLINE = 0.1;
const BACKING = 0.8;

export interface LabelStyle {
  readonly ink: string;
  /** Colour of a soft spot and of an outline that set the digits off from a pattern. */
  readonly backing?: { readonly spot: string; readonly outline: string };
}

export const labelStyleOf = ({ pattern, color, ink }: DiceSkin): LabelStyle => ({
  ink,
  backing: { spot: pattern === 'plain' ? `${color}00` : color, outline: contrastingInk(ink) },
});

/** Draws digits around the origin. */
export function drawLabel(
  context: CanvasRenderingContext2D,
  label: string,
  size: number,
  { ink, backing }: LabelStyle,
): void {
  context.font = `700 ${size}px 'Segoe UI', system-ui, sans-serif`;
  context.textAlign = 'center';
  const box = context.measureText(label);
  // Centres the visible digits rather than the line box, which leaves room for descenders.
  const baseline = (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2;
  const mark = [-box.width / 2, baseline + size * 0.1, box.width, size * 0.09] as const;
  const isAmbiguous = AMBIGUOUS.includes(label);
  if (backing) {
    const radius = size * BACKING;
    const spot = context.createRadialGradient(0, 0, radius * 0.3, 0, 0, radius);
    spot.addColorStop(0, backing.spot);
    spot.addColorStop(1, `${backing.spot.slice(0, 7)}00`);
    context.fillStyle = spot;
    context.fillRect(-radius, -radius, radius * 2, radius * 2);
    context.strokeStyle = backing.outline;
    context.lineWidth = size * OUTLINE;
    context.lineJoin = 'round';
    context.strokeText(label, 0, baseline);
    if (isAmbiguous) context.strokeRect(...mark);
  }
  context.fillStyle = ink;
  context.fillText(label, 0, baseline);
  if (isAmbiguous) context.fillRect(...mark);
}

/** Paints the faces of one kind of die in the cells that its geometry refers to. */
export function paintDieTexture(
  faces: DieFaces,
  color: string,
  skin: DiceSkin | null,
): CanvasTexture {
  const kind = solidKindOf(faces);
  const solid = solidOf(kind);
  const labels = labelsOf(faces);
  const { columns, rows } = atlasLayout(kind);
  const canvas = document.createElement('canvas');
  canvas.width = columns * CELL;
  canvas.height = rows * CELL;
  const context = canvas.getContext('2d');
  if (context) {
    const base = skin?.color ?? color;
    const style = skin ? labelStyleOf(skin) : { ink: contrastingInk(color) };
    context.fillStyle = base;
    context.fillRect(0, 0, canvas.width, canvas.height);
    if (skin) {
      solid.faces.forEach((_, index) => {
        const left = (index % columns) * CELL;
        const top = Math.floor(index / columns) * CELL;
        if (index < VARIANTS) {
          paintPattern(context, { ...skin, left, top, size: CELL, seed: `${faces}/${index}` });
          return;
        }
        const source = index % VARIANTS;
        const sourceTop = Math.floor(source / columns) * CELL;
        context.drawImage(
          canvas,
          (source % columns) * CELL,
          sourceTop,
          CELL,
          CELL,
          left,
          top,
          CELL,
          CELL,
        );
      });
      context.fillStyle = base;
      context.fillRect(0, 0, PLAIN_CORNER * CELL, PLAIN_CORNER * CELL);
    }
    const size = (CELL / 2) * DIGIT_SIZE[kind];
    solid.faces.forEach((face, index) => {
      const place = (x: number, y: number, angle: number, label = ''): void => {
        context.save();
        context.translate(
          ((index % columns) + 0.5 + x / 2) * CELL,
          (Math.floor(index / columns) + 0.5 - y / 2) * CELL,
        );
        context.rotate(angle);
        context.scale(1, kind === 'd4' ? D4_STRETCH : 1);
        drawLabel(context, label, size, style);
        context.restore();
      };
      if (kind !== 'd4') {
        place(0, 0, 0, labels[index]);
        return;
      }
      // A d4 is read at the vertex that points up, so each corner of a face carries the number of its vertex.
      for (const corner of face.corners) {
        const spot = toFacePlane(face, solid.vertices[corner] ?? new Vector3())
          .divideScalar(faceExtent(solid, face))
          .multiplyScalar(D4_CORNER_SHARE);
        place(spot.x, spot.y, Math.atan2(spot.x, spot.y), labels[corner]);
      }
    });
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
