import { Euler, Quaternion, Vector3 } from 'three';
import { solidKindOf, turnForLabel, type DieTarget } from './numbering';
import type { RollPlan } from './plan';
import { solidOf } from './solids';

const RADIUS = 1.5;
const UP = new Vector3(0, 0, 1);

interface StillDie extends DieTarget {
  readonly x: number;
  /** Away from the lamp, whose glare would hide the number in front. */
  readonly tilt: Euler;
}

const DICE: readonly StillDie[] = [
  { faces: 'd20', label: '20', x: -1.75, tilt: new Euler(0.15, 0.12, 0.1) },
  { faces: 'd6', label: '6', x: 1.75, tilt: new Euler(0.5, -0.45, 0.15) },
];

function orientationOf({ faces, tilt }: StillDie): Quaternion {
  const [site = UP] = solidOf(solidKindOf(faces)).sites;
  return new Quaternion()
    .setFromEuler(tilt)
    .multiply(new Quaternion().setFromUnitVectors(site, UP));
}

/** Dice that hang still and tilted, so that several faces of each are seen from above. */
export function previewPlan(): RollPlan {
  const placed = DICE.map((die) => ({ ...die, orientation: orientationOf(die) }));
  return {
    radius: RADIUS,
    frameCount: 1,
    poses: new Float32Array(
      placed.flatMap(({ x, orientation }) => [x, 0, RADIUS, ...orientation.toArray()]),
    ),
    attempts: 1,
    settled: true,
    dice: placed.map(({ faces, label, orientation }) => ({
      faces,
      dropped: false,
      turn: turnForLabel({ faces, label }, orientation),
    })),
  };
}
