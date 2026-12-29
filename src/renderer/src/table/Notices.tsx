import { useEffect, useState, type ReactElement } from 'react';
import type { Failure } from '@shared/game/protocol';
import type { GameState, Roll } from '@shared/game/state';
import type { Language } from '@shared/i18n';
import type { Translate } from '../App';
import type { GameClient } from '../game/game-client';
import { RollLine } from './JournalPanel';

const FAILURE_FOR_MS = 5000;
const ROLL_FOR_MS = 8000;
const MOST_ROLLS = 4;

/** Someone knocks: must not be missed even with every panel closed. */
export function DoorNotices({
  t,
  client,
  state,
}: {
  readonly t: Translate;
  readonly client: GameClient;
  readonly state: GameState;
}): ReactElement {
  const waiting = Object.values(state.players).filter(({ accepted, online }) => !accepted && online);
  return (
    <>
      {waiting.map(({ id, name }) => (
        <div key={id} className="notice-card" role="alert">
          <span>{t('players.knocks', { name })}</span>
          <button
            type="button"
            className="primary"
            onClick={() => {
              client.run({ type: 'player.accept', id });
            }}
          >
            {t('players.accept')}
          </button>
          <button
            type="button"
            onClick={() => {
              client.run({ type: 'player.remove', id });
            }}
          >
            {t('players.reject')}
          </button>
        </div>
      ))}
    </>
  );
}

export function FailureNotice({
  t,
  client,
}: {
  readonly t: Translate;
  readonly client: GameClient;
}): ReactElement | null {
  const [failure, setFailure] = useState<Failure>();
  useEffect(() => {
    let timer: number | undefined;
    const unsubscribe = client.on('failure', (reason) => {
      setFailure(reason);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setFailure(undefined);
      }, FAILURE_FOR_MS);
    });
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, [client]);
  return failure ? (
    <div className="notice-card" role="status">
      {t(`failure.${failure}`)}
    </div>
  ) : null;
}

/** The latest rolls, shown once their dice have come to rest. */
export function RollNotices({
  t,
  language,
  settled,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly settled: readonly Roll[];
}): ReactElement {
  return (
    <div className="roll-notices" aria-live="polite">
      {settled.slice(-MOST_ROLLS).map((roll) => (
        <div key={roll.id} className="notice-card">
          <RollLine t={t} language={language} roll={roll} />
        </div>
      ))}
    </div>
  );
}

export { ROLL_FOR_MS };
