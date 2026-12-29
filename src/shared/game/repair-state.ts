import { CAMPAIGN_KEY, type Entity, type GameState } from './state';

const keep = <TEntity extends { readonly id: string }>(
  table: Readonly<Record<string, TEntity>>,
  test: (entity: TEntity) => boolean,
): Readonly<Record<string, TEntity>> =>
  Object.fromEntries(
    Object.entries(table).filter(([key, entity]) => key === entity.id && test(entity)),
  );

/**
 * Every field of a state from a file may be valid while its parts do not fit together. Drops what
 * hangs in the air, so that the rest of the application may rely on references being real.
 */
export function repairState(state: GameState, fallback: Entity<'campaign'>): GameState {
  const campaign = state.campaign[CAMPAIGN_KEY] ?? fallback;
  const scenes = keep(state.scenes, () => true);
  const players = keep(state.players, () => true);
  const isPlayer = (id: string | null): boolean => id !== null && Boolean(players[id]);
  const characters = Object.fromEntries(
    Object.entries(keep(state.characters, () => true)).map(([key, character]) => [
      key,
      { ...character, ownerId: isPlayer(character.ownerId) ? character.ownerId : null },
    ]),
  );
  const tokens = Object.fromEntries(
    Object.entries(keep(state.tokens, ({ sceneId }) => Boolean(scenes[sceneId]))).map(
      ([key, token]) => [
        key,
        {
          ...token,
          ownerId: isPlayer(token.ownerId) ? token.ownerId : null,
          characterId:
            token.characterId !== null && characters[token.characterId] ? token.characterId : null,
        },
      ],
    ),
  );
  const { activeSceneId } = campaign;
  const isActiveReal = activeSceneId !== null && Boolean(scenes[activeSceneId]);
  return {
    campaign: {
      [CAMPAIGN_KEY]: {
        ...campaign,
        id: fallback.id,
        activeSceneId: isActiveReal ? activeSceneId : (Object.keys(scenes)[0] ?? null),
      },
    },
    scenes,
    tokens,
    fog: keep(state.fog, ({ sceneId }) => Boolean(scenes[sceneId])),
    characters,
    players,
    rolls: keep(state.rolls, () => true),
  };
}
