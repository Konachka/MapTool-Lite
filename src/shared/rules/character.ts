import { z } from 'zod';
import {
  ABILITIES,
  abilityModifier,
  SKILL_ABILITIES,
  SKILLS,
  type Ability,
  type Skill,
} from './abilities';
import { CONDITIONS } from './conditions';

const AbilitySchema = z.enum(ABILITIES);
const COUNT_LIMIT = 1_000_000;
const TEXT_LIMIT = 100_000;
const LIST_LIMIT = 200;
const Name = z.string().max(200);
const Count = z.number().min(-COUNT_LIMIT).max(COUNT_LIMIT);

/** 0 = not proficient, 1 = proficient, 2 = expertise. */
const ProficiencySchema = z.union([z.literal(0), z.literal(1), z.literal(2)]);

export const TEXT_SECTIONS = [
  'traits',
  'features',
  'feats',
  'proficiencies',
  'equipment',
  'attacks',
  'spells',
  'allies',
  'goals',
  'background',
  'appearance',
  'treasure',
  'notes',
] as const;
export type TextSection = (typeof TEXT_SECTIONS)[number];

export const INFO_FIELDS = [
  'playerName',
  'class',
  'subclass',
  'race',
  'background',
  'alignment',
  'age',
  'height',
  'weight',
  'eyes',
  'skin',
  'hair',
] as const;
export type InfoField = (typeof INFO_FIELDS)[number];

export const COINS = ['cp', 'sp', 'ep', 'gp', 'pp'] as const;

export const WeaponSchema = z.object({
  id: z.string().min(1).max(100),
  name: Name,
  ability: AbilitySchema,
  proficient: z.boolean(),
  /** Magic or other bonus on top of the ability and proficiency. */
  bonus: Count,
  /** Free text such as "2к6 + 5 / Силовое поле"; the dice at its start can be rolled. */
  damage: Name,
  notes: z.string().max(TEXT_LIMIT),
});
export type Weapon = Readonly<z.infer<typeof WeaponSchema>>;

export const RESOURCE_RESETS = ['short', 'long', 'none'] as const;
export const ResourceSchema = z.object({
  id: z.string().min(1).max(100),
  name: Name,
  current: Count,
  max: Count,
  reset: z.enum(RESOURCE_RESETS),
});
export type Resource = Readonly<z.infer<typeof ResourceSchema>>;

export const HitPointsSchema = z.object({ current: Count, max: Count, temporary: Count });
export type HitPoints = Readonly<z.infer<typeof HitPointsSchema>>;

export const CharacterSheetSchema = z.object({
  name: Name,
  info: z.record(z.enum(INFO_FIELDS), Name),
  level: z.int().min(1).max(30),
  experience: Count,
  abilities: z.record(AbilitySchema, z.int().min(1).max(50)),
  proficiencyBonus: z.int().min(0).max(20),
  saves: z.array(AbilitySchema),
  // The keys come from SKILLS, whose entries Zod cannot see through the readonly cast.
  skills: z.record(z.enum(SKILLS as readonly [Skill, ...Skill[]]), ProficiencySchema),
  /** Without the shield, which is added by `armorClass`. */
  armor: Count,
  shield: z.boolean(),
  speed: Count,
  /** Overrides the Dexterity modifier when set. */
  initiative: Count.nullable(),
  hitPoints: HitPointsSchema,
  hitDice: z.object({ die: z.string().max(10), current: Count, max: Count }),
  deathSaves: z.object({
    successes: z.int().min(0).max(3),
    failures: z.int().min(0).max(3),
  }),
  inspiration: z.boolean(),
  exhaustion: z.int().min(0).max(6),
  conditions: z.array(z.enum(CONDITIONS)),
  weapons: z.array(WeaponSchema).max(LIST_LIMIT),
  resources: z.array(ResourceSchema).max(LIST_LIMIT),
  spellAbility: AbilitySchema.nullable(),
  coins: z.record(z.enum(COINS), Count),
  /** Plain text; **double asterisks** mark bold. */
  texts: z.record(z.enum(TEXT_SECTIONS), z.string().max(TEXT_LIMIT)),
});
export type CharacterSheet = Readonly<z.infer<typeof CharacterSheetSchema>>;

const fill = <TKey extends string, TValue>(
  keys: readonly TKey[],
  value: TValue,
): Record<TKey, TValue> =>
  // fromEntries() forgets the key type; every key of the list is present by construction.
  Object.fromEntries(keys.map((key) => [key, value])) as Record<TKey, TValue>;

const DEFAULT_SCORE = 10;
const DEFAULT_SPEED = 30;
const FIRST_PROFICIENCY_BONUS = 2;

export const EMPTY_SHEET: CharacterSheet = {
  name: '',
  info: fill(INFO_FIELDS, ''),
  level: 1,
  experience: 0,
  abilities: fill(ABILITIES, DEFAULT_SCORE),
  proficiencyBonus: FIRST_PROFICIENCY_BONUS,
  saves: [],
  skills: fill(SKILLS, 0),
  armor: DEFAULT_SCORE,
  shield: false,
  speed: DEFAULT_SPEED,
  initiative: null,
  hitPoints: { current: 1, max: 1, temporary: 0 },
  hitDice: { die: 'd8', current: 1, max: 1 },
  deathSaves: { successes: 0, failures: 0 },
  inspiration: false,
  exhaustion: 0,
  conditions: [],
  weapons: [],
  resources: [],
  spellAbility: null,
  coins: fill(COINS, 0),
  texts: fill(TEXT_SECTIONS, ''),
};

export interface DerivedStats {
  readonly modifiers: Readonly<Record<Ability, number>>;
  readonly saves: Readonly<Record<Ability, number>>;
  readonly skills: Readonly<Record<Skill, number>>;
  readonly armorClass: number;
  readonly initiative: number;
  readonly passivePerception: number;
  /** One per weapon, in the same order. */
  readonly attackBonuses: readonly number[];
  readonly spellAttack: number | undefined;
  readonly spellSaveDifficulty: number | undefined;
}

export const SHIELD_BONUS = 2;
const PASSIVE_BASE = 10;
const SPELL_SAVE_BASE = 8;

/** Everything the rules calculate. Never stored, so it cannot drift from the scores. */
export function deriveStats(sheet: CharacterSheet): DerivedStats {
  const { proficiencyBonus } = sheet;
  const map = <TKey extends string>(
    keys: readonly TKey[],
    value: (key: TKey) => number,
  ): Record<TKey, number> =>
    // fromEntries() forgets the key type; every key of the list is present by construction.
    Object.fromEntries(keys.map((key) => [key, value(key)])) as Record<TKey, number>;

  const modifiers = map(ABILITIES, (ability) => abilityModifier(sheet.abilities[ability]));
  const skills = map(
    SKILLS,
    (skill) => modifiers[SKILL_ABILITIES[skill]] + sheet.skills[skill] * proficiencyBonus,
  );
  const spellAttack =
    sheet.spellAbility === null ? undefined : modifiers[sheet.spellAbility] + proficiencyBonus;
  return {
    modifiers,
    saves: map(
      ABILITIES,
      (ability) => modifiers[ability] + (sheet.saves.includes(ability) ? proficiencyBonus : 0),
    ),
    skills,
    armorClass: sheet.armor + (sheet.shield ? SHIELD_BONUS : 0),
    initiative: sheet.initiative ?? modifiers.dex,
    passivePerception: PASSIVE_BASE + skills.perception,
    attackBonuses: sheet.weapons.map(
      ({ ability, proficient, bonus }) =>
        modifiers[ability] + (proficient ? proficiencyBonus : 0) + bonus,
    ),
    spellAttack,
    spellSaveDifficulty: spellAttack === undefined ? undefined : SPELL_SAVE_BASE + spellAttack,
  };
}

/** Temporary hit points absorb damage first; the current ones stay between zero and the maximum. */
export function changeHitPoints(hitPoints: HitPoints, delta: number): HitPoints {
  const { current, max, temporary } = hitPoints;
  if (delta >= 0)
    return { ...hitPoints, current: Math.max(current, Math.min(max, current + delta)) };
  const absorbed = Math.min(temporary, -delta);
  return {
    max,
    temporary: temporary - absorbed,
    current: Math.max(0, current + delta + absorbed),
  };
}
