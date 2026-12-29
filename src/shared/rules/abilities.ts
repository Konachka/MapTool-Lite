export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type Ability = (typeof ABILITIES)[number];

export const SKILL_ABILITIES = {
  acrobatics: 'dex',
  animalHandling: 'wis',
  arcana: 'int',
  athletics: 'str',
  deception: 'cha',
  history: 'int',
  insight: 'wis',
  intimidation: 'cha',
  investigation: 'int',
  medicine: 'wis',
  nature: 'int',
  perception: 'wis',
  performance: 'cha',
  persuasion: 'cha',
  religion: 'int',
  sleightOfHand: 'dex',
  stealth: 'dex',
  survival: 'wis',
} as const satisfies Record<string, Ability>;

export type Skill = keyof typeof SKILL_ABILITIES;
// Object.keys() widens to string[]; the object literal above has exactly these keys.
export const SKILLS = Object.keys(SKILL_ABILITIES) as readonly Skill[];

const NEUTRAL_SCORE = 10;
export const abilityModifier = (score: number): number => Math.floor((score - NEUTRAL_SCORE) / 2);
