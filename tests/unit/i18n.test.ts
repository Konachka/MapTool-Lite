import { describe, expect, test } from 'vitest';
import { translate } from '@shared/locale';

describe('translate', () => {
  test.each([
    { language: 'ru', expected: 'Версия 1.2.3' },
    { language: 'en', expected: 'Version 1.2.3' },
  ] as const)('fills placeholders in $language', ({ language, expected }) => {
    expect(translate(language, 'app.version', { version: '1.2.3' })).toBe(expected);
  });

  test('inserts values literally, without replacement patterns', () => {
    expect(translate('en', 'app.version', { version: '$&' })).toBe('Version $&');
  });
});
