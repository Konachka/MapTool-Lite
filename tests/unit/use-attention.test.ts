import { describe, expect, test } from 'vitest';
import type { Command } from '@shared/game/commands';
import type { GameState } from '@shared/game/state';
import { waitingFor } from '../../src/renderer/src/table/use-attention';
import { ANNA, BORIS, MASTER, play, tavern } from './game-fixtures';

const NEXT: Command = { type: 'battle.next' };

/** Only the hero of Anna and the goblin fight, in this order. */
const fight = (): GameState =>
  play(
    tavern(),
    MASTER,
    { type: 'battle.join', tokenIds: ['hero', 'goblin'] },
    { type: 'battle.setInitiative', tokenId: 'hero', initiative: 15 },
    { type: 'battle.setInitiative', tokenId: 'goblin', initiative: 12 },
  );

const withStranger = (state: GameState, online: boolean): GameState => ({
  ...state,
  players: {
    ...state.players,
    eva: { id: 'eva', name: 'Ева', color: '#446688', accepted: false, online, loadedSceneId: null },
  },
});

describe('what waits for a user', () => {
  test('the turn of their token, new in every round', () => {
    expect(waitingFor(fight(), ANNA)).toEqual(new Set());
    const first = play(fight(), MASTER, NEXT);
    expect(waitingFor(first, ANNA)).toEqual(new Set(['turn:1:hero']));
    const goblin = play(first, MASTER, NEXT);
    expect(waitingFor(goblin, ANNA)).toEqual(new Set());
    expect(waitingFor(play(goblin, MASTER, NEXT), ANNA)).toEqual(new Set(['turn:2:hero']));
  });

  test('nobody else is called on that turn', () => {
    const state = play(fight(), MASTER, NEXT);
    expect(waitingFor(state, BORIS)).toEqual(new Set());
    expect(waitingFor(state, MASTER)).toEqual(new Set());
  });

  test('the Game Master is called to the door while somebody stands there', () => {
    expect(waitingFor(withStranger(tavern(), true), MASTER)).toEqual(new Set(['door:eva']));
    expect(waitingFor(withStranger(tavern(), false), MASTER)).toEqual(new Set());
    expect(waitingFor(withStranger(tavern(), true), ANNA)).toEqual(new Set());
  });
});
