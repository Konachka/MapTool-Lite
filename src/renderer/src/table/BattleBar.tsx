import type { ReactElement } from 'react';
import type { User } from '@shared/game/apply-command';
import type { Battle, Combatant, GameState, Token } from '@shared/game/state';
import type { DiceSkin } from '@shared/rules/dice-skin';
import type { Translate } from '../App';
import type { GameClient } from '../game/game-client';
import { TokenPicture } from './TokenPicture';

interface BattleBarProps {
  readonly t: Translate;
  readonly client: GameClient;
  readonly state: GameState;
  readonly user: User;
  readonly battle: Battle;
  readonly skin: DiceSkin | null;
  readonly onFind: (token: Token) => void;
}

export interface Fighter {
  readonly entry: Combatant;
  readonly token: Token;
}

export const fightersOf = (state: GameState, battle: Battle): readonly Fighter[] =>
  battle.entries.flatMap((entry) => {
    const token = state.tokens[entry.tokenId];
    return token ? [{ entry, token }] : [];
  });

export const rollInitiative = (
  t: Translate,
  client: GameClient,
  token: Token,
  skin: DiceSkin | null,
): void => {
  client.run({
    type: 'battle.roll',
    id: crypto.randomUUID(),
    tokenId: token.id,
    label: t('battle.rollLabel', { name: token.name }),
    mode: 'normal',
    skin,
  });
};

/** The order of turns above the map, the same for everyone except for what is hidden. */
export function BattleBar({
  t,
  client,
  state,
  user,
  battle,
  skin,
  onFind,
}: BattleBarProps): ReactElement {
  const fighters = fightersOf(state, battle);
  const isMaster = user.role === 'master';
  const current = fighters.find(({ token }) => token.id === battle.turnId);
  const isMine = current !== undefined && !isMaster && current.token.ownerId === user.id;
  const unrolled = isMaster
    ? []
    : fighters.filter(({ entry, token }) => token.ownerId === user.id && entry.initiative === null);
  const hasBegun = battle.round > 0;
  const status = hasBegun
    ? t('battle.round', { round: String(battle.round) })
    : t('battle.gathering');

  return (
    <section className="battle-bar" data-mine={isMine} aria-label={t('battle.order')}>
      <div className="battle-status" role="status">
        <strong>{isMine ? t('battle.yourTurn') : status}</strong>
        {isMine && <span className="hint">{status}</span>}
        {!isMaster && hasBegun && !current && (
          <span className="hint">{t('battle.masterTurn')}</span>
        )}
      </div>
      <ol className="battle-order">
        {fighters.map(({ entry, token }) => (
          <li key={token.id}>
            <button
              type="button"
              className="quiet"
              title={token.name}
              aria-current={token.id === battle.turnId ? 'step' : undefined}
              data-hidden={token.hidden || token.conditions.includes('invisible')}
              data-dead={token.conditions.includes('dead') || token.hitPoints?.current === 0}
              ref={(button) => {
                // A long line of monsters scrolls; whoever acts must stay in sight.
                if (token.id === battle.turnId)
                  button?.scrollIntoView({ block: 'nearest', inline: 'center' });
              }}
              onClick={() => {
                onFind(token);
              }}
            >
              <TokenPicture token={token} />
              <span className="battle-name">{token.name}</span>
              <span className="battle-initiative">{entry.initiative ?? '?'}</span>
            </button>
          </li>
        ))}
      </ol>
      {unrolled.map(({ token }) => (
        <button
          key={token.id}
          type="button"
          className="primary"
          onClick={() => {
            rollInitiative(t, client, token, skin);
          }}
        >
          {t('battle.roll')}
        </button>
      ))}
      {isMine && (
        <button
          type="button"
          className="primary"
          onClick={() => {
            client.run({ type: 'battle.finish', tokenId: current.token.id });
          }}
        >
          {t('battle.finish')}
        </button>
      )}
      {isMaster && (
        <button
          type="button"
          className="primary"
          onClick={() => {
            client.run({ type: 'battle.next' });
          }}
        >
          {t(hasBegun ? 'battle.next' : 'battle.begin')}
        </button>
      )}
    </section>
  );
}
