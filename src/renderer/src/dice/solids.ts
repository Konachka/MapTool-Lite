import { Quaternion, Vector3 } from 'three';

export const SOLID_KINDS = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'] as const;
export type SolidKind = (typeof SOLID_KINDS)[number];

export interface Face {
  /** Indices into the solid's vertices, counter-clockwise when seen from outside. */
  readonly corners: readonly number[];
  readonly normal: Vector3;
  readonly center: Vector3;
  /** Unit vector within the face that points to the top of the number on it. */
  readonly up: Vector3;
}

/** A convex die centred at the origin whose farthest vertex is at distance 1. */
export interface Solid {
  readonly vertices: readonly Vector3[];
  readonly faces: readonly Face[];
  /** Directions that carry the results: whichever one points up is the roll. Vertices of a d4, faces of the rest. */
  readonly sites: readonly Vector3[];
  /** Height of the centre above the table when the die lies on a face. */
  readonly inradius: number;
  /** Every rotation that maps the solid onto itself. */
  readonly rotations: readonly Quaternion[];
}

const EPSILON = 1e-6;
const GOLDEN = (1 + Math.sqrt(5)) / 2;
const SIGNS = [1, -1] as const;
const D10_EQUATOR = 10;

const point = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

const signedPairs = SIGNS.flatMap((a) => SIGNS.map((b) => [a, b] as const));

/** The three cyclic orders of the coordinates, which generate the regular solids. */
const cyclic = (x: number, y: number, z: number): readonly Vector3[] => [
  point(x, y, z),
  point(z, x, y),
  point(y, z, x),
];

const cube = SIGNS.flatMap((x) => signedPairs.map(([y, z]) => point(x, y, z)));

function trapezohedron(): readonly Vector3[] {
  const slant = Math.cos(Math.PI / 5);
  // This height of the zigzag equator is what makes the four corners of each kite lie in one plane.
  const zigzag = (1 - slant) / (1 + slant);
  const equator = Array.from({ length: D10_EQUATOR }, (_, index) => {
    const angle = (index * 2 * Math.PI) / D10_EQUATOR;
    return point(Math.cos(angle), Math.sin(angle), index % 2 ? zigzag : -zigzag);
  });
  return [point(0, 0, 1), point(0, 0, -1), ...equator];
}

const RAW_VERTICES: Readonly<Record<SolidKind, readonly Vector3[]>> = {
  d4: cube.filter(({ x, y, z }) => x * y * z > 0),
  d6: cube,
  d8: SIGNS.flatMap((sign) => cyclic(sign, 0, 0)),
  d10: trapezohedron(),
  d12: [...cube, ...signedPairs.flatMap(([a, b]) => cyclic(0, a / GOLDEN, b * GOLDEN))],
  d20: signedPairs.flatMap(([a, b]) => cyclic(0, a, b * GOLDEN)),
};

const mean = (points: readonly Vector3[]): Vector3 =>
  points.reduce((sum, item) => sum.add(item), new Vector3()).divideScalar(points.length);

/** Sorts items counter-clockwise around an axis that points at the viewer. */
export function sortAround<T>(
  items: readonly T[],
  axis: Vector3,
  positionOf: (item: T) => Vector3,
): readonly T[] {
  const center = mean(items.map((item) => positionOf(item)));
  const [first] = items;
  if (first === undefined) return [];
  const right = positionOf(first).clone().sub(center).projectOnPlane(axis).normalize();
  const up = axis.clone().cross(right).normalize();
  const angleOf = (item: T): number => {
    const offset = positionOf(item).clone().sub(center);
    return Math.atan2(offset.dot(up), offset.dot(right));
  };
  return items
    .map((item) => ({ item, angle: angleOf(item) }))
    .sort((a, b) => a.angle - b.angle)
    .map(({ item }) => item);
}

/** Outward normals of the planes that touch the hull in at least three vertices. */
function hullNormals(vertices: readonly Vector3[]): readonly Vector3[] {
  const normals: Vector3[] = [];
  vertices.forEach((a, i) => {
    vertices.slice(i + 1).forEach((b, j) => {
      vertices.slice(i + j + 2).forEach((c) => {
        const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
        if (normal.dot(a) < 0) normal.negate();
        const outside = vertices.some((vertex) => normal.dot(vertex) > normal.dot(a) + EPSILON);
        const known = normals.some((other) => other.dot(normal) > 1 - EPSILON);
        if (!outside && !known) normals.push(normal);
      });
    });
  });
  return normals;
}

function buildFace(kind: SolidKind, vertices: readonly Vector3[], normal: Vector3): Face {
  const cornerOf = (index: number): Vector3 => vertices[index] ?? new Vector3();
  const height = Math.max(...vertices.map((vertex) => vertex.dot(normal)));
  const touching = vertices.flatMap((vertex, index) =>
    vertex.dot(normal) > height - EPSILON ? [index] : [],
  );
  const corners = sortAround(touching, normal, cornerOf);
  const center = mean(corners.map(cornerOf));
  const [first = 0, second = 0] = corners;
  // Numbers point at a corner, except on a cube (at a side) and on a kite (at its pole, listed before the equator).
  const top =
    kind === 'd6'
      ? mean([cornerOf(first), cornerOf(second)])
      : cornerOf(kind === 'd10' ? Math.min(...corners) : first);
  return { corners, normal, center, up: top.clone().sub(center).normalize() };
}

/** Rotation that takes one pair of directions to another pair with the same angle between them. */
function rotationBetween(
  from: readonly [Vector3, Vector3],
  to: readonly [Vector3, Vector3],
): Quaternion {
  const swing = new Quaternion().setFromUnitVectors(
    from[0].clone().normalize(),
    to[0].clone().normalize(),
  );
  const axis = to[0].clone().normalize();
  const moved = from[1].clone().applyQuaternion(swing).projectOnPlane(axis);
  const wanted = to[1].clone().projectOnPlane(axis);
  const angle = Math.atan2(axis.dot(moved.clone().cross(wanted)), moved.dot(wanted));
  return new Quaternion().setFromAxisAngle(axis, angle).multiply(swing);
}

function findRotations(
  vertices: readonly Vector3[],
  sites: readonly Vector3[],
): readonly Quaternion[] {
  const [a, ...others] = sites;
  const b = others.find((site) => a && Math.abs(a.dot(site)) < 1 - EPSILON);
  if (!a || !b) return [];
  const isSame = (left: Vector3, right: Vector3): boolean =>
    left.distanceToSquared(right) < EPSILON;
  const pairs = sites.flatMap((first) =>
    sites
      .filter((second) => Math.abs(first.dot(second) - a.dot(b)) < EPSILON)
      .map((second) => [first, second] as const),
  );
  return pairs
    .map((pair) => rotationBetween([a, b], pair))
    .filter((rotation) =>
      vertices.every((vertex) => {
        const moved = vertex.clone().applyQuaternion(rotation);
        return vertices.some((other) => isSame(moved, other));
      }),
    );
}

function buildSolid(kind: SolidKind): Solid {
  const raw = RAW_VERTICES[kind];
  const radius = Math.max(...raw.map((vertex) => vertex.length()));
  const vertices = raw.map((vertex) => vertex.clone().divideScalar(radius));
  const faces = hullNormals(vertices).map((normal) => buildFace(kind, vertices, normal));
  const sites =
    kind === 'd4'
      ? vertices.map((vertex) => vertex.clone().normalize())
      : faces.map(({ normal }) => normal);
  const [face] = faces;
  const inradius = face ? face.center.dot(face.normal) : 0;
  return { vertices, faces, sites, inradius, rotations: findRotations(vertices, sites) };
}

const built = new Map<SolidKind, Solid>();

export function solidOf(kind: SolidKind): Solid {
  const known = built.get(kind);
  if (known) return known;
  const solid = buildSolid(kind);
  built.set(kind, solid);
  return solid;
}
