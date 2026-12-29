import { DIE_SIDES, type DieSides, type RolledDie } from '@shared/rules/dice';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { cameraHeight, FIELD_OF_VIEW } from '../../src/renderer/src/dice/camera';
import { labelsOf, solidKindOf } from '../../src/renderer/src/dice/numbering';
import { planRoll, type RollPlan } from '../../src/renderer/src/dice/plan';
import { MAX_FRAMES, POSE_SIZE, STEP_SECONDS } from '../../src/renderer/src/dice/simulate';
import { solidOf } from '../../src/renderer/src/dice/solids';

const LIMIT_SECONDS = 2.5;
const SEEDS = ['a', 'b', 'c'] as const;
const PERCENT = 100;
const MANY = 50;

const rolled = (sides: DieSides, value: number): RolledDie => ({
  sides,
  value,
  sign: 1,
  dropped: false,
});

async function plan(id: string, dice: readonly RolledDie[]): Promise<RollPlan> {
  const result = await planRoll({ id, dice });
  if (!result) throw new Error('These dice can be shown');
  return result;
}

interface Pose {
  readonly position: Vector3;
  readonly orientation: Quaternion;
}

function poseAt({ poses, dice }: RollPlan, frame: number, die: number): Pose {
  const offset = (frame * dice.length + die) * POSE_SIZE;
  return {
    position: new Vector3().fromArray(poses, offset),
    orientation: new Quaternion().fromArray(poses, offset + 3),
  };
}

/** Reads each die the way a player does: the number whose place on the turned die is the highest. */
function readTop(result: RollPlan): readonly string[] {
  return result.dice.map(({ faces, turn }, index) => {
    const { orientation } = poseAt(result, result.frameCount - 1, index);
    const heights = solidOf(solidKindOf(faces)).sites.map(
      (site) => site.clone().applyQuaternion(turn).applyQuaternion(orientation).z,
    );
    const highest = Math.max(...heights);
    expect(highest).toBeCloseTo(1, 5);
    return labelsOf(faces)[heights.indexOf(highest)] ?? '';
  });
}

const shownFor = ({ sides, value }: RolledDie): readonly string[] => {
  if (sides !== PERCENT) return [`${value}`];
  const digits = `${value % PERCENT}`.padStart(2, '0');
  return [`${digits.charAt(0)}0`, digits.charAt(1)];
};

/** The box around every die must be in the picture during the whole throw, in wide and tall windows alike. */
function expectVisible(result: RollPlan): void {
  const cameras = [2.4, 1.6, 0.6].map((aspect) => {
    const camera = new PerspectiveCamera(FIELD_OF_VIEW, aspect, 1, 400);
    camera.position.z = cameraHeight(aspect);
    camera.updateMatrixWorld();
    return camera;
  });
  let farthest = 0;
  for (let frame = 0; frame < result.frameCount; frame += 1) {
    for (let die = 0; die < result.dice.length; die += 1) {
      const { position } = poseAt(result, frame, die);
      const { x, y, z } = position;
      const edge = new Vector3(
        x + Math.sign(x) * result.radius,
        y + Math.sign(y) * result.radius,
        z + result.radius,
      );
      for (const camera of cameras) {
        const seen = edge.clone().project(camera);
        farthest = Math.max(farthest, Math.abs(seen.x), Math.abs(seen.y));
      }
    }
  }
  expect(farthest).toBeLessThanOrEqual(1);
}

describe('planned throws', () => {
  test.each(DIE_SIDES)('d%i lands on every value it can roll', async (sides) => {
    for (const seed of SEEDS) {
      for (let value = 1; value <= sides; value += 1) {
        const die = rolled(sides, value);
        const result = await plan(`${seed}-${sides}-${value}`, [die]);
        expect(readTop(result)).toEqual(shownFor(die));
        expect(result.frameCount * STEP_SECONDS).toBeLessThanOrEqual(LIMIT_SECONDS);
      }
    }
  });

  test('the same roll moves the same way for everyone', async () => {
    const dice = DIE_SIDES.map((sides) => rolled(sides, 3));
    const first = await plan('roll-1', dice);
    // The clock and earlier rolls must leave no trace in the motion.
    const other = await plan('roll-2', dice);
    const again = await plan('roll-1', dice);
    expect(again).toEqual(first);
    expect(other.poses).not.toEqual(first.poses);
  });

  test('the result does not change the motion', async () => {
    const low = await plan('same', [rolled(20, 1)]);
    const high = await plan('same', [rolled(20, 20)]);
    expect(high.poses).toEqual(low.poses);
  });

  test.each(DIE_SIDES)('fifty d%i stay in view, apart and within the time limit', async (sides) => {
    const dice = Array.from({ length: MANY }, (_, index) => rolled(sides, (index % sides) + 1));
    const result = await plan(`many-${sides}`, dice);
    expect(result.settled).toBe(true);
    expect(result.frameCount).toBeLessThanOrEqual(MAX_FRAMES);
    expect(readTop(result)).toEqual(dice.flatMap(shownFor));
    expectVisible(result);

    const resting = result.dice.map((_, die) => poseAt(result, result.frameCount - 1, die));
    resting.forEach(({ position }, index) => {
      for (const other of resting.slice(index + 1)) {
        expect(position.distanceTo(other.position)).toBeGreaterThan(1.9 * result.radius);
      }
    });
  });

  test('dropped dice stay marked, also when a d100 becomes two dice', async () => {
    const result = await plan('dropped', [
      rolled(20, 4),
      { ...rolled(20, 11), dropped: true },
      { ...rolled(100, 42), dropped: true },
    ]);
    expect(result.dice.map(({ dropped }) => dropped)).toEqual([false, true, true, true]);
  });

  test.each([
    { name: 'no dice', dice: [] },
    { name: 'a value that is not on the die', dice: [rolled(6, 7)] },
    { name: 'a d100 above its range', dice: [rolled(100, 101)] },
    { name: 'a fraction', dice: [rolled(100, 0.5)] },
    { name: 'too many dice', dice: Array.from({ length: MANY + 1 }, () => rolled(6, 1)) },
  ])('shows nothing for $name', async ({ dice }) => {
    expect(await planRoll({ id: 'bad', dice })).toBeUndefined();
  });
});
