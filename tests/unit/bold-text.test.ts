import { expect, test } from 'vitest';
import { splitBold } from '@shared/bold-text';

test.each([
  { line: 'a **b** c', expected: ['a ', '*b', ' c'] },
  { line: '**b**', expected: ['*b'] },
  { line: 'a ** b', expected: ['a ', '** b'] },
  { line: '**a** 2**3', expected: ['*a', ' 2', '**3'] },
  { line: 'a****b', expected: ['a', '****', 'b'] },
  { line: '', expected: [] },
])('finds bold in "$line"', ({ line, expected }) => {
  expect(splitBold(line).map(({ text, bold }) => (bold ? `*${text}` : text))).toEqual(expected);
});
