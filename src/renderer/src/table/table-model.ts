import type { User } from '@shared/game/apply-command';
import { sceneFog } from '@shared/game/fog';
import {
  activeScene,
  tokenHitPoints,
  type GameState,
  type Scene,
  type Token,
} from '@shared/game/state';
import type { Translate } from '../App';
import type { SceneModel } from '../view/map-view';

const byOrder = (a: Token, b: Token): number => a.order - b.order;

export const sceneTokens = (state: GameState, scene: Scene): readonly Token[] =>
  Object.values(state.tokens)
    .filter((token) => token.sceneId === scene.id)
    .sort(byOrder);

export function sceneModel(state: GameState, user: User, t: Translate): SceneModel | undefined {
  const scene = activeScene(state);
  if (!scene) return undefined;
  return {
    scene,
    fog: sceneFog(state, scene.id),
    isMaster: user.role === 'master',
    tokens: sceneTokens(state, scene).map((token) => ({
      token,
      hitPoints: tokenHitPoints(state, token),
      conditions: token.conditions.map((condition) => t(`sheet.condition.${condition}`)).join(', '),
    })),
  };
}
