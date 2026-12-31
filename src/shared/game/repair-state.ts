import type { Condition } from '../rules/conditions';
import { BATTLE_KEY, CAMPAIGN_KEY, type Battle, type Entity, type GameState } from './state';

const keep = <TEntity extends { readonly id: string }>(
  table: Readonly<Record<string, TEntity>>,
  test: (entity: TEntity) => boolean,
): Readonly<Record<string, TEntity>> =>
  Object.fromEntries(
    Object.entries(table).filter(([key, entity]) => key === entity.id && test(entity)),
  );

function repairBattle(
  battle: Battle | undefined,
  tokens: GameState['tokens'],
): GameState['battle'] {
  const entries = battle?.entries.filter(
    ({ tokenId }) => tokens[tokenId]?.sceneId === battle.sceneId,
  );
  if (!battle || !entries?.length) return {};
  const isTurnReal = entries.some(({ tokenId }) => tokenId === battle.turnId);
  return { [BATTLE_KEY]: { ...battle, entries, turnId: isTurnReal ? battle.turnId : null } };
}

/**
 * Every field of a state from a file may be valid while its parts do not fit together. Drops what
 * hangs in the air, so that the rest of the application may rely on references being real.
 */
export function repairState(state: GameState, fallback: Entity<'campaign'>): GameState {
  const campaign = state.campaign[CAMPAIGN_KEY] ?? fallback;
  const scenes = keep(state.scenes, () => true);
  const players = keep(state.players, () => true);
  const isPlayer = (id: string | null): boolean => id !== null && Boolean(players[id]);
  const linkedConditions = (id: string): readonly Condition[] => [
    ...new Set([
      ...(state.characters[id]?.sheet.conditions ?? []),
      ...Object.values(state.tokens).flatMap((token) =>
        token.characterId === id ? token.conditions : [],
      ),
    ]),
  ];
  // Up to version 0.10 a sheet and its token had conditions of their own; both sets are kept.
  const characters = Object.fromEntries(
    Object.entries(keep(state.characters, () => true)).map(([key, character]) => [
      key,
      {
        ...character,
        ownerId: isPlayer(character.ownerId) ? character.ownerId : null,
        sheet: { ...character.sheet, conditions: [...linkedConditions(key)] },
      },
    ]),
  );
  const creatures = keep(state.creatures, () => true);
  const tokens = Object.fromEntries(
    Object.entries(keep(state.tokens, ({ sceneId }) => Boolean(scenes[sceneId]))).map(
      ([key, token]) => [
        key,
        {
          ...token,
          conditions:
            token.characterId !== null && characters[token.characterId]
              ? [...linkedConditions(token.characterId)]
              : token.conditions,
          ownerId: isPlayer(token.ownerId) ? token.ownerId : null,
          characterId:
            token.characterId !== null && characters[token.characterId] ? token.characterId : null,
          creatureId:
            token.creatureId !== null && creatures[token.creatureId] ? token.creatureId : null,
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
    drawings: keep(state.drawings, ({ sceneId }) => Boolean(scenes[sceneId])),
    areas: keep(state.areas, ({ sceneId }) => Boolean(scenes[sceneId])),
    // Nobody is looking at a picture in a game that has just been opened.
    handouts: Object.fromEntries(
      Object.entries(keep(state.handouts, () => true)).map(([key, handout]) => [
        key,
        { ...handout, shownTo: [] },
      ]),
    ),
    characters,
    creatures,
    battle: repairBattle(state.battle[BATTLE_KEY], tokens),
    players,
    rolls: keep(state.rolls, () => true),
  };
}
