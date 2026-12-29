import { parseDice } from '@shared/rules/dice';

export interface DamagePart {
  /** Undefined when the part does not start with dice that can be rolled. */
  readonly formula: string | undefined;
  readonly type: string;
}

const readPart = (text: string): DamagePart => {
  const words = text.split(' ').filter(Boolean);
  const lengths = words.map((_, index) => words.length - index);
  // The longest beginning that is a roll: "2к6 + 5 колющий" has three words of dice.
  const length = lengths.find((count) => parseDice(words.slice(0, count).join(' '))) ?? 0;
  return {
    formula: length ? words.slice(0, length).join('') : undefined,
    type: words.slice(length).join(' '),
  };
};

/** Reads "1к8+3 колющий, 2к8 яд" as two rolls, since one of them is often halved or resisted. */
export const readDamageParts = (text: string): readonly DamagePart[] =>
  text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map(readPart);
