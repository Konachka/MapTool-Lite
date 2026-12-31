import type { CommandOf } from '@shared/game/commands';
import type { Character, Creature, GameState, Scene, Token } from '@shared/game/state';
import type { Point } from '@shared/geometry';
import { snapTokenCenter } from '@shared/grid';
import { SIZE_CELLS } from '@shared/rules/conditions';

export type NewToken = CommandOf<'token.create'>['tokens'][number];

export const DEFAULT_FRAME_COLOR = '#d9a441';

export const newToken = (scene: Scene, at: Point, fields: Partial<Token> = {}): NewToken => {
  const size = fields.size ?? 'medium';
  return {
    imageId: null,
    shape: 'circle',
    frameColor: DEFAULT_FRAME_COLOR,
    rotation: 0,
    ownerId: null,
    characterId: null,
    creatureId: null,
    hitPoints: null,
    conditions: [],
    hidden: false,
    locked: false,
    offGrid: false,
    flying: false,
    notes: '',
    name: '',
    ...fields,
    size,
    ...snapTokenCenter(scene.grid, at, SIZE_CELLS[size]),
    id: crypto.randomUUID(),
    sceneId: scene.id,
  };
};

export const characterToken = (scene: Scene, at: Point, character: Character): NewToken =>
  newToken(scene, at, {
    name: character.sheet.name,
    imageId: character.portraitId,
    characterId: character.id,
    ownerId: character.ownerId,
  });

/** One cell down and to the right, so that a copy does not hide the original. */
export const copyToken = (scene: Scene, token: Token): NewToken => ({
  ...token,
  id: crypto.randomUUID(),
  sceneId: scene.id,
  // Two tokens of one character would be two bodies with one life.
  characterId: null,
  ownerId: null,
  x: token.x + scene.grid.size,
  y: token.y + scene.grid.size,
});

const SEARCHED_CELLS = 12;

/** Places around a point where nobody stands yet, the nearest first. */
function freePlaces(
  state: GameState,
  scene: Scene,
  at: Point,
  size: Creature['size'],
  count: number,
): readonly Point[] {
  const cell = scene.grid.size;
  const side = Math.max(1, SIZE_CELLS[size]);
  const taken = Object.values(state.tokens).filter(({ sceneId }) => sceneId === scene.id);
  const isFree = ({ x, y }: Point): boolean =>
    taken.every((token) => {
      const reach = ((side + Math.max(1, SIZE_CELLS[token.size])) / 2) * cell;
      // Half a pixel forgives rounding; tokens that merely touch do not overlap.
      return Math.max(Math.abs(token.x - x), Math.abs(token.y - y)) >= reach - 0.5;
    });
  const reach = Array.from(
    { length: 2 * SEARCHED_CELLS + 1 },
    (_, index) => index - SEARCHED_CELLS,
  );
  const places = reach
    .flatMap((row) => reach.map((column) => ({ row, column })))
    .toSorted((a, b) => Math.hypot(a.row, a.column) - Math.hypot(b.row, b.column))
    .map(({ row, column }) =>
      snapTokenCenter(
        scene.grid,
        { x: at.x + column * side * cell, y: at.y + row * side * cell },
        SIZE_CELLS[size],
      ),
    );
  const free = places
    .filter(({ x, y }) => x > 0 && y > 0 && x < scene.width && y < scene.height)
    .filter(isFree);
  // On a map without room they share a cell rather than fail to appear.
  return Array.from({ length: count }, (_, index) => free[index] ?? at);
}

/** Monsters near a point, numbered on from those of the same kind already there. */
export function creatureTokens(
  state: GameState,
  scene: Scene,
  at: Point,
  creature: Creature,
  { count, hidden }: { readonly count: number; readonly hidden: boolean },
): readonly NewToken[] {
  const { imageId, shape, frameColor, size, hitPoints } = creature;
  const present = Object.values(state.tokens).filter(
    ({ sceneId, creatureId }) => sceneId === scene.id && creatureId === creature.id,
  ).length;
  const isAlone = count === 1 && !present;
  return freePlaces(state, scene, at, size, count).map((place, index) =>
    newToken(scene, place, {
      name: isAlone ? creature.name : `${creature.name} ${present + index + 1}`,
      imageId,
      shape,
      frameColor,
      size,
      hidden,
      creatureId: creature.id,
      hitPoints: { current: hitPoints, max: hitPoints, temporary: 0 },
    }),
  );
}
