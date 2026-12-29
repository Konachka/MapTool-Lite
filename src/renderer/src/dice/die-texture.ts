import { CanvasTexture, Color, SRGBColorSpace, Vector3 } from 'three';
import { atlasLayout, faceExtent, toFacePlane } from './die-geometry';
import { labelsOf, solidKindOf, type DieFaces } from './numbering';
import { solidOf, type SolidKind } from './solids';

const CELL = 256;
const LIGHT_DIGITS = '#fbf7ec';
const DARK_DIGITS = '#191512';
/** Relative luminance at which light and dark digits contrast equally with the die. */
const MIDDLE_LUMINANCE = 0.18;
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

const digitColor = ({ r, g, b }: Color): string =>
  0.2126 * r + 0.7152 * g + 0.0722 * b > MIDDLE_LUMINANCE ? DARK_DIGITS : LIGHT_DIGITS;

function drawLabel(context: CanvasRenderingContext2D, label: string, size: number): void {
  context.font = `700 ${size}px 'Segoe UI', system-ui, sans-serif`;
  const box = context.measureText(label);
  // Centres the visible digits rather than the line box, which leaves room for descenders.
  const baseline = (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2;
  context.fillText(label, 0, baseline);
  if (!AMBIGUOUS.includes(label)) return;
  context.fillRect(-box.width / 2, baseline + size * 0.1, box.width, size * 0.09);
}

/** Paints the numbers of one kind of die in the cells that its geometry refers to. */
export function paintDieTexture(faces: DieFaces, color: Color): CanvasTexture {
  const kind = solidKindOf(faces);
  const solid = solidOf(kind);
  const labels = labelsOf(faces);
  const { columns, rows } = atlasLayout(kind);
  const canvas = document.createElement('canvas');
  canvas.width = columns * CELL;
  canvas.height = rows * CELL;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = `#${color.getHexString()}`;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = digitColor(color);
    context.textAlign = 'center';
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
        drawLabel(context, label, size);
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
