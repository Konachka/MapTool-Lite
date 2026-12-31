import { expect, test } from 'vitest';
import { applyCommand } from '@shared/game/apply-command';
import { applyChanges, invertChanges } from '@shared/game/changes';
import type { Command } from '@shared/game/commands';
import { repairState } from '@shared/game/repair-state';
import { activeBattle, CAMPAIGN_KEY, type GameState } from '@shared/game/state';
import type { Condition } from '@shared/rules/conditions';
import { ANNA, MASTER, newToken, play, tavern, testEnvironment } from './game-fixtures';

const onToken = (...conditions: Condition[]): Command => ({
  type: 'token.update',
  ids: ['hero'],
  patch: { conditions },
});
const onSheet = (...conditions: Condition[]): Command => ({
  type: 'character.update',
  id: 'hero-sheet',
  patch: { conditions },
});
/** What the token and the sheet say. */
const both = (state: GameState): readonly unknown[] => [
  state.tokens['hero']?.conditions,
  state.characters['hero-sheet']?.sheet.conditions,
];

test.each([
  ['the token', onToken],
  ['the sheet', onSheet],
])('a change on %s appears in both places', (_place, change) => {
  const poisoned = play(tavern(), ANNA, change('poisoned', 'prone'));
  expect(both(poisoned)).toEqual([
    ['poisoned', 'prone'],
    ['poisoned', 'prone'],
  ]);
  expect(both(play(poisoned, ANNA, change('prone')))).toEqual([['prone'], ['prone']]);
  expect(both(play(poisoned, ANNA, change()))).toEqual([[], []]);
});

test('undo restores both places', () => {
  const state = play(tavern(), ANNA, onSheet('prone'));
  const outcome = applyCommand(state, onToken('poisoned'), ANNA, testEnvironment());
  if (!outcome.accepted) throw new Error(outcome.reason);
  const changed = applyChanges(state, outcome.changes);
  expect(both(applyChanges(changed, invertChanges(state, outcome.changes)))).toEqual([
    ['prone'],
    ['prone'],
  ]);
});

test('a second token of a character takes over the conditions of the sheet', () => {
  const state = play(tavern(), MASTER, onSheet('prone'), {
    type: 'token.create',
    tokens: [newToken('twin', { ownerId: 'anna', characterId: 'hero-sheet' })],
  });
  expect(state.tokens['twin']?.conditions).toEqual(['prone']);
  const stood = play(state, MASTER, {
    type: 'token.update',
    ids: ['twin'],
    patch: { conditions: [] },
  });
  expect(both(stood)).toEqual([[], []]);
});

test('a condition for a while reaches the sheet, and lifting it there ends the countdown', () => {
  const state = play(
    tavern(),
    MASTER,
    { type: 'battle.join', tokenIds: ['hero'] },
    { type: 'battle.effect', tokenId: 'hero', condition: 'stunned', rounds: 3 },
  );
  expect(both(state)).toEqual([['stunned'], ['stunned']]);
  const lifted = play(state, ANNA, onSheet());
  expect(activeBattle(lifted)?.entries[0]?.effects).toEqual([]);
  expect(both(lifted)).toEqual([[], []]);
});

test('a condition that runs out is lifted from the sheet too', () => {
  const state = play(
    tavern(),
    MASTER,
    { type: 'battle.join', tokenIds: ['hero'] },
    { type: 'battle.setInitiative', tokenId: 'hero', initiative: 10 },
    { type: 'battle.effect', tokenId: 'hero', condition: 'stunned', rounds: 1 },
    { type: 'battle.next' },
  );
  expect(both(state)).toEqual([[], []]);
});

test('an old file where they differ keeps both sets', () => {
  const state = play(tavern(), ANNA, onToken('poisoned'));
  const character = state.characters['hero-sheet'];
  const campaign = state.campaign[CAMPAIGN_KEY];
  if (!character || !campaign) throw new Error('The fixture has a hero and a campaign');
  const sheet = { ...character.sheet, conditions: ['prone' as const] };
  const old = { ...state, characters: { 'hero-sheet': { ...character, sheet } } };
  expect(both(repairState(old, campaign))).toEqual([
    ['prone', 'poisoned'],
    ['prone', 'poisoned'],
  ]);
});
