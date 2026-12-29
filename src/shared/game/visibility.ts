import type { User } from './apply-command';
import { isRevealed, sceneFog } from './fog';
import { activeScene, tokenHitPoints, type GameState, type Token } from './state';

const keepWhere = <TValue>(
  table: Readonly<Record<string, TValue>>,
  test: (value: TValue) => boolean,
): Readonly<Record<string, TValue>> =>
  Object.fromEntries(Object.entries(table).filter(([, value]) => test(value)));

/**
 * The part of the game that one user is allowed to know. Runs on the host before anything is sent,
 * so whatever is left out here never reaches the player's computer.
 */
export function visibleState(state: GameState, user: User): GameState {
  if (user.role === 'master') return state;
  const scene = activeScene(state);
  const fog = scene ? sceneFog(state, scene.id) : [];

  const isTokenVisible = (token: Token): boolean =>
    token.sceneId === scene?.id &&
    !token.hidden &&
    (!scene.fogEnabled || token.ownerId === user.id || isRevealed(fog, token));

  const tokens = Object.values(state.tokens)
    .filter(isTokenVisible)
    .map((token): readonly [string, Token] => {
      const isOwn = token.ownerId === user.id;
      return [
        token.id,
        {
          ...token,
          notes: '',
          // How hurt a monster is, is for the Master to tell; the party sees each other's.
          hitPoints: token.ownerId ? tokenHitPoints(state, token) : null,
          characterId: isOwn ? token.characterId : null,
        },
      ];
    });

  return {
    campaign: state.campaign,
    scenes: scene ? { [scene.id]: scene } : {},
    tokens: Object.fromEntries(tokens),
    fog: Object.fromEntries(fog.map((stroke) => [stroke.id, stroke])),
    characters: keepWhere(state.characters, ({ ownerId }) => ownerId === user.id),
    players: keepWhere(state.players, ({ id, accepted }) => accepted || id === user.id),
    rolls: keepWhere(state.rolls, ({ hidden }) => !hidden),
  };
}
