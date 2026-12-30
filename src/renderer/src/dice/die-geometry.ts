import { BufferGeometry, Float32BufferAttribute, Vector2, Vector3 } from 'three';
import { solidOf, sortAround, type Face, type Solid, type SolidKind } from './solids';

const CHAMFER = 0.05;
/** A spot of the first atlas cell, from its corner, that no face reaches. */
export const PLAIN_SPOT = 0.03;

export interface AtlasLayout {
  readonly columns: number;
  readonly rows: number;
}

export function atlasLayout(kind: SolidKind): AtlasLayout {
  const count = solidOf(kind).faces.length;
  const columns = Math.ceil(Math.sqrt(count));
  return { columns, rows: Math.ceil(count / columns) };
}

/** Half the side of the square that an atlas cell covers on the face. */
export const faceExtent = ({ vertices }: Solid, { corners, center }: Face): number =>
  Math.max(...corners.map((corner) => vertices[corner]?.distanceTo(center) ?? 0));

/** Position on a face, measured from its centre: x to the right of the number, y towards its top. */
export function toFacePlane({ center, normal, up }: Face, position: Vector3): Vector2 {
  const offset = position.clone().sub(center);
  return new Vector2(offset.dot(up.clone().cross(normal)), offset.dot(up));
}

interface InsetCorner {
  readonly face: number;
  readonly vertex: number;
  readonly position: Vector3;
}

/** Moves each corner of a face inwards so that all its sides retreat by the same distance. */
function insetFace(solid: Solid, face: number): readonly InsetCorner[] {
  const corners = solid.faces[face]?.corners ?? [];
  return corners.map((vertex, index) => {
    const at = (shift: number): Vector3 =>
      solid.vertices[corners[(index + shift + corners.length) % corners.length] ?? 0] ??
      new Vector3();
    const toPrevious = at(-1).clone().sub(at(0)).normalize();
    const toNext = at(1).clone().sub(at(0)).normalize();
    const sine = toPrevious.clone().cross(toNext).length();
    const shift = toPrevious.add(toNext).multiplyScalar(CHAMFER / sine);
    return { face, vertex, position: at(0).clone().add(shift) };
  });
}

/**
 * Faces shrunk by the chamfer, joined by strips along the edges and caps at the vertices.
 * Every point keeps the normal of its face, so the light rolls smoothly over the chamfers.
 * UVs address one atlas cell per face, in the order of the solid's faces.
 */
export function buildDieGeometry(kind: SolidKind): BufferGeometry {
  const solid = solidOf(kind);
  const { columns, rows } = atlasLayout(kind);
  const insets = solid.faces.map((_, face) => insetFace(solid, face));
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const uvOf = ({ face, position }: InsetCorner, isNumbered: boolean): Vector2 => {
    const owner = solid.faces[face];
    if (!owner || !isNumbered) return new Vector2(PLAIN_SPOT / columns, 1 - PLAIN_SPOT / rows);
    const spot = toFacePlane(owner, position).divideScalar(2 * faceExtent(solid, owner));
    const column = face % columns;
    const row = Math.floor(face / columns);
    return new Vector2((column + 0.5 + spot.x) / columns, 1 - (row + 0.5 - spot.y) / rows);
  };
  const addPolygon = (corners: readonly InsetCorner[], isNumbered: boolean): void => {
    const [first, ...others] = corners;
    others.slice(1).forEach((third, index) => {
      const second = others[index];
      if (!first || !second) return;
      for (const corner of [first, second, third]) {
        positions.push(...corner.position.toArray());
        normals.push(...(solid.faces[corner.face]?.normal.toArray() ?? []));
        uvs.push(...uvOf(corner, isNumbered).toArray());
      }
    });
  };

  for (const inset of insets) addPolygon(inset, true);
  const all = insets.flat();
  solid.vertices.forEach((axis, vertex) => {
    const around = all.filter((corner) => corner.vertex === vertex);
    addPolygon(
      sortAround(around, axis, ({ position }) => position),
      false,
    );
  });
  insets.forEach((inset, face) => {
    inset.forEach((start, index) => {
      const end = inset[(index + 1) % inset.length];
      const isAcross = ({ face: other }: InsetCorner): boolean =>
        other > face && insets[other]?.some(({ vertex }) => vertex === end?.vertex) === true;
      const acrossStart = all.find((corner) => corner.vertex === start.vertex && isAcross(corner));
      const acrossEnd = all.find(
        (corner) => corner.vertex === end?.vertex && corner.face === acrossStart?.face,
      );
      if (end && acrossStart && acrossEnd) addPolygon([end, start, acrossStart, acrossEnd], false);
    });
  });

  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('normal', new Float32BufferAttribute(normals, 3))
    .setAttribute('uv', new Float32BufferAttribute(uvs, 2));
}
