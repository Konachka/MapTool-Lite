import { describe, expect, test } from 'vitest';
import { applyCommand } from '@shared/game/apply-command';
import { applyChanges, ChangeSchema, diffStates, invertChanges } from '@shared/game/changes';
import { CommandSchema, type Command } from '@shared/game/commands';
import { activeScene, GameStateSchema, tokenHitPoints } from '@shared/game/state';
import { ANNA, MAP_ID, MASTER, newToken, play, tavern, testEnvironment } from './game-fixtures';

const outcome = (command: Command, user = ANNA, state = tavern()): string => {
  const result = applyCommand(state, command, user, testEnvironment());
  return result.accepted ? 'accepted' : result.reason;
};
const move = (id: string): Command => ({ type: 'token.move', moves: [{ id, x: 100, y: 100 }] });

describe('what a player may do', () => {
  test.each<{ name: string; command: Command; expected: string }>([
    { name: 'move their own token', command: move('hero'), expected: 'accepted' },
    { name: "move another player's token", command: move('friend'), expected: 'forbidden' },
    { name: 'move a monster', command: move('goblin'), expected: 'forbidden' },
    {
      name: 'slip a foreign token into a batch',
      command: {
        type: 'token.move',
        moves: [
          { id: 'hero', x: 1, y: 1 },
          { id: 'goblin', x: 1, y: 1 },
        ],
      },
      expected: 'forbidden',
    },
    {
      name: 'change their hit points',
      command: {
        type: 'token.update',
        ids: ['hero'],
        patch: { hitPoints: { current: 5, max: 25, temporary: 0 } },
      },
      expected: 'accepted',
    },
    {
      name: 'hand their token over or make it huge',
      command: { type: 'token.update', ids: ['hero'], patch: { size: 'huge' } },
      expected: 'forbidden',
    },
    {
      name: 'take over a monster',
      command: { type: 'token.update', ids: ['goblin'], patch: { conditions: ['dead'] } },
      expected: 'forbidden',
    },
    {
      name: 'edit their sheet',
      command: { type: 'character.update', id: 'hero-sheet', patch: { level: 2 } },
      expected: 'accepted',
    },
    {
      name: 'roll dice',
      command: {
        type: 'dice.roll',
        id: 'r',
        formula: '1к20+5',
        label: '',
        mode: 'normal',
        hidden: false,
      },
      expected: 'accepted',
    },
    {
      name: 'roll in secret',
      command: {
        type: 'dice.roll',
        id: 'r',
        formula: '1к20',
        label: '',
        mode: 'normal',
        hidden: true,
      },
      expected: 'forbidden',
    },
    {
      name: 'create tokens',
      command: { type: 'token.create', tokens: [newToken('x')] },
      expected: 'forbidden',
    },
    {
      name: 'lift the fog',
      command: { type: 'fog.reset', sceneId: 'tavern', to: 'revealed' },
      expected: 'forbidden',
    },
    {
      name: 'let themselves in',
      command: { type: 'player.accept', id: 'anna' },
      expected: 'forbidden',
    },
  ])('$name: $expected', ({ command, expected }) => {
    expect(outcome(command)).toBe(expected);
  });

  test('a sheet of somebody else is out of reach', () => {
    const state = play(tavern(), MASTER, {
      type: 'character.assign',
      id: 'hero-sheet',
      ownerId: 'boris',
    });
    const command: Command = { type: 'character.update', id: 'hero-sheet', patch: { level: 9 } };
    expect(outcome(command, ANNA, state)).toBe('forbidden');
  });

  test.each<{ name: string; command: Command }>([
    {
      name: 'locked token',
      command: { type: 'token.update', ids: ['hero'], patch: { locked: true } },
    },
    {
      name: 'frozen scene',
      command: { type: 'scene.update', id: 'tavern', patch: { playersCanMove: false } },
    },
    { name: 'another scene is shown', command: { type: 'scene.activate', id: 'dungeon' } },
  ])('no movement: $name', ({ command }) => {
    const state = play(tavern(), MASTER, command);
    expect(outcome(move('hero'), ANNA, state)).toBe('forbidden');
    expect(outcome(move('hero'), MASTER, state)).toBe('accepted');
  });
});

describe('rules of the table', () => {
  test('hit points of a linked token live on the character', () => {
    const state = play(tavern(), ANNA, {
      type: 'token.update',
      ids: ['hero'],
      patch: { hitPoints: { current: 3, max: 25, temporary: 0 } },
    });
    const hero = state.tokens['hero'];
    expect(state.characters['hero-sheet']?.sheet.hitPoints.current).toBe(3);
    expect(hero && tokenHitPoints(state, hero)?.current).toBe(3);
    const after = play(state, MASTER, { type: 'character.delete', id: 'hero-sheet' });
    expect(after.tokens['hero']).toMatchObject({ characterId: null, hitPoints: { current: 3 } });
  });

  test('deleting the shown scene takes its contents and shows another', () => {
    const state = play(tavern(), MASTER, { type: 'scene.delete', id: 'tavern' });
    expect(activeScene(state)?.id).toBe('dungeon');
    expect(Object.keys(state.tokens)).toEqual(['dungeon-boss']);
  });

  test('raising keeps the order inside the group', () => {
    const { tokens } = play(tavern(), MASTER, {
      type: 'token.raise',
      ids: ['goblin', 'hero'],
      to: 'front',
    });
    const order = Object.values(tokens)
      .sort((a, b) => a.order - b.order)
      .map(({ id }) => id);
    expect(order.slice(-2)).toEqual(['hero', 'goblin']);
  });

  test('the log of rolls does not grow forever', () => {
    const environment = testEnvironment();
    const state = Array.from({ length: 205 }).reduce<ReturnType<typeof tavern>>(
      (current, _, index) => {
        const result = applyCommand(
          current,
          {
            type: 'dice.roll',
            id: `roll-${index}`,
            formula: 'к6',
            label: '',
            mode: 'normal',
            hidden: false,
          },
          ANNA,
          environment,
        );
        return result.accepted ? applyChanges(current, result.changes) : current;
      },
      tavern(),
    );
    expect(Object.keys(state.rolls)).toHaveLength(200);
    expect(state.rolls['roll-204']).toBeDefined();
    expect(state.rolls['roll-0']).toBeUndefined();
  });

  test('an unmentioned field survives an update', () => {
    const command = CommandSchema.parse({
      type: 'token.update',
      ids: ['goblin'],
      patch: { hidden: true, name: undefined },
    });
    expect(play(tavern(), MASTER, command).tokens['goblin']).toMatchObject({
      hidden: true,
      name: 'goblin',
    });
  });
});

describe('changes', () => {
  const commands: readonly Command[] = [
    { type: 'token.delete', ids: ['goblin', 'hero'] },
    { type: 'scene.delete', id: 'tavern' },
    { type: 'token.create', tokens: [newToken('new')] },
    { type: 'fog.reset', sceneId: 'tavern', to: 'revealed' },
    { type: 'character.delete', id: 'hero-sheet' },
    { type: 'token.move', moves: [{ id: 'hero', x: 1, y: 2 }] },
  ];

  test.each(commands.map((command) => ({ command })))(
    '$command.type can be undone and passes validation',
    ({ command }) => {
      const before = tavern();
      const result = applyCommand(before, command, MASTER, testEnvironment());
      if (!result.accepted) throw new Error(result.reason);
      const after = applyChanges(before, result.changes);
      expect(diffStates(before, after).length).toBeGreaterThan(0);
      expect(applyChanges(after, invertChanges(before, result.changes))).toEqual(before);
      expect(applyChanges(before, diffStates(before, after))).toEqual(after);
      result.changes.forEach((change) => ChangeSchema.parse(change));
      expect(GameStateSchema.parse(after)).toEqual(after);
    },
  );

  test('identical states have no difference', () => {
    expect(diffStates(tavern(), tavern())).toEqual([]);
  });
});

test.each([
  { name: 'unknown command', command: { type: 'server.shutdown' } },
  {
    name: 'endless coordinate',
    command: { type: 'token.move', moves: [{ id: 'a', x: 1e9, y: 0 }] },
  },
  { name: 'not a number', command: { type: 'token.move', moves: [{ id: 'a', x: NaN, y: 0 }] } },
  {
    name: 'path instead of an image',
    command: { type: 'token.update', ids: ['a'], patch: { imageId: '../../secret' } },
  },
  {
    name: 'path instead of a map',
    command: {
      type: 'scene.create',
      scene: { id: 's', name: 's', mapId: `${MAP_ID}/..`, width: 1, height: 1 },
    },
  },
])('refuses malformed input: $name', ({ command }) => {
  expect(CommandSchema.safeParse(command).success).toBe(false);
});
