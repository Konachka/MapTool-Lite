import { describe, expect, test } from 'vitest';
import { angleTo, areaOutline, coveredCells, type AreaFigure } from '@shared/game/areas';
import { applyCommand } from '@shared/game/apply-command';
import type { Command } from '@shared/game/commands';
import type { GameState } from '@shared/game/state';
import { visibleState } from '@shared/game/visibility';
import { DEFAULT_GRID } from '@shared/grid';
import { ANNA, BORIS, MASTER, play, tavern, testEnvironment } from './game-fixtures';

const figure = (patch: Partial<AreaFigure>): AreaFigure => ({
  shape: 'circle',
  x: 1000,
  y: 1000,
  angle: 0,
  length: 20,
  width: 5,
  ...patch,
});

describe('cells of an area', () => {
  // The sizes are those of the Dungeon Master's Guide for a point where the grid lines cross.
  test.each([
    { name: 'a circle of 10 feet', area: figure({ length: 10 }), cells: 12 },
    { name: 'a fireball', area: figure({ length: 20 }), cells: 52 },
    {
      name: 'a cube of 15 feet',
      area: figure({ shape: 'cube', length: 15, x: 1050, y: 1050 }),
      cells: 9,
    },
    { name: 'a line to the right', area: figure({ shape: 'line', length: 30, y: 1050 }), cells: 6 },
    {
      name: 'a line down',
      area: figure({ shape: 'line', length: 30, x: 1050, angle: 90 }),
      cells: 6,
    },
    { name: 'a line between two rows', area: figure({ shape: 'line', length: 30 }), cells: 6 },
    { name: 'a wide line', area: figure({ shape: 'line', length: 30, width: 10 }), cells: 12 },
  ])('$name covers $cells', ({ area, cells }) => {
    expect(coveredCells(area, DEFAULT_GRID)).toHaveLength(cells);
  });

  test('a cone widens away from its point', () => {
    const cone = coveredCells(figure({ shape: 'cone', length: 15, y: 1050 }), DEFAULT_GRID);
    const column = (x: number): number => cone.filter((cell) => cell.x === x).length;
    expect([column(950), column(1050), column(1150), column(1250)]).toEqual([0, 1, 1, 3]);
  });

  test('a cube ignores the direction, a line follows it', () => {
    const turned = (shape: 'cube' | 'line') =>
      areaOutline(figure({ shape, angle: 90, length: 10, width: 10 }), DEFAULT_GRID).map(
        ({ x, y }) => [Math.round(x), Math.round(y)],
      );
    expect(turned('cube')[0]).toEqual([900, 900]);
    expect(turned('line')[1]).toEqual([1100, 1200]);
  });
});

test.each([
  { to: { x: 1, y: 0 }, angle: 0 },
  { to: { x: 0, y: 1 }, angle: 90 },
  { to: { x: 0, y: -1 }, angle: 270 },
])('the angle to $to is $angle', ({ to, angle }) => {
  expect(angleTo({ x: 0, y: 0 }, to)).toBeCloseTo(angle);
});

const add = (id: string, x = 200): Command => ({
  type: 'area.add',
  area: { ...figure({ length: 5, x, y: 200 }), id, sceneId: 'tavern', color: '#ff0000' },
});
const outcome = (state: GameState, command: Command, user: typeof ANNA): string => {
  const result = applyCommand(state, command, user, testEnvironment());
  return result.accepted ? 'accepted' : result.reason;
};

describe('areas on the map', () => {
  test('a player changes only their own, the Master any', () => {
    const state = play(play(tavern(), ANNA, add('hers')), MASTER, add('his'));
    const move = (id: string): Command => ({ type: 'area.move', id, x: 5, y: 6, angle: 90 });
    expect(outcome(state, move('hers'), ANNA)).toBe('accepted');
    expect(outcome(state, move('hers'), BORIS)).toBe('forbidden');
    expect(outcome(state, move('hers'), MASTER)).toBe('accepted');
    expect(outcome(state, { type: 'area.remove', ids: ['hers', 'his'] }, ANNA)).toBe('forbidden');
    expect(play(state, MASTER, { type: 'area.remove', ids: ['hers', 'his'] }).areas).toEqual({});
  });

  test('one in the dark is known only to its author and the Master', () => {
    const dark = play(tavern(), MASTER, {
      type: 'scene.update',
      id: 'tavern',
      patch: { fogEnabled: true },
    });
    const state = play(play(dark, ANNA, add('hers')), MASTER, add('his'));
    expect(Object.keys(visibleState(state, ANNA).areas)).toEqual(['hers']);
    expect(Object.keys(visibleState(state, BORIS).areas)).toEqual([]);
    const lit = play(state, MASTER, {
      type: 'fog.draw',
      id: 'light',
      sceneId: 'tavern',
      shape: {
        kind: 'rectangle',
        operation: 'reveal',
        from: { x: 0, y: 0 },
        to: { x: 400, y: 400 },
      },
    });
    expect(Object.keys(visibleState(lit, BORIS).areas)).toEqual(['hers', 'his']);
  });

  test('they go together with their map', () => {
    const state = play(tavern(), MASTER, add('his'));
    expect(play(state, MASTER, { type: 'scene.delete', id: 'tavern' }).areas).toEqual({});
  });
});

describe('pictures to show', () => {
  const picture = (id: string): Command => ({
    type: 'handout.add',
    handout: { id, name: `Тайна ${id}`, imageId: 'a'.repeat(64) },
  });
  const show = (id: string, ...to: string[]): Command => ({ type: 'handout.show', id, to });
  const both = (): GameState => play(tavern(), MASTER, picture('map'), picture('letter'));
  const seen = (state: GameState, user: typeof ANNA): readonly string[] =>
    Object.keys(visibleState(state, user).handouts);

  test('only those it is shown to know of it, and not its title', () => {
    const state = play(both(), MASTER, show('letter', 'anna'));
    expect(seen(state, ANNA)).toEqual(['letter']);
    expect(visibleState(state, ANNA).handouts['letter']).toMatchObject({
      name: '',
      shownTo: ['anna'],
    });
    expect(seen(state, BORIS)).toEqual([]);
  });

  test('a new one replaces the old on the same screens only', () => {
    const state = play(both(), MASTER, show('letter', 'anna', 'boris'), show('map', 'anna'));
    expect([seen(state, ANNA), seen(state, BORIS)]).toEqual([['map'], ['letter']]);
    expect(seen(play(state, MASTER, show('map')), ANNA)).toEqual([]);
  });

  test('players can neither add nor show', () => {
    expect(outcome(both(), show('map', 'anna'), ANNA)).toBe('forbidden');
    expect(outcome(both(), picture('mine'), ANNA)).toBe('forbidden');
  });
});
