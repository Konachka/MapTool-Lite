import type { Condition } from '../rules/conditions';
import { applyChanges, type Change } from './changes';
import { BATTLE_KEY, type Battle, type GameState } from './state';

type Conditions = readonly Condition[];

const isSame = (a: Conditions, b: Conditions): boolean =>
  a.length === b.length && a.every((condition) => b.includes(condition));

/** What a character suffers from after a command that touched the sheet, a token of it, or both. */
const decide = (before: GameState, after: GameState, characterId: string): Conditions => {
  const known = before.characters[characterId]?.sheet.conditions ?? [];
  const written = after.characters[characterId]?.sheet.conditions ?? [];
  if (!isSame(known, written)) return written;
  const changed = Object.values(after.tokens).find((token) => {
    const old = before.tokens[token.id];
    // A token that has just been linked takes over from the sheet, not the other way round.
    return (
      token.characterId === characterId &&
      old?.characterId === characterId &&
      !isSame(old.conditions, token.conditions)
    );
  });
  return changed?.conditions ?? written;
};

const withoutLifted = (battle: Battle, tokens: GameState['tokens']): Battle => ({
  ...battle,
  entries: battle.entries.map((entry) => ({
    ...entry,
    effects: entry.effects.filter(({ condition }) =>
      tokens[entry.tokenId]?.conditions.includes(condition),
    ),
  })),
});

/**
 * Conditions are written both on a token and on the sheet it is linked to, and must be the same.
 * Adds to the changes of a command whatever is missing for that, and stops the countdown of
 * conditions that are gone.
 */
export function shareConditions(before: GameState, changes: readonly Change[]): readonly Change[] {
  if (!changes.some(({ table }) => table === 'tokens' || table === 'characters')) return changes;
  const after = applyChanges(before, changes);
  const touched = new Set(
    changes.flatMap(({ table, id }) => {
      if (table === 'characters') return [id];
      const linked = table === 'tokens' ? after.tokens[id]?.characterId : null;
      return linked ? [linked] : [];
    }),
  );
  const shared = [...touched].flatMap((characterId): readonly Change[] => {
    const character = after.characters[characterId];
    if (!character) return [];
    const conditions = [...decide(before, after, characterId)];
    const sheet = { ...character.sheet, conditions };
    const outdated = Object.values(after.tokens).filter(
      (token) => token.characterId === characterId && !isSame(token.conditions, conditions),
    );
    return [
      ...(isSame(character.sheet.conditions, conditions)
        ? []
        : [{ table: 'characters', id: characterId, value: { ...character, sheet } } as const]),
      ...outdated.map(
        (token) => ({ table: 'tokens', id: token.id, value: { ...token, conditions } }) as const,
      ),
    ];
  });
  const complete = [...changes, ...shared];
  const settled = applyChanges(after, shared);
  const battle = settled.battle[BATTLE_KEY];
  if (!battle) return complete;
  const cleaned = withoutLifted(battle, settled.tokens);
  const isCleaner = cleaned.entries.some(
    ({ effects }, index) => effects.length !== battle.entries[index]?.effects.length,
  );
  return isCleaner ? [...complete, { table: 'battle', id: BATTLE_KEY, value: cleaned }] : complete;
}
