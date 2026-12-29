import { useEffect, useState, useSyncExternalStore, type ReactElement } from 'react';
import type { Settings } from '@shared/settings';
import type { Translate } from '../App';
import { GameClient } from '../game/game-client';

interface JoinScreenProps {
  readonly t: Translate;
  readonly settings: Settings;
  readonly onRemember: (patch: Partial<Settings>) => void;
  readonly onBack: () => void;
  readonly onJoined: (client: GameClient) => void;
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
  const [client, setClient] = useState<GameClient>();

  const join = async (): Promise<void> => {
    client?.dispose();
    setBadAddress(false);
    // Listens before the connection starts, so that no status is missed.
    const next = new GameClient();
    const request = { address: address.trim(), code: code.trim(), name: name.trim() };
    if (await window.maptool.joinGame(request)) {
      setClient(next);
      onRemember({
        lastAddress: request.address,
        lastCode: request.code,
        playerName: request.name,
      });
      return;
    }
    next.dispose();
    setClient(undefined);
    setBadAddress(true);
  };
  const stop = async (): Promise<void> => {
    client?.dispose();
    setClient(undefined);
    await window.maptool.leaveGame();
  };

  const isComplete = Boolean(address.trim() && code.trim() && name.trim());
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
          if (isComplete) void join();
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
      {badAddress && <p role="alert">{t('join.badAddress')}</p>}
      {client && (
        <JoinStatus t={t} client={client} onJoined={onJoined} onStop={() => void stop()} />
      )}
    </main>
  );
}

interface JoinStatusProps {
  readonly t: Translate;
  readonly client: GameClient;
  readonly onJoined: (client: GameClient) => void;
  readonly onStop: () => void;
}

function JoinStatus({ t, client, onJoined, onStop }: JoinStatusProps): ReactElement {
  const { status, game } = useSyncExternalStore(client.subscribe, client.getSnapshot);
  useEffect(() => {
    if (game) onJoined(client);
  }, [client, game, onJoined]);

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
