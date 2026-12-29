import type { RolledDie } from '@shared/rules/dice';
import { Quaternion, Vector3 } from 'three';
import { solidOf, type SolidKind } from './solids';

/** What is printed on a die. "tens" and "ones" are the two ten-sided dice that show a d100. */
export type DieFaces = SolidKind | 'tens' | 'ones';

/** One physical die and the text that has to end up on top. */
export interface DieTarget {
  readonly faces: DieFaces;
  readonly label: string;
}

const PERCENT_SIDES = 100;
const DIGITS = 10;
const UP = new Vector3(0, 0, 1);
const ALIGNED = 1 - 1e-6;

const LABEL_OF: Readonly<Partial<Record<DieFaces, (value: number) => string>>> = {
  tens: (value) => `${value - 1}0`,
  ones: (value) => `${value - 1}`,
};

const SOLID_BY_SIDES = {
  4: 'd4',
  6: 'd6',
  8: 'd8',
  10: 'd10',
  12: 'd12',
  20: 'd20',
} as const;

export const solidKindOf = (faces: DieFaces): SolidKind =>
  faces === 'tens' || faces === 'ones' ? 'd10' : faces;

/** Splits a d100 into its two dice; every other die stays one. */
export function targetsOf({ sides, value }: RolledDie): readonly DieTarget[] {
  if (sides !== PERCENT_SIDES) return [{ faces: SOLID_BY_SIDES[sides], label: `${value}` }];
  const isPossible = value >= 1 && value <= PERCENT_SIDES;
  const tens = isPossible ? Math.floor(value / DIGITS) % DIGITS : value;
  return [
    { faces: 'tens', label: `${tens}0` },
    { faces: 'ones', label: `${value % DIGITS}` },
  ];
}

const printed = new Map<DieFaces, readonly string[]>();

function printLabels(faces: DieFaces): readonly string[] {
  const { sites } = solidOf(solidKindOf(faces));
  const values = new Map<number, number>();
  sites.forEach((site, index) => {
    if (values.has(index)) return;
    const opposite = sites.findIndex((other) => other.dot(site) < -ALIGNED);
    if (opposite < 0) {
      values.set(index, index + 1);
      return;
    }
    // Neighbouring faces get a low and a high number in turn, as on real dice.
    const low = values.size / 2 + 1;
    const high = sites.length + 1 - low;
    values.set(index, low % 2 ? low : high);
    values.set(opposite, low % 2 ? high : low);
  });
  const labelOf = LABEL_OF[faces] ?? String;
  return sites.map((_, index) => labelOf(values.get(index) ?? 0));
}

/** Text at each site of the solid, in the order of its `sites`. */
export function labelsOf(faces: DieFaces): readonly string[] {
  const known = printed.get(faces);
  if (known) return known;
  const labels = printLabels(faces);
  printed.set(faces, labels);
  return labels;
}

export const hasLabel = ({ faces, label }: DieTarget): boolean => labelsOf(faces).includes(label);

/** Index of the site that points up most, and how directly it does so (1 is exactly up). */
export function topSite(
  kind: SolidKind,
  orientation: Quaternion,
): { readonly index: number; readonly alignment: number } {
  const up = UP.clone().applyQuaternion(orientation.clone().invert());
  return solidOf(kind)
    .sites.map((site, index) => ({ index, alignment: site.dot(up) }))
    .reduce((best, site) => (site.alignment > best.alignment ? site : best));
}

/**
 * Chooses how to turn the numbers over the physical die so that a die at rest shows the label on top.
 * The turn maps the solid onto itself, so the recorded motion stays valid and the numbers keep their layout.
 * Of the turns that fit, it takes the one that leaves the number most upright on the screen.
 */
export function turnForLabel(target: DieTarget, resting: Quaternion): Quaternion {
  const kind = solidKindOf(target.faces);
  const { sites, faces, rotations } = solidOf(kind);
  const wanted = sites[labelsOf(target.faces).indexOf(target.label)];
  const top = sites[topSite(kind, resting).index];
  if (!wanted || !top) throw new Error(`No "${target.label}" on ${target.faces}`);
  const textUp = faces.find(({ normal }) => normal === wanted)?.up ?? wanted;
  const uprightness = (turn: Quaternion): number =>
    textUp.clone().applyQuaternion(turn).applyQuaternion(resting).y;
  return rotations
    .filter((turn) => wanted.clone().applyQuaternion(turn).dot(top) > ALIGNED)
    .map((turn) => ({ turn, score: uprightness(turn) }))
    .reduce((best, option) => (option.score > best.score ? option : best)).turn;
}
