import type { CommandOf } from '@shared/game/commands';
import type { Character, Scene, Token } from '@shared/game/state';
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
    hitPoints: null,
    conditions: [],
    hidden: false,
    locked: false,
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
export const copyToken = (scene: Scene, { order: _order, ...token }: Token): NewToken => ({
  ...token,
  id: crypto.randomUUID(),
  sceneId: scene.id,
  // Two tokens of one character would be two bodies with one life.
  characterId: null,
  ownerId: null,
  x: token.x + scene.grid.size,
  y: token.y + scene.grid.size,
});
