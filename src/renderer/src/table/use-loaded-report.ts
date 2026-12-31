import { useEffect } from 'react';
import type { User } from '@shared/game/apply-command';
import { activeScene, type GameState } from '@shared/game/state';
import type { GameClient } from '../game/game-client';

/** Tells the host which map this player can already see. */
export function useLoadedReport(
  client: GameClient,
  state: GameState,
  user: User,
  loadedId: string | undefined,
): void {
  const actual = loadedId !== undefined && loadedId === activeScene(state)?.id ? loadedId : null;
  // Compared with what the host knows: after a broken connection it has forgotten.
  const known = state.players[user.id]?.loadedSceneId;
  useEffect(() => {
    if (known !== undefined && known !== actual) client.send({ type: 'loaded', sceneId: actual });
  }, [client, known, actual]);
}
