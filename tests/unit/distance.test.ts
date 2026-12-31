import { describe, expect, test } from 'vitest';
import { formatDistance } from '@shared/distance';
import { translate, type Language } from '@shared/locale';

const format = (language: Language, feet: number, unit: 'feet' | 'metres'): string =>
  formatDistance(feet, unit, (key, params) => translate(language, key, params));

describe('formatDistance', () => {
  test.each([
    { language: 'ru', unit: 'feet', feet: 5, expected: '5 фт.' },
    { language: 'ru', unit: 'metres', feet: 5, expected: '1,5 м' },
    { language: 'en', unit: 'feet', feet: 5, expected: '5 ft' },
    { language: 'en', unit: 'metres', feet: 5, expected: '1.5 m' },
    { language: 'ru', unit: 'metres', feet: 0, expected: '0 м' },
    { language: 'ru', unit: 'metres', feet: 10, expected: '3 м' },
    { language: 'ru', unit: 'metres', feet: 15, expected: '4,5 м' },
    { language: 'ru', unit: 'feet', feet: 7.3, expected: '7 фт.' },
    { language: 'ru', unit: 'metres', feet: 7.3, expected: '2,2 м' },
  ] as const)('$feet feet in $unit, $language: $expected', ({ language, unit, feet, expected }) => {
    expect(format(language, feet, unit)).toBe(expected);
  });
});
