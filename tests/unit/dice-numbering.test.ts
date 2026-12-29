import { Quaternion, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import {
  labelsOf,
  solidKindOf,
  targetsOf,
  turnForLabel,
  type DieFaces,
} from '../../src/renderer/src/dice/numbering';
import { SOLID_KINDS, solidOf } from '../../src/renderer/src/dice/solids';

const die = (sides: 10 | 20 | 100, value: number): Parameters<typeof targetsOf>[0] => ({
  sides,
  value,
  sign: 1,
  dropped: false,
});

describe('dice solids', () => {
  test.each([
    { kind: 'd4', vertices: 4, faces: 4, corners: 3, rotations: 12 },
    { kind: 'd6', vertices: 8, faces: 6, corners: 4, rotations: 24 },
    { kind: 'd8', vertices: 6, faces: 8, corners: 3, rotations: 24 },
    { kind: 'd10', vertices: 12, faces: 10, corners: 4, rotations: 10 },
    { kind: 'd12', vertices: 20, faces: 12, corners: 5, rotations: 60 },
    { kind: 'd20', vertices: 12, faces: 20, corners: 3, rotations: 60 },
  ] as const)('$kind has the right shape', ({ kind, vertices, faces, corners, rotations }) => {
    const solid = solidOf(kind);
    expect(solid.vertices).toHaveLength(vertices);
    expect(solid.faces).toHaveLength(faces);
    expect(solid.rotations).toHaveLength(rotations);
    for (const face of solid.faces) {
      expect(face.corners).toHaveLength(corners);
      expect(face.center.dot(face.normal)).toBeCloseTo(solid.inradius);
      const [a, b, c] = face.corners.map((corner) => solid.vertices[corner] ?? new Vector3());
      if (!a || !b || !c) throw new Error('A face needs three corners');
      const winding = b.clone().sub(a).cross(c.clone().sub(b));
      expect(winding.dot(face.normal)).toBeGreaterThan(0);
    }
  });
});

describe('dice numbers', () => {
  const range = (from: number, to: number): readonly number[] =>
    Array.from({ length: to - from + 1 }, (_, index) => from + index);
  const expected: Readonly<Record<DieFaces, readonly string[]>> = {
    d4: range(1, 4).map(String),
    d6: range(1, 6).map(String),
    d8: range(1, 8).map(String),
    d10: range(1, 10).map(String),
    d12: range(1, 12).map(String),
    d20: range(1, 20).map(String),
    ones: range(0, 9).map(String),
    tens: range(0, 9).map((digit) => `${digit}0`),
  };
  const kinds = [...SOLID_KINDS, 'tens', 'ones'] as const;

  test.each(kinds)('%s carries every number exactly once', (faces) => {
    expect([...labelsOf(faces)].sort()).toEqual([...expected[faces]].sort());
  });

  test.each(kinds.filter((faces) => faces !== 'd4'))('opposite sides of %s add up', (faces) => {
    const { sites } = solidOf(solidKindOf(faces));
    const labels = labelsOf(faces).map(Number);
    const sums = sites.map((site, index) => {
      const opposite = sites.findIndex((other) => other.dot(site) < -0.999);
      return (labels[index] ?? NaN) + (labels[opposite] ?? NaN);
    });
    expect(new Set(sums).size).toBe(1);
  });

  test('turning the numbers keeps the die in place', () => {
    const resting = new Quaternion(0.1, 0.7, -0.3, 0.6).normalize();
    for (const faces of kinds) {
      const { vertices } = solidOf(solidKindOf(faces));
      for (const label of labelsOf(faces)) {
        const turn = turnForLabel({ faces, label }, resting);
        for (const vertex of vertices) {
          const moved = vertex.clone().applyQuaternion(turn);
          expect(Math.min(...vertices.map((other) => other.distanceTo(moved)))).toBeLessThan(1e-6);
        }
      }
    }
  });

  test.each([
    { value: 100, tens: '00', ones: '0' },
    { value: 1, tens: '00', ones: '1' },
    { value: 10, tens: '10', ones: '0' },
    { value: 57, tens: '50', ones: '7' },
    { value: 99, tens: '90', ones: '9' },
  ])('d100 shows $value as $tens and $ones', ({ value, tens, ones }) => {
    expect(targetsOf(die(100, value))).toEqual([
      { faces: 'tens', label: tens },
      { faces: 'ones', label: ones },
    ]);
  });
});
