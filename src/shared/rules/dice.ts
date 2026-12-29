export const DIE_SIDES = [4, 6, 8, 10, 12, 20, 100] as const;
export type DieSides = (typeof DIE_SIDES)[number];

export const ROLL_MODES = ['normal', 'advantage', 'disadvantage'] as const;
export type RollMode = (typeof ROLL_MODES)[number];

export interface DiceGroup {
  readonly count: number;
  readonly sides: DieSides;
  readonly sign: 1 | -1;
}

export interface DiceFormula {
  readonly groups: readonly DiceGroup[];
  readonly modifier: number;
}

export interface RolledDie {
  readonly sides: DieSides;
  readonly value: number;
  readonly sign: 1 | -1;
  /** The die that advantage or disadvantage discards. */
  readonly dropped: boolean;
}

export interface RollResult {
  readonly dice: readonly RolledDie[];
  readonly modifier: number;
  readonly total: number;
}

/** Returns a whole number from 1 to `sides`. Only the host supplies a real one. */
export type RandomDie = (sides: DieSides) => number;

const MAX_DICE = 50;
const MAX_MODIFIER = 1000;
const TWENTY = 20;

// One signed term: dice with an optional count, or a plain number; "d" may be Latin d or Cyrillic к/д.
// In "2к6+5" matches "2к6" → ("", "2", "6") and "+5" → ("+", "5"); rejects "огонь" and "2x6" beyond its digits.
// https://regex101.com/?flavor=javascript&regex=%28%5B%2B-%5D%3F%29%28%5Cd%2A%29%5Bd%D0%BA%D0%B4%5D%28%5Cd%2B%29%7C%28%5B%2B-%5D%3F%29%28%5Cd%2B%29&flags=giu&testString=2%D0%BA6%2B5%0A%D0%BE%D0%B3%D0%BE%D0%BD%D1%8C%0A2x6
const TERM = /([+-]?)(\d*)[dкд](\d+)|([+-]?)(\d+)/giu;

// Spaces and the various dashes that text editors substitute for a minus: "2к6 − 1" → "2к6-1"; "2к6" is unchanged.
// https://regex101.com/?flavor=javascript&regex=%5Cs%2B&flags=gu&testString=2%D0%BA6%20%2B%201%0A2%D0%BA6
const SPACES = /\s+/gu;
// "–", "—" and "−" become "-": "1к4−1" → "1к4-1"; "1к4-1" is unchanged.
// https://regex101.com/?flavor=javascript&regex=%5B%E2%80%93%E2%80%94%E2%88%92%5D&flags=gu&testString=1%D0%BA4%E2%88%921%0A1%D0%BA4-1
const DASHES = /[–—−]/gu;

const isDieSides = (value: number): value is DieSides => DIE_SIDES.some((sides) => sides === value);

const signOf = (text: string | undefined): 1 | -1 => (text === '-' ? -1 : 1);

/** Understands "2к6+5", "d20", "1d8 + 2к6 − 1". Returns undefined for anything else. */
export function parseDice(text: string): DiceFormula | undefined {
  const compact = text.replace(SPACES, '').replace(DASHES, '-').toLowerCase();
  const terms = [...compact.matchAll(TERM)];
  // Joining what was matched must give the whole text back; otherwise something was not understood.
  if (!compact || terms.map(([term]) => term).join('') !== compact) return undefined;
  const missingSign = terms.some(([term], index) => index && !['+', '-'].includes(term.charAt(0)));
  if (missingSign) return undefined;

  const groups = terms.flatMap(([, sign, count, sides]) => {
    const parsedSides = Number(sides);
    return sides === undefined || !isDieSides(parsedSides)
      ? []
      : [{ count: count ? Number(count) : 1, sides: parsedSides, sign: signOf(sign) }];
  });
  const diceTerms = terms.filter(([, , , sides]) => sides !== undefined);
  const modifier = terms.reduce(
    (sum, [, , , , sign, value]) => sum + (value === undefined ? 0 : signOf(sign) * Number(value)),
    0,
  );
  const diceCount = groups.reduce((sum, { count }) => sum + count, 0);
  if (!groups.length || groups.length !== diceTerms.length) return undefined;
  if (groups.some(({ count }) => !count) || diceCount > MAX_DICE) return undefined;
  return Math.abs(modifier) > MAX_MODIFIER ? undefined : { groups, modifier };
}

/** Advantage applies to the usual case, a single d20; other formulas roll as they are. */
export const canHaveAdvantage = ({ groups }: DiceFormula): boolean =>
  groups.filter(({ sides }) => sides === TWENTY).length === 1 &&
  groups.some(({ sides, count }) => sides === TWENTY && count === 1);

export function rollDice(formula: DiceFormula, mode: RollMode, random: RandomDie): RollResult {
  const doubled = mode !== 'normal' && canHaveAdvantage(formula);
  const dice = formula.groups.flatMap(({ count, sides, sign }): readonly RolledDie[] => {
    const roll = (): RolledDie => ({ sides, sign, value: random(sides), dropped: false });
    if (!doubled || sides !== TWENTY) return Array.from({ length: count }, roll);
    const pair = [roll(), roll()] as const;
    const firstIsKept =
      mode === 'advantage' ? pair[0].value >= pair[1].value : pair[0].value <= pair[1].value;
    return [
      { ...pair[0], dropped: !firstIsKept },
      { ...pair[1], dropped: firstIsKept },
    ];
  });
  const rolled = dice
    .filter(({ dropped }) => !dropped)
    .reduce((sum, { sign, value }) => sum + sign * value, 0);
  return { dice, modifier: formula.modifier, total: rolled + formula.modifier };
}

/** Writes the formula the way the interface language does: "2к6+5" or "2d6+5". */
export function formatDice({ groups, modifier }: DiceFormula, letter: 'к' | 'd'): string {
  const dice = groups.map(
    ({ count, sides, sign }, index) =>
      `${sign < 0 ? '-' : index ? '+' : ''}${count}${letter}${sides}`,
  );
  const tail = modifier ? `${modifier > 0 ? '+' : ''}${modifier}` : '';
  return dice.join('') + tail;
}
