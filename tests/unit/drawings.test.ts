import { describe, expect, test } from 'vitest';
import { applyCommand } from '@shared/game/apply-command';
import type { Command } from '@shared/game/commands';
import { sceneDrawings, touches } from '@shared/game/drawings';
import { DRAWING_LIMITS, type GameState } from '@shared/game/state';
import { visibleState } from '@shared/game/visibility';
import { ANNA, BORIS, MASTER, play, tavern, testEnvironment } from './game-fixtures';

const line = (id: string, sceneId = 'tavern', y = 100): Command => ({
  type: 'drawing.add',
  drawing: {
    id,
    sceneId,
    color: '#ff0000',
    width: 8,
    points: [
      { x: 100, y },
      { x: 200, y },
    ],
  },
});
const ids = (state: GameState): readonly string[] =>
  sceneDrawings(state, 'tavern').map(({ id }) => id);
const erase = (id: string): Command => ({ type: 'drawing.erase', ids: [id] });

describe('drawing', () => {
  test('a player erases only lines of their own, the Master any', () => {
    const state = play(play(tavern(), ANNA, line('a')), BORIS, line('b'));
    expect(ids(state)).toEqual(['a', 'b']);
    expect(applyCommand(state, erase('b'), ANNA, testEnvironment())).toEqual({
      accepted: false,
      reason: 'forbidden',
    });
    expect(ids(play(state, ANNA, erase('a')))).toEqual(['b']);
    expect(ids(play(state, MASTER, erase('a'), erase('b')))).toEqual([]);
  });

  test('a player cannot draw on a map that is not open, or clear one', () => {
    const outcomes = [line('x', 'dungeon'), { type: 'drawing.clear', sceneId: 'tavern' } as const];
    expect(
      outcomes.map((command) => applyCommand(tavern(), command, ANNA, testEnvironment()).accepted),
    ).toEqual([false, false]);
  });

  test('lines go away with their map', () => {
    const state = play(tavern(), MASTER, line('a'), { type: 'scene.delete', id: 'tavern' });
    expect(state.drawings).toEqual({});
  });

  test('the oldest lines make room for new ones', () => {
    const [example] = sceneDrawings(play(tavern(), MASTER, line('a')), 'tavern');
    if (!example) throw new Error('Nothing was drawn');
    const drawings = Object.fromEntries(
      Array.from({ length: DRAWING_LIMITS.perScene }, (_, order) => [
        `line-${order}`,
        { ...example, id: `line-${order}`, order },
      ]),
    );
    const state = play({ ...tavern(), drawings }, ANNA, line('new'));
    expect(ids(state)).toHaveLength(DRAWING_LIMITS.perScene);
    expect(ids(state)).not.toContain('line-0');
    expect(ids(state).at(-1)).toBe('new');
  });

  test('a line in the fog is not sent to players', () => {
    const state = play(
      tavern(),
      MASTER,
      { type: 'scene.update', id: 'tavern', patch: { fogEnabled: true } },
      line('dark', 'tavern', 100),
      line('lit', 'tavern', 1000),
      {
        type: 'fog.draw',
        id: 'light',
        sceneId: 'tavern',
        shape: {
          kind: 'rectangle',
          operation: 'reveal',
          from: { x: 0, y: 900 },
          to: { x: 500, y: 1100 },
        },
      },
    );
    expect(ids(visibleState(state, ANNA))).toEqual(['lit']);
    expect(ids(visibleState(state, MASTER))).toEqual(['dark', 'lit']);
  });

  test.each([
    { x: 150, y: 110, hit: true },
    { x: 150, y: 120, hit: false },
    { x: 220, y: 100, hit: false },
  ])('the eraser at $x, $y catches the line: $hit', ({ x, y, hit }) => {
    const [drawing] = sceneDrawings(play(tavern(), MASTER, line('a')), 'tavern');
    expect(drawing && touches(drawing, { x, y }, 8)).toBe(hit);
  });
});

describe('the curtain', () => {
  const closed = (): GameState =>
    play(
      tavern(),
      MASTER,
      line('a'),
      { type: 'battle.join', tokenIds: ['goblin'] },
      { type: 'campaign.curtain', closed: true },
    );

  test('leaves players nothing of the map, but their own sheet', () => {
    const seen = visibleState(closed(), ANNA);
    expect(seen).toMatchObject({ scenes: {}, tokens: {}, fog: {}, drawings: {}, battle: {} });
    expect(seen.campaign['campaign']).toMatchObject({ curtain: true, activeSceneId: null });
    expect(Object.keys(seen.characters)).toEqual(['hero-sheet']);
  });

  test('stops players from acting on what they cannot see', () => {
    const commands: readonly Command[] = [
      { type: 'token.move', moves: [{ id: 'hero', x: 0, y: 0 }] },
      line('b'),
      { type: 'campaign.curtain', closed: false },
    ];
    expect(
      commands.map((command) => applyCommand(closed(), command, ANNA, testEnvironment()).accepted),
    ).toEqual([false, false, false]);
  });

  test('stays closed when the Master opens another map, and cannot be undone by accident', () => {
    const moved = play(closed(), MASTER, { type: 'scene.activate', id: 'dungeon' });
    expect(visibleState(moved, ANNA).scenes).toEqual({});
    const command: Command = { type: 'campaign.curtain', closed: true };
    expect(applyCommand(tavern(), command, MASTER, testEnvironment())).toMatchObject({
      undoable: false,
    });
  });
});
