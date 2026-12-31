import { expect, test } from 'vitest';
import { TokenPatchSchema } from '@shared/game/commands';

test('a patch of a token says nothing about fields it does not mention', () => {
  expect(TokenPatchSchema.parse({ rotation: 45 })).toEqual({ rotation: 45 });
  expect(TokenPatchSchema.parse({ flying: true })).toEqual({ flying: true });
});
