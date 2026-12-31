import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react';
import type { JoinRequest } from '@shared/campaigns';
import { CAMPAIGN_KEY } from '@shared/game/state';
import { rememberGame, type Settings } from '@shared/settings';
import type { Translate } from '../App';
import { GameClient } from '../game/game-client';
import { TrashIcon } from '../ui';
import './join.css';

interface JoinScreenProps {
  readonly t: Translate;
  readonly settings: Settings;
  readonly onRemember: (patch: Partial<Settings>) => void;
  readonly onBack: () => void;
  readonly onJoined: (client: GameClient) => void;
}

interface Attempt {
  readonly client: GameClient;
  readonly request: JoinRequest;
}

export function JoinScreen({
  t,
  settings,
  onRemember,
  onBack,
  onJoined,
}: JoinScreenProps): ReactElement {
  const [address, setAddress] = useState(settings.lastAddress);
  const [code, setCode] = useState(settings.lastCode);
  const [name, setName] = useState(settings.playerName);
  const [badAddress, setBadAddress] = useState(false);
  const [attempt, setAttempt] = useState<Attempt>();

  const join = async (place: Pick<JoinRequest, 'address' | 'code'>): Promise<void> => {
    attempt?.client.dispose();
    setBadAddress(false);
    // Listens before the connection starts, so that no status is missed.
    const next = new GameClient();
    const request = { address: place.address.trim(), code: place.code.trim(), name: name.trim() };
    if (await window.maptool.joinGame(request)) {
      setAttempt({ client: next, request });
      onRemember({
        lastAddress: request.address,
        lastCode: request.code,
        playerName: request.name,
      });
      return;
    }
    next.dispose();
    setAttempt(undefined);
    setBadAddress(true);
  };
  const stop = async (): Promise<void> => {
    attempt?.client.dispose();
    setAttempt(undefined);
    await window.maptool.leaveGame();
  };

  const hasJoined = ({ client, request }: Attempt, title: string): void => {
    const game = { address: request.address, code: request.code, title };
    onRemember({ recentGames: rememberGame(settings.recentGames, game) });
    onJoined(client);
  };

  const hasName = Boolean(name.trim());
  const isComplete = Boolean(address.trim() && code.trim() && hasName);
  return (
    <main className="start">
      <div className="start-bar">
        <button
          type="button"
          onClick={() => {
            void stop();
            onBack();
          }}
        >
          {t('common.back')}
        </button>
        <h1>{t('join.title')}</h1>
      </div>
      <form
        className="join-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (isComplete) void join({ address, code });
        }}
      >
        <label>
          <span>{t('join.name')}</span>
          <input
            value={name}
            maxLength={40}
            autoFocus
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </label>
        <label>
          <span>{t('join.address')}</span>
          <input
            value={address}
            placeholder="26.12.34.56"
            onChange={(event) => {
              setAddress(event.target.value);
            }}
          />
        </label>
        <label>
          <span>{t('join.code')}</span>
          <input
            value={code}
            inputMode="numeric"
            maxLength={6}
            onChange={(event) => {
              setCode(event.target.value);
            }}
          />
        </label>
        <p className="hint">{t('join.hint')}</p>
        <button type="submit" className="primary" disabled={!isComplete}>
          {t('join.connect')}
        </button>
      </form>
      {Boolean(settings.recentGames.length) && (
        <section className="recent-games">
          <h2>{t('join.recent')}</h2>
          <ul>
            {settings.recentGames.map((game) => (
              <li key={game.address}>
                <button
                  type="button"
                  className="recent-game"
                  disabled={!hasName}
                  onClick={() => {
                    setAddress(game.address);
                    setCode(game.code);
                    void join(game);
                  }}
                >
                  <strong>{game.title}</strong>
                  <span className="hint">{game.address}</span>
                </button>
                <button
                  type="button"
                  className="quiet"
                  aria-label={t('join.forget', { name: game.title })}
                  title={t('join.forget', { name: game.title })}
                  onClick={() => {
                    const recentGames = settings.recentGames.filter((other) => other !== game);
                    onRemember({ recentGames });
                  }}
                >
                  <TrashIcon />
                </button>
              </li>
            ))}
          </ul>
          {!hasName && <p className="hint">{t('join.nameFirst')}</p>}
        </section>
      )}
      {badAddress && <p role="alert">{t('join.badAddress')}</p>}
      {attempt && (
        <JoinStatus
          t={t}
          client={attempt.client}
          onJoined={(title) => {
            hasJoined(attempt, title);
          }}
          onStop={() => void stop()}
        />
      )}
    </main>
  );
}

interface JoinStatusProps {
  readonly t: Translate;
  readonly client: GameClient;
  readonly onJoined: (campaign: string) => void;
  readonly onStop: () => void;
}

function JoinStatus({ t, client, onJoined, onStop }: JoinStatusProps): ReactElement {
  const { status, game } = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const campaign = game && (game.state.campaign[CAMPAIGN_KEY]?.name ?? '');
  const enter = useEffectEvent(onJoined);
  useEffect(() => {
    if (campaign !== undefined) enter(campaign);
  }, [campaign]);

  if (status.status === 'failed') {
    return <p role="alert">{t(`connection.${status.reason}`)}</p>;
  }
  return (
    <div className="row" role="status">
      <span className="grow">{t(`connection.${status.status}`)}</span>
      <button type="button" onClick={onStop}>
        {t('common.cancel')}
      </button>
    </div>
  );
}
