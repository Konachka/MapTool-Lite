import type { User } from './apply-command';
import { sceneDrawings } from './drawings';
import { isRevealed, sceneFog } from './fog';
import {
  activeBattle,
  activeScene,
  BATTLE_KEY,
  CAMPAIGN_KEY,
  tokenHitPoints,
  type Battle,
  type GameState,
  type Token,
} from './state';

const keepWhere = <TValue>(
  table: Readonly<Record<string, TValue>>,
  test: (value: TValue) => boolean,
): Readonly<Record<string, TValue>> =>
  Object.fromEntries(Object.entries(table).filter(([, value]) => test(value)));

/** The order of turns must not give away that somebody is hiding. */
const visibleBattle = (battle: Battle, seen: Readonly<Record<string, Token>>): Battle => ({
  ...battle,
  turnId: battle.turnId !== null && seen[battle.turnId] ? battle.turnId : null,
  entries: battle.entries.filter(({ tokenId }) => seen[tokenId]),
});

/**
 * The part of the game that one user is allowed to know. Runs on the host before anything is sent,
 * so whatever is left out here never reaches the player's computer.
 */
export function visibleState(state: GameState, user: User): GameState {
  if (user.role === 'master') return state;
  const campaign = state.campaign[CAMPAIGN_KEY];
  const isCurtainClosed = campaign?.curtain === true;
  const scene = isCurtainClosed ? undefined : activeScene(state);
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
          // How hurt anyone else is, is for the Master to tell.
          hitPoints: isOwn ? tokenHitPoints(state, token) : null,
          creatureId: null,
          characterId: isOwn ? token.characterId : null,
        },
      ];
    });

  const seen: Readonly<Record<string, Token>> = Object.fromEntries(tokens);
  const battle = scene && activeBattle(state);
  const drawings = scene
    ? sceneDrawings(state, scene.id).filter(
        ({ authorId, points }) =>
          !scene.fogEnabled ||
          authorId === user.id ||
          points.some((point) => isRevealed(fog, point)),
      )
    : [];

  return {
    campaign:
      campaign && isCurtainClosed
        ? { [CAMPAIGN_KEY]: { ...campaign, activeSceneId: null } }
        : state.campaign,
    scenes: scene ? { [scene.id]: scene } : {},
    tokens: seen,
    fog: Object.fromEntries(fog.map((stroke) => [stroke.id, stroke])),
    drawings: Object.fromEntries(drawings.map((drawing) => [drawing.id, drawing])),
    characters: keepWhere(state.characters, ({ ownerId }) => ownerId === user.id),
    creatures: {},
    battle: battle ? { [BATTLE_KEY]: visibleBattle(battle, seen) } : {},
    players: keepWhere(state.players, ({ id, accepted }) => accepted || id === user.id),
    rolls: keepWhere(state.rolls, ({ hidden }) => !hidden),
  };
}
