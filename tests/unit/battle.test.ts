import { describe, expect, test } from 'vitest';
import { applyCommand, type Environment } from '@shared/game/apply-command';
import { applyChanges, invertChanges } from '@shared/game/changes';
import type { Command } from '@shared/game/commands';
import { repairState } from '@shared/game/repair-state';
import {
  activeBattle,
  BATTLE_KEY,
  CAMPAIGN_KEY,
  type Creature,
  type GameState,
} from '@shared/game/state';
import { visibleState } from '@shared/game/visibility';
import { ANNA, BORIS, MASTER, newToken, play, tavern, testEnvironment } from './game-fixtures';

const WOLF: Creature = {
  id: 'wolf',
  name: 'Волк',
  kind: 'зверь',
  imageId: null,
  shape: 'circle',
  frameColor: '#d9a441',
  size: 'medium',
  challenge: '1/4',
  armorClass: 13,
  hitPoints: 11,
  hitDice: '2d8+2',
  speed: '40 фт.',
  abilities: { str: 12, dex: 15, con: 12, int: 3, wis: 12, cha: 6 },
  attacks: [{ name: 'Укус', bonus: 4, damage: '2к4+2 колющий' }],
  notes: '',
};

const set = (tokenId: string, initiative: number | null): Command => ({
  type: 'battle.setInitiative',
  tokenId,
  initiative,
});
const order = (state: GameState): readonly string[] =>
  activeBattle(state)?.entries.map(({ tokenId }) => tokenId) ?? [];
const turn = (state: GameState): readonly [number?, (string | null)?] => {
  const battle = activeBattle(state);
  return battle ? [battle.round, battle.turnId] : [];
};

/** Hero 15, goblin 12, friend 8; nobody has had a turn. */
const fight = (): GameState =>
  play(
    tavern(),
    MASTER,
    { type: 'battle.join', tokenIds: ['hero', 'friend', 'goblin'] },
    set('friend', 8),
    set('hero', 15),
    set('goblin', 12),
  );
const NEXT: Command = { type: 'battle.next' };

describe('initiative', () => {
  test('monsters roll at once, players roll for themselves', () => {
    const joined = play(tavern(), MASTER, {
      type: 'battle.join',
      tokenIds: ['hero', 'friend', 'goblin'],
    });
    expect(activeBattle(joined)?.entries).toMatchObject([
      { tokenId: 'goblin', initiative: 20 },
      { tokenId: 'hero', initiative: null },
      { tokenId: 'friend', initiative: null },
    ]);
    const command: Command = {
      type: 'battle.roll',
      id: 'roll',
      tokenId: 'hero',
      label: 'Инициатива',
      mode: 'normal',
    };
    const rolled = play(joined, ANNA, command);
    expect(rolled.rolls['roll']?.total).toBe(20);
    expect(activeBattle(rolled)?.entries.find(({ tokenId }) => tokenId === 'hero')).toMatchObject({
      initiative: 20,
    });
    expect(applyCommand(joined, command, BORIS, testEnvironment())).toEqual({
      accepted: false,
      reason: 'forbidden',
    });
  });

  test('monsters of one kind share a roll that includes their agility', () => {
    const values = [7, 3, 11];
    const environment: Environment = { ...testEnvironment(), random: () => values.shift() ?? 1 };
    const wolves = ['w1', 'w2'].map((id) => newToken(id, { creatureId: 'wolf' }));
    const placed = play(tavern(), MASTER, {
      type: 'token.create',
      creature: WOLF,
      tokens: wolves,
    });
    const outcome = applyCommand(
      placed,
      { type: 'battle.join', tokenIds: ['w1', 'goblin', 'w2'] },
      MASTER,
      environment,
    );
    const state = outcome.accepted ? applyChanges(placed, outcome.changes) : placed;
    expect(activeBattle(state)?.entries).toMatchObject([
      { tokenId: 'w1', initiative: 9 },
      { tokenId: 'w2', initiative: 9 },
      { tokenId: 'goblin', initiative: 3 },
    ]);
  });

  test('a fighter who joins twice is listed once', () => {
    expect(order(play(fight(), MASTER, { type: 'battle.join', tokenIds: ['hero'] }))).toEqual([
      'hero',
      'goblin',
      'friend',
    ]);
  });
});

describe('turns', () => {
  test('go round and count rounds', () => {
    const states = [NEXT, NEXT, NEXT, NEXT].reduce<readonly GameState[]>(
      (all, command) => [...all, play(all.at(-1) ?? fight(), MASTER, command)],
      [],
    );
    expect(states.map(turn)).toEqual([
      [1, 'hero'],
      [1, 'goblin'],
      [1, 'friend'],
      [2, 'hero'],
    ]);
  });

  test('skip dead monsters, but not a hero at zero', () => {
    const state = play(
      fight(),
      MASTER,
      {
        type: 'token.update',
        ids: ['goblin'],
        patch: { hitPoints: { current: 0, max: 7, temporary: 0 } },
      },
      {
        type: 'token.update',
        ids: ['hero'],
        patch: { hitPoints: { current: 0, max: 25, temporary: 0 } },
      },
      NEXT,
    );
    expect(turn(state)).toEqual([1, 'hero']);
    expect(turn(play(state, MASTER, NEXT))).toEqual([1, 'friend']);
  });

  test('pass on when the current fighter is deleted, and come back with undo', () => {
    const state = play(fight(), MASTER, NEXT, NEXT);
    const command: Command = { type: 'token.delete', ids: ['goblin'] };
    const outcome = applyCommand(state, command, MASTER, testEnvironment());
    if (!outcome.accepted) throw new Error(outcome.reason);
    const deleted = applyChanges(state, outcome.changes);
    expect(turn(deleted)).toEqual([1, 'friend']);
    expect(applyChanges(deleted, invertChanges(state, outcome.changes))).toEqual(state);
  });

  test('belong to the Master', () => {
    expect(applyCommand(fight(), NEXT, ANNA, testEnvironment()).accepted).toBe(false);
  });

  test('end with the map they were on', () => {
    expect(play(fight(), MASTER, { type: 'scene.delete', id: 'tavern' }).battle).toEqual({});
    expect(play(fight(), MASTER, { type: 'battle.end' }).battle).toEqual({});
  });
});

describe('effects', () => {
  const poisoned = (): GameState =>
    play(fight(), MASTER, NEXT, {
      type: 'battle.effect',
      tokenId: 'goblin',
      condition: 'poisoned',
      rounds: 2,
    });

  test('last for that many own turns', () => {
    const second = play(poisoned(), MASTER, NEXT);
    expect(second.tokens['goblin']?.conditions).toEqual(['poisoned']);
    const third = play(second, MASTER, NEXT, NEXT, NEXT);
    expect(turn(third)).toEqual([2, 'goblin']);
    expect(third.tokens['goblin']?.conditions).toEqual([]);
  });

  test('stop counting when the condition is lifted by hand', () => {
    const lifted = play(poisoned(), MASTER, {
      type: 'token.update',
      ids: ['goblin'],
      patch: { conditions: [] },
    });
    expect(activeBattle(lifted)?.entries.flatMap(({ effects }) => effects)).toEqual([]);
  });
});

describe('what players see', () => {
  test('nothing about someone who is hiding, not even that it is their turn', () => {
    const state = play(
      fight(),
      MASTER,
      { type: 'battle.join', tokenIds: ['assassin'] },
      { type: 'battle.turn', tokenId: 'assassin' },
    );
    const seen = visibleState(state, ANNA);
    expect(turn(seen)).toEqual([1, null]);
    expect(JSON.stringify(seen)).not.toContain('assassin');
  });

  test('no library and no link to it', () => {
    const state = play(tavern(), MASTER, {
      type: 'token.create',
      creature: WOLF,
      tokens: [newToken('w1', { creatureId: 'wolf' })],
    });
    const seen = visibleState(state, ANNA);
    expect(seen.creatures).toEqual({});
    expect(seen.tokens['w1']?.creatureId).toBeNull();
  });
});

describe('library', () => {
  test('a deleted creature leaves its tokens on the map', () => {
    const state = play(
      tavern(),
      MASTER,
      { type: 'creature.save', creature: WOLF },
      { type: 'token.create', tokens: [newToken('w1', { creatureId: 'wolf' })] },
      { type: 'creature.delete', id: 'wolf' },
    );
    expect(state.tokens['w1']?.creatureId).toBeNull();
  });

  test('a token of an unknown creature is refused', () => {
    const command: Command = {
      type: 'token.create',
      tokens: [newToken('w1', { creatureId: 'nobody' })],
    };
    expect(applyCommand(tavern(), command, MASTER, testEnvironment()).accepted).toBe(false);
  });
});

test('a file whose battle mentions missing tokens is repaired', () => {
  const state = play(fight(), MASTER, NEXT);
  const tokens = Object.fromEntries(Object.entries(state.tokens).filter(([id]) => id !== 'hero'));
  const campaign = state.campaign[CAMPAIGN_KEY];
  if (!campaign) throw new Error('The fixture has a campaign');
  const repaired = repairState({ ...state, tokens }, campaign);
  expect(repaired.battle[BATTLE_KEY]).toMatchObject({ turnId: null });
  expect(order(repaired)).toEqual(['goblin', 'friend']);
});

describe('a player ends their turn', () => {
  const finish: Command = { type: 'battle.finish', tokenId: 'hero' };
  const attempt = (state: GameState, user: typeof ANNA): string => {
    const outcome = applyCommand(state, finish, user, testEnvironment());
    return outcome.accepted ? 'accepted' : outcome.reason;
  };

  test('and the next one acts', () => {
    expect(turn(play(fight(), MASTER, NEXT))).toEqual([1, 'hero']);
    expect(turn(play(play(fight(), MASTER, NEXT), ANNA, finish))).toEqual([1, 'goblin']);
  });

  test('but neither somebody else’s nor one that is already over', () => {
    const begun = play(fight(), MASTER, NEXT);
    expect(attempt(begun, BORIS)).toBe('forbidden');
    expect(attempt(play(begun, ANNA, finish), ANNA)).toBe('missing');
  });
});
