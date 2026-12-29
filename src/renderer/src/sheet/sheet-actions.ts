import type { Language } from '@shared/locale';
import type { CharacterSheet, Resource } from '@shared/rules/character';
import { formatDice, parseDice, type RollMode } from '@shared/rules/dice';

type DiceLetter = Parameters<typeof formatDice>[1];

const DICE_LETTERS: Readonly<Record<Language, DiceLetter>> = { ru: 'к', en: 'd' };
const DAMAGE_TYPE_SEPARATOR = '/';

export const checkFormula = (bonus: number, language: Language): string =>
  formatDice(
    { groups: [{ count: 1, sides: 20, sign: 1 }], modifier: Math.round(bonus) },
    DICE_LETTERS[language],
  );

export interface WeaponDamage {
  /** Undefined when the text does not start with dice that can be rolled. */
  readonly formula: string | undefined;
  readonly type: string;
}

/** Reads "2к6 + 5 / Колющий" into its dice and its type. */
export function readDamage(damage: string, language: Language): WeaponDamage {
  const [dice = '', ...type] = damage.split(DAMAGE_TYPE_SEPARATOR);
  const parsed = parseDice(dice);
  return {
    formula: parsed && formatDice(parsed, DICE_LETTERS[language]),
    type: type.join(DAMAGE_TYPE_SEPARATOR).trim(),
  };
}

export interface HeldKeys {
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
}

/** A held key wins over the switch, and Shift over Ctrl. */
export function rollModeFor(selected: RollMode, { shiftKey, ctrlKey }: HeldKeys): RollMode {
  if (shiftKey) return 'advantage';
  return ctrlKey ? 'disadvantage' : selected;
}

const refill = (resource: Resource): Resource => ({
  ...resource,
  current: Math.max(resource.current, resource.max),
});

export const shortRest = ({ resources }: CharacterSheet): Partial<CharacterSheet> => ({
  resources: resources.map((resource) =>
    resource.reset === 'short' ? refill(resource) : resource,
  ),
});

/** By the 5e rules at least one hit die comes back, and temporary hit points are lost. */
export function longRest({
  resources,
  hitPoints,
  hitDice,
}: CharacterSheet): Partial<CharacterSheet> {
  const regained = Math.max(1, Math.floor(hitDice.max / 2));
  return {
    resources: resources.map((resource) =>
      resource.reset === 'none' ? resource : refill(resource),
    ),
    hitPoints: {
      ...hitPoints,
      current: Math.max(hitPoints.current, hitPoints.max),
      temporary: 0,
    },
    hitDice: {
      ...hitDice,
      current: Math.max(hitDice.current, Math.min(hitDice.max, hitDice.current + regained)),
    },
  };
}
