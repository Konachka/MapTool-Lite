import { useState, type ReactElement } from 'react';
import type { User } from '@shared/game/apply-command';
import {
  activeBattle,
  MOST_ROUNDS,
  type Battle,
  type GameState,
  type Scene,
} from '@shared/game/state';
import { CONDITIONS, type Condition } from '@shared/rules/conditions';
import type { DiceSkin } from '@shared/rules/dice-skin';
import type { Translate } from '../App';
import type { GameClient } from '../game/game-client';
import { ConfirmButton } from '../ui';
import { fightersOf, rollInitiative, type Fighter } from './BattleBar';
import { NumberField } from './NumberField';
import { sceneTokens } from './table-model';
import { TokenPicture } from './TokenPicture';

interface BattlePanelProps {
  readonly t: Translate;
  readonly client: GameClient;
  readonly state: GameState;
  readonly user: User;
  readonly scene: Scene | undefined;
  readonly selection: ReadonlySet<string>;
  readonly skin: DiceSkin | null;
}

const INITIATIVE = { min: -100, max: 200 } as const;
/** A minute of the game, how long most effects last. */
const USUAL_ROUNDS = 10;

export function BattlePanel({
  t,
  client,
  state,
  user,
  scene,
  selection,
  skin,
}: BattlePanelProps): ReactElement {
  const [openId, setOpenId] = useState<string | null>(null);
  const battle = activeBattle(state);
  const isMaster = user.role === 'master';
  const present = new Set(battle?.entries.map(({ tokenId }) => tokenId));
  // Forgotten rather than ignored, so a fighter who comes back does not return already open.
  if (openId !== null && !present.has(openId)) setOpenId(null);
  const absent = scene ? sceneTokens(state, scene).filter(({ id }) => !present.has(id)) : [];
  const chosen = absent.filter(({ id }) => selection.has(id));
  const join = (tokens: readonly { readonly id: string }[]) => () => {
    client.run({ type: 'battle.join', tokenIds: tokens.map(({ id }) => id) });
  };

  return (
    <section className="panel-section">
      {!battle && <p className="hint">{t(isMaster ? 'battle.emptyMaster' : 'battle.empty')}</p>}
      {battle && isMaster && (
        // Also here, because in a small window the panel covers the one above the map.
        <button
          type="button"
          className="primary"
          onClick={() => {
            client.run({ type: 'battle.next' });
          }}
        >
          {t(battle.round ? 'battle.next' : 'battle.begin')}
        </button>
      )}
      {battle && (
        <ul className="battle-list">
          {fightersOf(state, battle).map((fighter) => (
            <FighterItem
              key={fighter.token.id}
              t={t}
              client={client}
              user={user}
              battle={battle}
              fighter={fighter}
              skin={skin}
              isOpen={fighter.token.id === openId}
              onToggle={() => {
                setOpenId(fighter.token.id === openId ? null : fighter.token.id);
              }}
            />
          ))}
        </ul>
      )}
      {isMaster && (
        <>
          {Boolean(chosen.length) && (
            <button type="button" className="primary" onClick={join(chosen)}>
              {t('battle.addSelected', { count: String(chosen.length) })}
            </button>
          )}
          {Boolean(absent.length) && (
            <button type="button" onClick={join(absent)}>
              {t('battle.addAll')}
            </button>
          )}
          {absent.some(({ hidden }) => hidden) && <p className="hint">{t('battle.hiddenHint')}</p>}
          {battle && (
            <ConfirmButton
              t={t}
              label={t('battle.end')}
              question={t('battle.endQuestion')}
              confirmLabel={t('battle.end')}
              onConfirm={() => {
                client.run({ type: 'battle.end' });
              }}
            />
          )}
        </>
      )}
    </section>
  );
}

interface FighterItemProps {
  readonly t: Translate;
  readonly client: GameClient;
  readonly user: User;
  readonly battle: Battle;
  readonly fighter: Fighter;
  readonly skin: DiceSkin | null;
  readonly isOpen: boolean;
  readonly onToggle: () => void;
}

function FighterItem({
  t,
  client,
  user,
  battle,
  fighter,
  skin,
  isOpen,
  onToggle,
}: FighterItemProps): ReactElement {
  const { entry, token } = fighter;
  const [condition, setCondition] = useState<Condition>('poisoned');
  const [rounds, setRounds] = useState(USUAL_ROUNDS);
  const isMaster = user.role === 'master';
  const mayRoll = isMaster || token.ownerId === user.id;
  const effects = entry.effects.map((effect) =>
    t('battle.effectLeft', {
      condition: t(`sheet.condition.${effect.condition}`),
      rounds: String(effect.rounds),
    }),
  );
  const isWaiting = entry.initiative === null;

  return (
    <li data-current={token.id === battle.turnId}>
      <button
        type="button"
        className="item"
        aria-expanded={isOpen}
        disabled={!mayRoll}
        onClick={onToggle}
      >
        <TokenPicture token={token} />
        <span className="item-name">{token.name || t('tokens.unnamed')}</span>
        <span className="hint">{isWaiting ? t('battle.waiting') : effects.join(', ')}</span>
        <strong className="battle-value">{entry.initiative ?? '?'}</strong>
      </button>
      {isOpen && (
        <div className="fighter-options">
          <NumberField
            label={t('battle.initiativeOf', { name: token.name })}
            value={entry.initiative ?? 0}
            {...INITIATIVE}
            onChange={(initiative) => {
              client.run({
                type: 'battle.setInitiative',
                tokenId: token.id,
                initiative: Math.round(initiative),
              });
            }}
          />
          <button
            type="button"
            onClick={() => {
              rollInitiative(t, client, token, skin);
            }}
          >
            {t('battle.roll')}
          </button>
          {isMaster && (
            <>
              <fieldset>
                <legend>{t('battle.effect')}</legend>
                <select
                  aria-label={t('battle.effect')}
                  value={condition}
                  onChange={(event) => {
                    const known = CONDITIONS.find((option) => option === event.target.value);
                    if (known) setCondition(known);
                  }}
                >
                  {CONDITIONS.map((option) => (
                    <option key={option} value={option}>
                      {t(`sheet.condition.${option}`)}
                    </option>
                  ))}
                </select>
                <NumberField
                  label={t('battle.effectRounds')}
                  value={rounds}
                  min={1}
                  max={MOST_ROUNDS}
                  onChange={(value) => {
                    setRounds(Math.round(value));
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    client.run({ type: 'battle.effect', tokenId: token.id, condition, rounds });
                  }}
                >
                  {t('battle.effectAdd')}
                </button>
              </fieldset>
              <div className="row">
                <button
                  type="button"
                  onClick={() => {
                    client.run({ type: 'battle.turn', tokenId: token.id });
                  }}
                >
                  {t('battle.giveTurn')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    client.run({ type: 'battle.leave', tokenIds: [token.id] });
                  }}
                >
                  {t('battle.leave')}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}
