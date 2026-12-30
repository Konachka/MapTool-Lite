import { useEffect, useMemo, useRef } from 'react';
import type { User } from '@shared/game/apply-command';
import { activeBattle, type GameState } from '@shared/game/state';
import { callAttention } from '../settings/attention';

/** Everything that waits for this user right now, each under a key of its own. */
export function waitingFor(state: GameState, user: User): ReadonlySet<string> {
  if (user.role === 'master') {
    const knocking = Object.values(state.players).filter(
      ({ accepted, online }) => !accepted && online,
    );
    return new Set(knocking.map(({ id }) => `door:${id}`));
  }
  const battle = activeBattle(state);
  const token = battle?.turnId ? state.tokens[battle.turnId] : undefined;
  // With the round, because the only fighter able to act gets the turn again and again.
  return battle && token?.ownerId === user.id
    ? new Set([`turn:${battle.round}:${token.id}`])
    : new Set();
}

/** Signals what is new since the last state; what was already there on entering stays silent. */
export function useAttention(state: GameState, user: User, enabled: boolean): void {
  const waiting = useMemo(() => waitingFor(state, user), [state, user]);
  const known = useRef(waiting);
  useEffect(() => {
    const isNew = [...waiting].some((key) => !known.current.has(key));
    known.current = waiting;
    if (isNew && enabled) callAttention();
  }, [waiting, enabled]);
}
