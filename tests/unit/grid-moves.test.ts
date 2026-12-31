import { describe, expect, test } from 'vitest';
import type { GameState } from '@shared/game/state';
import { movesToGrid } from '../../src/renderer/src/table/grid-moves';
import { ANNA, MASTER, newToken, play, tavern } from './game-fixtures';

const loose = (): GameState =>
  play(tavern(), MASTER, {
    type: 'token.create',
    tokens: [
      newToken('ghost', { offGrid: true, x: 512, y: 588, ownerId: 'anna' }),
      newToken('dragon', { offGrid: true, x: 512, y: 588, size: 'large' }),
      newToken('statue', { offGrid: true, x: 512, y: 588, ownerId: 'anna', locked: true }),
      newToken('settled', { offGrid: true, x: 550, y: 550 }),
    ],
  });

describe('attaching tokens to the grid', () => {
  test('each goes to the nearest place for its size', () => {
    expect(movesToGrid(loose(), MASTER, ['ghost', 'dragon'])).toEqual([
      { id: 'ghost', x: 550, y: 550 },
      { id: 'dragon', x: 500, y: 600 },
    ]);
  });

  test('those on the grid, or in place already, stay', () => {
    expect(movesToGrid(loose(), MASTER, ['goblin', 'settled', 'unknown'])).toEqual([]);
  });

  test('a player does not move what they may not', () => {
    expect(movesToGrid(loose(), ANNA, ['ghost', 'statue', 'dragon'])).toEqual([
      { id: 'ghost', x: 550, y: 550 },
    ]);
  });
});
