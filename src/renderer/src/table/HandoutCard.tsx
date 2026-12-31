import { useState, type ReactElement } from 'react';
import { assetUrl } from '@shared/assets';
import type { GameState, Handout } from '@shared/game/state';
import type { Translate } from '../App';
import type { GameClient } from '../game/game-client';
import { useDraft } from '../sheet/use-draft';
import { ConfirmButton, TrashIcon } from '../ui';

interface HandoutCardProps {
  readonly t: Translate;
  readonly client: GameClient;
  readonly handout: Handout;
  readonly players: GameState['players'];
  readonly onOpen: () => void;
}

export function HandoutCard({
  t,
  client,
  handout,
  players,
  onOpen,
}: HandoutCardProps): ReactElement {
  const { id, name, imageId, shownTo } = handout;
  const [isChoosing, setIsChoosing] = useState(false);
  // Those left out rather than those chosen, so that whoever joins meanwhile is included.
  const [leftOut, setLeftOut] = useState<ReadonlySet<string>>(new Set());
  const draft = useDraft(name, (text) => {
    const next = text.trim();
    if (next && next !== name) client.run({ type: 'handout.rename', id, name: next });
  });

  const present = Object.values(players).filter(({ accepted, online }) => accepted && online);
  const chosen = present.filter((player) => !leftOut.has(player.id));
  const viewers = shownTo.flatMap((playerId) => players[playerId]?.name ?? []);

  const show = (to: readonly { readonly id: string }[]): void => {
    client.run({ type: 'handout.show', id, to: to.map((player) => player.id) });
    setIsChoosing(false);
  };
  const toggle = (playerId: string): void => {
    setLeftOut((current) => {
      const next = new Set(current);
      if (!next.delete(playerId)) next.add(playerId);
      return next;
    });
  };

  return (
    <li className="handout" data-shown={viewers.length > 0}>
      <button
        type="button"
        className="handout-picture"
        title={t('images.open', { name })}
        aria-label={t('images.open', { name })}
        onClick={onOpen}
      >
        <img
          src={assetUrl({ kind: 'image', imageId })}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
        />
      </button>
      <div className="handout-main">
        <input
          type="text"
          value={draft.text}
          maxLength={200}
          aria-label={t('images.name')}
          onChange={(event) => {
            draft.edit(event.target.value);
          }}
          onBlur={draft.finish}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
        <div className="handout-actions">
          <button
            type="button"
            className="grow"
            disabled={!present.length}
            title={present.length ? undefined : t('images.nobody')}
            aria-expanded={present.length > 1 ? isChoosing : undefined}
            onClick={() => {
              if (present.length === 1) {
                show(present);
                return;
              }
              setLeftOut(new Set());
              setIsChoosing(!isChoosing);
            }}
          >
            {t('images.show')}
          </button>
          <ConfirmButton
            t={t}
            className="quiet"
            label={t('images.delete', { name })}
            onConfirm={() => {
              client.run({ type: 'handout.delete', id });
            }}
          >
            <TrashIcon />
          </ConfirmButton>
        </div>
      </div>
      {isChoosing && present.length > 0 && (
        <fieldset className="handout-players">
          <legend>{t('images.whom')}</legend>
          {present.map((player) => (
            <label key={player.id} className="check">
              <input
                type="checkbox"
                checked={!leftOut.has(player.id)}
                onChange={() => {
                  toggle(player.id);
                }}
              />
              <span className="handout-player">{player.name}</span>
            </label>
          ))}
          <button
            type="button"
            className="primary"
            disabled={!chosen.length}
            onClick={() => {
              show(chosen);
            }}
          >
            {t('images.showChosen')}
          </button>
        </fieldset>
      )}
      {viewers.length > 0 && (
        <div className="handout-shown">
          <p role="status">{t('images.shownTo', { names: viewers.join(', ') })}</p>
          <button
            type="button"
            onClick={() => {
              show([]);
            }}
          >
            {t('images.hide')}
          </button>
        </div>
      )}
    </li>
  );
}
