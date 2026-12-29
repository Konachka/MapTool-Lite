import { abilityModifier } from '../rules/abilities';
import { deriveStats } from '../rules/character';
import type { Battle, Combatant, GameState, Token } from './state';

/** What is added to the d20 when this token rolls initiative. */
export function initiativeBonus(state: GameState, token: Token): number {
  const character = token.characterId ? state.characters[token.characterId] : undefined;
  if (character) return deriveStats(character.sheet).initiative;
  const creature = token.creatureId ? state.creatures[token.creatureId] : undefined;
  return creature ? abilityModifier(creature.abilities.dex) : 0;
}

/** Whoever has not rolled yet waits at the end; on a tie the more agile one goes first. */
export function inTurnOrder(state: GameState, entries: readonly Combatant[]): readonly Combatant[] {
  const bonus = ({ tokenId }: Combatant): number => {
    const token = state.tokens[tokenId];
    return token ? initiativeBonus(state, token) : 0;
  };
  const rank = ({ initiative }: Combatant): number => initiative ?? -Infinity;
  return entries.toSorted((a, b) =>
    rank(a) === rank(b) ? bonus(b) - bonus(a) : rank(b) - rank(a),
  );
}

const canAct = (state: GameState, { tokenId, initiative }: Combatant): boolean => {
  const token = state.tokens[tokenId];
  if (!token || initiative === null || token.conditions.includes('dead')) return false;
  // Heroes at zero still roll to stay alive; monsters are out of the fight.
  return token.ownerId !== null || token.characterId !== null || token.hitPoints?.current !== 0;
};

/** Everyone from the one after `turnId` round to that one again, with whether a new round began. */
const queueAfter = (
  battle: Battle,
): readonly { readonly entry: Combatant; readonly wraps: boolean }[] => {
  const { entries, turnId } = battle;
  const start = entries.findIndex(({ tokenId }) => tokenId === turnId) + 1;
  return [
    ...entries.slice(start).map((entry) => ({ entry, wraps: false })),
    ...entries.slice(0, start).map((entry) => ({ entry, wraps: true })),
  ];
};

/** Gives the turn to the next one able to act, or returns undefined when nobody is. */
export function nextTurn(state: GameState, battle: Battle): Battle | undefined {
  const next = queueAfter(battle).find(({ entry }) => canAct(state, entry));
  if (!next) return undefined;
  const isBeginning = battle.turnId === null && !battle.round;
  return {
    ...battle,
    turnId: next.entry.tokenId,
    round: battle.round + (isBeginning || next.wraps ? 1 : 0),
  };
}

/** Takes fighters out; the turn of one who leaves passes on. Undefined when nobody is left. */
export function leaveBattle(battle: Battle, ids: readonly string[]): Battle | undefined {
  const isLeaving = ({ tokenId }: Combatant): boolean => ids.includes(tokenId);
  const entries = battle.entries.filter((entry) => !isLeaving(entry));
  if (!entries.length) return undefined;
  if (battle.turnId === null || !ids.includes(battle.turnId)) return { ...battle, entries };
  const heir = queueAfter(battle).find(
    ({ entry }) => !isLeaving(entry) && entry.initiative !== null,
  );
  return {
    ...battle,
    entries,
    turnId: heir?.entry.tokenId ?? null,
    round: battle.round + (heir?.wraps ? 1 : 0),
  };
}
