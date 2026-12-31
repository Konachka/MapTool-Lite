import { DEFAULT_GRID } from '@shared/grid';
import { applyCommand, type Environment, type User } from '@shared/game/apply-command';
import { applyChanges } from '@shared/game/changes';
import type { Command, CommandOf } from '@shared/game/commands';
import { createGameState, type GameState, type Token } from '@shared/game/state';
import { EMPTY_SHEET } from '@shared/rules/character';

export const MASTER: User = { id: 'master', name: 'Мастер', role: 'master' };
export const ANNA: User = { id: 'anna', name: 'Анна', role: 'player' };
export const BORIS: User = { id: 'boris', name: 'Борис', role: 'player' };
export const MAP_ID = 'a'.repeat(64);

export const testEnvironment = (): Environment => {
  let clock = 0;
  return {
    now: () => (clock += 1),
    random: (sides) => sides,
    newId: () => `generated-${(clock += 1)}`,
  };
};

type NewToken = CommandOf<'token.create'>['tokens'][number];
export const newToken = (id: string, fields: Partial<Token> = {}): NewToken => ({
  id,
  sceneId: 'tavern',
  name: id,
  imageId: null,
  shape: 'circle',
  frameColor: '#d9a441',
  x: 500,
  y: 500,
  size: 'medium',
  rotation: 0,
  ownerId: null,
  characterId: null,
  creatureId: null,
  hitPoints: { current: 7, max: 7, temporary: 0 },
  conditions: [],
  hidden: false,
  locked: false,
  offGrid: false,
  flying: false,
  notes: 'секрет',
  ...fields,
});

export const newScene = (id: string): CommandOf<'scene.create'>['scene'] => ({
  id,
  name: id,
  mapId: MAP_ID,
  width: 4000,
  height: 3000,
  grid: DEFAULT_GRID,
  fogEnabled: false,
  playersCanMove: true,
});

/** Runs commands that the test expects to succeed. */
export const play = (state: GameState, user: User, ...commands: readonly Command[]): GameState =>
  commands.reduce((current, command) => {
    const outcome = applyCommand(current, command, user, testEnvironment());
    if (!outcome.accepted) throw new Error(`${command.type} was rejected: ${outcome.reason}`);
    return applyChanges(current, outcome.changes);
  }, state);

const withPlayers = (state: GameState): GameState => ({
  ...state,
  players: Object.fromEntries(
    [ANNA, BORIS].map(({ id, name }) => [
      id,
      { id, name, color: '#446688', accepted: true, online: true, loadedSceneId: null },
    ]),
  ),
});

/** A tavern with Anna's linked hero, Boris's hero, a goblin and an assassin nobody sees. */
export const tavern = (): GameState =>
  play(
    withPlayers(createGameState('campaign-1', 'Затерянные рудники')),
    MASTER,
    { type: 'scene.create', scene: newScene('dungeon') },
    { type: 'scene.create', scene: newScene('tavern') },
    {
      type: 'character.create',
      character: {
        id: 'hero-sheet',
        ownerId: 'anna',
        portraitId: null,
        sheet: { ...EMPTY_SHEET, name: 'Ива', hitPoints: { current: 20, max: 25, temporary: 0 } },
      },
    },
    {
      type: 'token.create',
      tokens: [
        newToken('hero', { ownerId: 'anna', characterId: 'hero-sheet', hitPoints: null }),
        newToken('friend', { ownerId: 'boris', x: 700 }),
        newToken('goblin', { x: 900 }),
        newToken('assassin', { hidden: true }),
        newToken('dungeon-boss', { sceneId: 'dungeon' }),
      ],
    },
  );
