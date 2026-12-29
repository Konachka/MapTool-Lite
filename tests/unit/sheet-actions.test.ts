import { describe, expect, test } from 'vitest';
import { EMPTY_SHEET, type CharacterSheet, type Resource } from '@shared/rules/character';
import {
  checkFormula,
  longRest,
  readDamage,
  rollModeFor,
  shortRest,
} from '../../src/renderer/src/sheet/sheet-actions';

test.each([
  { bonus: 5, language: 'ru', expected: '1к20+5' },
  { bonus: 0, language: 'ru', expected: '1к20' },
  { bonus: -1, language: 'en', expected: '1d20-1' },
] as const)('a check with $bonus rolls $expected', ({ bonus, language, expected }) => {
  expect(checkFormula(bonus, language)).toBe(expected);
});

test.each([
  { damage: '2к6 + 5 / Силовое поле', formula: '2к6+5', type: 'Силовое поле' },
  { damage: '1d8', formula: '1к8', type: '' },
  { damage: '1к4 / огонь / холод', formula: '1к4', type: 'огонь / холод' },
  { damage: 'по ситуации', formula: undefined, type: '' },
  { damage: '', formula: undefined, type: '' },
])('reads the damage "$damage"', ({ damage, ...expected }) => {
  expect(readDamage(damage, 'ru')).toEqual(expected);
});

test('a held key wins over the switch', () => {
  expect(rollModeFor('disadvantage', { shiftKey: true, ctrlKey: false })).toBe('advantage');
  expect(rollModeFor('advantage', { shiftKey: false, ctrlKey: true })).toBe('disadvantage');
  expect(rollModeFor('advantage', { shiftKey: false, ctrlKey: false })).toBe('advantage');
});

describe('rests', () => {
  const spent = (reset: Resource['reset']): Resource => ({
    id: reset,
    name: reset,
    current: 0,
    max: 3,
    reset,
  });
  const tired: CharacterSheet = {
    ...EMPTY_SHEET,
    hitPoints: { current: 4, max: 30, temporary: 5 },
    hitDice: { die: 'd8', current: 1, max: 7 },
    resources: [spent('short'), spent('long'), spent('none')],
  };
  const amounts = ({ resources }: Partial<CharacterSheet>): readonly number[] | undefined =>
    resources?.map(({ current }) => current);

  test('a short rest brings back only its own resources', () => {
    const patch = shortRest(tired);
    expect(amounts(patch)).toEqual([3, 0, 0]);
    expect(Object.keys(patch)).toEqual(['resources']);
  });

  test('a long rest also heals and brings back half of the hit dice', () => {
    const patch = longRest(tired);
    expect(amounts(patch)).toEqual([3, 3, 0]);
    expect(patch.hitPoints).toEqual({ current: 30, max: 30, temporary: 0 });
    expect(patch.hitDice?.current).toBe(4);
  });

  test.each([
    { current: 0, max: 1, expected: 1 },
    { current: 6, max: 7, expected: 7 },
  ])('hit dice go from $current to $expected of $max', ({ current, max, expected }) => {
    const { hitDice } = longRest({ ...tired, hitDice: { die: 'd8', current, max } });
    expect(hitDice?.current).toBe(expected);
  });
});
