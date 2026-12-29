export const CONDITIONS = [
  'blinded',
  'charmed',
  'deafened',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'unconscious',
  'concentration',
  'dead',
] as const;
export type Condition = (typeof CONDITIONS)[number];

/** Side of the token in 5-foot cells. */
export const SIZE_CELLS = {
  tiny: 0.5,
  small: 1,
  medium: 1,
  large: 2,
  huge: 3,
  gargantuan: 4,
} as const;
export type CreatureSize = keyof typeof SIZE_CELLS;
// Object.keys() widens to string[]; the object literal above has exactly these keys.
export const CREATURE_SIZES = Object.keys(SIZE_CELLS) as readonly CreatureSize[];

export const FEET_PER_CELL = 5;
