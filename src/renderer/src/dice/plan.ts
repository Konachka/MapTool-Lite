import type { RolledDie } from '@shared/rules/dice';
import type { DiceSkin } from '@shared/rules/dice-skin';
import { Quaternion } from 'three';
import { hasLabel, solidKindOf, targetsOf, turnForLabel, type DieFaces } from './numbering';
import { ORIENTATION_OFFSET, POSE_SIZE, simulate, type Simulation } from './simulate';

const MAX_DICE = 50;

export interface DiceRoll {
  readonly id: string;
  readonly dice: readonly RolledDie[];
  /** Of the dice without a skin. */
  readonly color: string;
  readonly skin: DiceSkin | null;
}

export interface PlannedDie {
  readonly faces: DieFaces;
  readonly dropped: boolean;
  /** Applied to the die before its recorded orientation; brings the rolled number to the top. */
  readonly turn: Quaternion;
}

export interface RollPlan extends Simulation {
  readonly dice: readonly PlannedDie[];
}

/** Records the whole throw in advance. Returns undefined for a roll that dice cannot show. */
export async function planRoll({
  id,
  dice,
}: Pick<DiceRoll, 'id' | 'dice'>): Promise<RollPlan | undefined> {
  const targets = dice.flatMap((die) =>
    targetsOf(die).map((target) => ({ ...target, dropped: die.dropped })),
  );
  const canShow = dice.length <= MAX_DICE && targets.every((target) => hasLabel(target));
  if (!targets.length || !canShow) return undefined;

  const simulation = await simulate(
    targets.map(({ faces }) => solidKindOf(faces)),
    id,
  );
  const lastFrame = (simulation.frameCount - 1) * targets.length;
  const planned = targets.map(({ faces, label, dropped }, index) => {
    const resting = new Quaternion().fromArray(
      simulation.poses,
      (lastFrame + index) * POSE_SIZE + ORIENTATION_OFFSET,
    );
    return { faces, dropped, turn: turnForLabel({ faces, label }, resting) };
  });
  return { ...simulation, dice: planned };
}
