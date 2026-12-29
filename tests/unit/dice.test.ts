import { describe, expect, test } from 'vitest';
import {
  canHaveAdvantage,
  formatDice,
  parseDice,
  rollDice,
  type DieSides,
} from '@shared/rules/dice';

const sequence = (...values: readonly number[]): ((sides: DieSides) => number) => {
  const queue = [...values];
  return () => queue.shift() ?? 1;
};

describe('parseDice', () => {
  test.each([
    { text: '2к6+5', canonical: '2к6+5' },
    { text: '2d6 + 5', canonical: '2к6+5' },
    { text: '1Д8−1', canonical: '1к8-1' },
    { text: 'к20', canonical: '1к20' },
    { text: '1d20+5+1d4-2', canonical: '1к20+1к4+3' },
    { text: '-1к4+10', canonical: '-1к4+10' },
    { text: 'd100', canonical: '1к100' },
  ])('reads $text', ({ text, canonical }) => {
    const formula = parseDice(text);
    expect(formula && formatDice(formula, 'к')).toBe(canonical);
  });

  test.each([
    { text: '' },
    { text: '5' },
    { text: 'огонь' },
    { text: '2x6' },
    { text: '2к7' },
    { text: '0к6' },
    { text: '51к6' },
    { text: '1к6к8' },
    { text: '1к6 5' },
    { text: '1к6+' },
    { text: '1к6+99999' },
  ])('refuses "$text"', ({ text }) => {
    expect(parseDice(text)).toBeUndefined();
  });
});

describe('rollDice', () => {
  const formula = (text: string): NonNullable<ReturnType<typeof parseDice>> => {
    const parsed = parseDice(text);
    if (!parsed) throw new Error(`Bad formula in the test: ${text}`);
    return parsed;
  };

  test('adds dice, subtracts negative ones and applies the modifier', () => {
    expect(rollDice(formula('2к6-1к4+5'), 'normal', sequence(6, 3, 4))).toMatchObject({
      total: 10,
      modifier: 5,
    });
  });

  test.each([
    { mode: 'advantage', total: 22, dropped: [true, false] },
    { mode: 'disadvantage', total: 12, dropped: [false, true] },
  ] as const)('$mode rolls two d20 and keeps one', ({ mode, total, dropped }) => {
    const result = rollDice(formula('к20+5'), mode, sequence(7, 17));
    expect(result.total).toBe(total);
    expect(result.dice.map((die) => die.dropped)).toEqual(dropped);
  });

  test('equal dice still drop exactly one', () => {
    const { dice } = rollDice(formula('к20'), 'advantage', sequence(9, 9));
    expect(dice.filter(({ dropped }) => dropped)).toHaveLength(1);
  });

  test('advantage does not touch damage', () => {
    expect(canHaveAdvantage(formula('2к6'))).toBe(false);
    expect(rollDice(formula('2к6'), 'advantage', sequence(1, 2)).dice).toHaveLength(2);
  });
});
