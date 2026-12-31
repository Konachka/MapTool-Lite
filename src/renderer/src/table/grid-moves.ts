import { canMoveToken, type User } from '@shared/game/apply-command';
import type { CommandOf } from '@shared/game/commands';
import type { GameState } from '@shared/game/state';
import { snapTokenCenter } from '@shared/grid';
import { SIZE_CELLS } from '@shared/rules/conditions';

/** Puts those of the tokens that stand off the grid, and may be moved, into the nearest cells. */
export const movesToGrid = (
  state: GameState,
  user: User,
  ids: readonly string[],
): CommandOf<'token.move'>['moves'] =>
  ids.flatMap((id) => {
    const token = state.tokens[id];
    const scene = token && state.scenes[token.sceneId];
    if (!scene || !token.offGrid || !canMoveToken(state, user, token)) return [];
    const { x, y } = snapTokenCenter(scene.grid, token, SIZE_CELLS[token.size]);
    return x === token.x && y === token.y ? [] : [{ id, x, y }];
  });
