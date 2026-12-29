import { useEffect, useState, type ReactElement } from 'react';
import type { InvitationResult } from '@shared/campaigns';
import { DEFAULT_PORT } from '@shared/game/protocol';
import type { GameState } from '@shared/game/state';
import type { Translate } from '../App';
import type { GameClient } from '../game/game-client';
import { ConfirmButton, Modal } from '../ui';

interface PlayersDialogProps {
  readonly t: Translate;
  readonly client: GameClient;
  readonly state: GameState;
  readonly onClose: () => void;
}

const COPIED_FOR_MS = 1500;

function CopyButton({ t, text }: { readonly t: Translate; readonly text: string }): ReactElement {
  const [copied, setCopied] = useState(false);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
      }, COPIED_FOR_MS);
    } catch (error) {
      // The text stays on screen, to be selected or read aloud.
      console.warn('Copying was refused', error);
    }
  };
  return (
    <button type="button" onClick={() => void copy()}>
      {t(copied ? 'players.copied' : 'players.copy')}
    </button>
  );
}

export function PlayersDialog({ t, client, state, onClose }: PlayersDialogProps): ReactElement {
  const [invitation, setInvitation] = useState<InvitationResult>();
  useEffect(() => {
    let current = true;
    const open = async (): Promise<void> => {
      const result = await window.maptool.invitePlayers();
      if (current) setInvitation(result);
    };
    void open();
    return () => {
      current = false;
    };
  }, []);

  const players = Object.values(state.players).sort((a, b) => a.name.localeCompare(b.name));
  const withPort = (address: string, port: number): string =>
    port === DEFAULT_PORT ? address : `${address}:${port}`;

  return (
    <Modal title={t('players.title')} closeLabel={t('common.done')} onClose={onClose}>
      {invitation?.status === 'failed' && (
        <p role="alert">{t(`players.failed.${invitation.reason}`)}</p>
      )}
      {invitation?.status === 'open' && (
        <div className="invitation">
          <p>{t('players.invite')}</p>
          <dl>
            {invitation.addresses.map(({ address, kind }) => (
              <div key={address} className="row">
                <dt>{t(`players.${kind}`)}</dt>
                <dd>{withPort(address, invitation.port)}</dd>
                <CopyButton t={t} text={withPort(address, invitation.port)} />
              </div>
            ))}
            <div className="row">
              <dt>{t('players.code')}</dt>
              <dd className="room-code">{invitation.code}</dd>
              <CopyButton t={t} text={invitation.code} />
            </div>
          </dl>
          {!invitation.addresses.some(({ kind }) => kind === 'radmin') && (
            <p className="hint">{t('players.noRadmin')}</p>
          )}
          <p className="hint">{t('players.firewall')}</p>
        </div>
      )}
      <h3>{t('players.list')}</h3>
      {!players.length && <p className="hint">{t('players.none')}</p>}
      <ul className="players">
        {players.map(({ id, name, color, accepted, online }) => (
          <li key={id} className="row">
            <span className="player-dot" style={{ background: color }} data-online={online} />
            <span className="grow">
              {name}{' '}
              <span className="hint">{t(online ? 'players.online' : 'players.offline')}</span>
            </span>
            {!accepted && (
              <button
                type="button"
                className="primary"
                onClick={() => {
                  client.run({ type: 'player.accept', id });
                }}
              >
                {t('players.accept')}
              </button>
            )}
            <ConfirmButton
              t={t}
              label={t('players.remove')}
              question={t('players.removeQuestion', { name })}
              confirmLabel={t('players.remove')}
              onConfirm={() => {
                client.run({ type: 'player.remove', id });
              }}
            />
          </li>
        ))}
      </ul>
    </Modal>
  );
}
