import { useEffect, useLayoutEffect, useRef, type ReactElement } from 'react';
import type { User } from '@shared/game/apply-command';
import { activeBattle, tokenHitPoints, type GameState, type Token } from '@shared/game/state';
import type { Point } from '@shared/geometry';
import type { Condition } from '@shared/rules/conditions';
import type { Translate } from '../App';
import type { GameClient } from '../game/game-client';
import { ConditionsMenu } from './ConditionsMenu';
import { movesToGrid } from './grid-moves';
import { HitPointsEditor } from './HitPointsEditor';

interface TokenMenuProps {
  readonly t: Translate;
  readonly client: GameClient;
  readonly state: GameState;
  readonly user: User;
  readonly token: Token;
  /** The whole selection, which the menu acts upon. */
  readonly ids: readonly string[];
  readonly at: Point;
  readonly onClose: () => void;
  readonly onOpenSheet: () => void;
  readonly onProperties: () => void;
  readonly onDuplicate: () => void;
  readonly onOpenCreature: () => void;
  /** Turns the token into a creature of the library. */
  readonly onKeepCreature: () => void;
}

const SCREEN_MARGIN = 8;
const TURN = 45;
const FULL_CIRCLE = 360;

/** What the right mouse button offers on a token. */
export function TokenMenu({
  t,
  client,
  state,
  user,
  token,
  ids,
  at,
  onClose,
  onOpenSheet,
  onProperties,
  onDuplicate,
  onOpenCreature,
  onKeepCreature,
}: TokenMenuProps): ReactElement | null {
  const ref = useRef<HTMLDivElement>(null);
  const isMaster = user.role === 'master';
  const canEdit = isMaster || token.ownerId === user.id;
  const isFighting = activeBattle(state)?.entries.some(({ tokenId }) => tokenId === token.id);
  const hitPoints = tokenHitPoints(state, token);

  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const { width, height } = menu.getBoundingClientRect();
    menu.style.left = `${Math.min(at.x, window.innerWidth - width - SCREEN_MARGIN)}px`;
    menu.style.top = `${Math.max(SCREEN_MARGIN, Math.min(at.y, window.innerHeight - height - SCREEN_MARGIN))}px`;
    menu.focus();
  }, [at]);

  useEffect(() => {
    const closeOutside = (event: PointerEvent): void => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) onClose();
    };
    window.addEventListener('pointerdown', closeOutside, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', closeOutside, { capture: true });
    };
  }, [onClose]);

  if (!canEdit) return null;

  const update = (
    patch: Extract<Parameters<GameClient['run']>[0], { type: 'token.update' }>['patch'],
  ): void => {
    client.run({ type: 'token.update', ids: [...ids], patch });
  };
  const toggleCondition = (condition: Condition): void => {
    const rest = token.conditions.filter((active) => active !== condition);
    update({
      conditions: rest.length < token.conditions.length ? rest : [...token.conditions, condition],
    });
  };
  const toggleGrid = (): void => {
    const moves = token.offGrid ? movesToGrid(state, user, ids) : [];
    update({ offGrid: !token.offGrid });
    if (moves.length) client.run({ type: 'token.move', moves });
  };
  const run = (action: () => void) => () => {
    action();
    onClose();
  };

  return (
    <div
      ref={ref}
      className="token-menu"
      role="dialog"
      aria-label={token.name}
      tabIndex={-1}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key !== 'Escape') return;
        event.preventDefault();
        onClose();
      }}
    >
      <strong className="token-menu-title">
        {ids.length > 1 ? t('token.several', { count: String(ids.length) }) : token.name}
      </strong>
      {hitPoints && ids.length === 1 && (
        <HitPointsEditor
          t={t}
          hitPoints={hitPoints}
          onChange={(changed) => {
            update({ hitPoints: changed });
          }}
        />
      )}
      <ConditionsMenu t={t} active={token.conditions} onToggle={toggleCondition} />
      <div className="menu-actions">
        {token.characterId && (
          <button type="button" onClick={run(onOpenSheet)}>
            {t('token.openSheet')}
          </button>
        )}
        <button type="button" onClick={run(onProperties)}>
          {t('token.properties')}
        </button>
        <button
          type="button"
          onClick={() => {
            update({ rotation: (token.rotation + TURN) % FULL_CIRCLE });
          }}
        >
          {t('token.rotate')}
        </button>
        <button
          type="button"
          onClick={run(() => {
            update({ flying: !token.flying });
          })}
        >
          {t(token.flying ? 'token.land' : 'token.fly')}
        </button>
        <button type="button" onClick={run(toggleGrid)}>
          {t(token.offGrid ? 'token.toGrid' : 'token.leaveGrid')}
        </button>
        {isMaster && (
          <>
            {token.creatureId ? (
              <button type="button" onClick={run(onOpenCreature)}>
                {t('creature.card')}
              </button>
            ) : (
              !token.characterId && (
                <button type="button" onClick={run(onKeepCreature)}>
                  {t('creature.toLibrary')}
                </button>
              )
            )}
            <button
              type="button"
              onClick={run(() => {
                client.run({
                  type: isFighting ? 'battle.leave' : 'battle.join',
                  tokenIds: [...ids],
                });
              })}
            >
              {t(isFighting ? 'battle.leave' : 'battle.join')}
            </button>
            <button
              type="button"
              onClick={run(() => {
                update({ hidden: !token.hidden });
              })}
            >
              {t(token.hidden ? 'token.show' : 'token.hide')}
            </button>
            <button
              type="button"
              onClick={run(() => {
                update({ locked: !token.locked });
              })}
            >
              {t(token.locked ? 'token.unlock' : 'token.lock')}
            </button>
            <button
              type="button"
              onClick={run(() => {
                client.run({ type: 'token.raise', ids: [...ids], to: 'front' });
              })}
            >
              {t('token.toFront')}
            </button>
            <button
              type="button"
              onClick={run(() => {
                client.run({ type: 'token.raise', ids: [...ids], to: 'back' });
              })}
            >
              {t('token.toBack')}
            </button>
            <button type="button" onClick={run(onDuplicate)}>
              {t('token.duplicate')}
            </button>
            <button
              type="button"
              className="danger-text"
              onClick={run(() => {
                client.run({ type: 'token.delete', ids: [...ids] });
              })}
            >
              {t('common.delete')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
