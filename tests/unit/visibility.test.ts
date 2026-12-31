import { describe, expect, test } from 'vitest';
import { isAreaRevealed, isRevealed, sceneFog } from '@shared/game/fog';
import { UNKNOWN_PLACE, type FogShape, type GameState } from '@shared/game/state';
import { visibleState } from '@shared/game/visibility';
import { ANNA, BORIS, MASTER, play, tavern } from './game-fixtures';

const brush = (operation: 'reveal' | 'hide', ...points: readonly [number, number][]): FogShape => ({
  kind: 'brush',
  operation,
  radius: 100,
  points: points.map(([x, y]) => ({ x, y })),
});
const drawFog = (state: GameState, ...shapes: readonly FogShape[]): GameState =>
  play(
    state,
    MASTER,
    { type: 'scene.update', id: 'tavern', patch: { fogEnabled: true } },
    ...shapes.map((shape, index) => ({
      type: 'fog.draw' as const,
      id: `fog-${index}`,
      sceneId: 'tavern',
      shape,
    })),
  );

describe('what reaches a player', () => {
  const seen = visibleState(tavern(), ANNA);

  test('the Master sees everything', () => {
    const state = tavern();
    expect(visibleState(state, MASTER)).toBe(state);
  });

  test('hidden tokens, other scenes and notes stay on the host', () => {
    expect(Object.keys(seen.tokens).sort()).toEqual(['friend', 'goblin', 'hero']);
    expect(Object.keys(seen.scenes)).toEqual(['tavern']);
    const sent = JSON.stringify(seen);
    ['assassin', 'dungeon', 'секрет'].forEach((secret) => {
      expect(sent).not.toContain(secret);
    });
  });

  test('hit points of their own tokens only', () => {
    expect(seen.tokens['hero']?.hitPoints?.current).toBe(20);
    expect(seen.tokens['friend']?.hitPoints).toBeNull();
    expect(seen.tokens['goblin']?.hitPoints).toBeNull();
  });

  test('sheets belong to their owners', () => {
    expect(Object.keys(seen.characters)).toEqual(['hero-sheet']);
    const other = visibleState(tavern(), BORIS);
    expect(other.characters).toEqual({});
    expect(other.tokens['hero']).toMatchObject({ characterId: null, hitPoints: null });
  });

  test('secret rolls and newcomers at the door are not announced', () => {
    const rolled = play(tavern(), MASTER, {
      type: 'dice.roll',
      id: 'secret-roll',
      formula: 'к20',
      label: '',
      mode: 'normal',
      hidden: true,
    });
    const state: GameState = {
      ...rolled,
      players: {
        ...rolled.players,
        boris: {
          id: 'boris',
          name: 'Борис',
          color: '#446688',
          accepted: false,
          online: true,
          loadedSceneId: null,
        },
      },
    };
    expect(visibleState(state, ANNA).rolls).toEqual({});
    expect(Object.keys(visibleState(state, ANNA).players)).toEqual(['anna']);
    expect(Object.keys(visibleState(state, BORIS).players).sort()).toEqual(['anna', 'boris']);
  });

  test('fog hides tokens except their owner’s', () => {
    const covered = drawFog(tavern());
    expect(Object.keys(visibleState(covered, ANNA).tokens)).toEqual(['hero']);
    const opened = drawFog(tavern(), brush('reveal', [900, 500]));
    expect(Object.keys(visibleState(opened, ANNA).tokens).sort()).toEqual(['goblin', 'hero']);
  });
});

describe('fog', () => {
  const revealed = (shapes: readonly FogShape[], x: number, y: number): boolean =>
    isRevealed(sceneFog(drawFog(tavern(), ...shapes), 'tavern'), { x, y });

  test.each([
    { name: 'untouched', shapes: [], expected: false },
    { name: 'on the stroke', shapes: [brush('reveal', [0, 0], [1000, 0])], expected: true },
    {
      name: 'covered again later',
      shapes: [brush('reveal', [500, 0]), brush('hide', [500, 0])],
      expected: false,
    },
    {
      name: 'opened again after that',
      shapes: [brush('reveal', [500, 0]), brush('hide', [500, 0]), brush('reveal', [500, 0])],
      expected: true,
    },
    {
      name: 'inside a rectangle drawn backwards',
      shapes: [
        {
          kind: 'rectangle',
          operation: 'reveal',
          from: { x: 600, y: 100 },
          to: { x: 400, y: -100 },
        },
      ],
      expected: true,
    },
  ] as const)('$name: $expected', ({ shapes, expected }) => {
    expect(revealed(shapes, 500, 50)).toBe(expected);
  });

  test('only pieces of the map with an opening may be sent', () => {
    const strokes = sceneFog(drawFog(tavern(), brush('reveal', [3000, 2500])), 'tavern');
    const area = (
      left: number,
      top: number,
      side: number,
    ): Parameters<typeof isAreaRevealed>[1] => ({
      left,
      top,
      right: left + side,
      bottom: top + side,
    });
    expect(isAreaRevealed(strokes, area(0, 0, 512))).toBe(false);
    expect(isAreaRevealed(strokes, area(2900, 2400, 512))).toBe(true);
    // The opening is far smaller than the area, as with the overview of a whole map.
    expect(isAreaRevealed(strokes, area(0, 0, 16384))).toBe(true);
    const closed = sceneFog(
      drawFog(tavern(), brush('reveal', [3000, 2500]), brush('hide', [3000, 2500])),
      'tavern',
    );
    expect(isAreaRevealed(closed, area(2900, 2400, 200))).toBe(false);
  });
});

describe('invisibility', () => {
  const vanish = (state: GameState, id: string): GameState =>
    play(state, MASTER, {
      type: 'token.update',
      ids: [id],
      patch: { conditions: ['invisible'] },
    });

  test('a hero is seen only by the owner and the Master', () => {
    const state = vanish(tavern(), 'hero');
    expect(visibleState(state, ANNA).tokens['hero']).toMatchObject({ x: 500, sceneId: 'tavern' });
    expect(visibleState(state, MASTER).tokens['hero']).toMatchObject({ x: 500 });
    expect(visibleState(state, BORIS).tokens['hero']).toBeUndefined();
  });

  test('a monster is seen by the Master alone, and is missing from the order of turns', () => {
    const state = vanish(
      play(tavern(), MASTER, { type: 'battle.join', tokenIds: ['goblin', 'friend'] }),
      'goblin',
    );
    const seen = visibleState(state, ANNA);
    expect(JSON.stringify([seen.tokens, seen.battle])).not.toContain('goblin');
    expect(visibleState(state, MASTER).tokens['goblin']).toBeDefined();
  });

  test('in a battle others keep the turn of an invisible hero, but not the place', () => {
    const state = vanish(
      play(
        tavern(),
        MASTER,
        { type: 'battle.join', tokenIds: ['hero', 'goblin'] },
        { type: 'battle.turn', tokenId: 'hero' },
      ),
      'hero',
    );
    const seen = visibleState(state, BORIS);
    expect(seen.battle['battle']?.turnId).toBe('hero');
    expect(seen.tokens['hero']).toMatchObject({ name: 'hero', sceneId: UNKNOWN_PLACE, x: 0, y: 0 });
  });
});
