import { useState, type ReactElement } from 'react';
import type { GameState, Token } from '@shared/game/state';
import type { TokenPatch } from '@shared/game/commands';
import type { HitPoints } from '@shared/rules/character';
import { CREATURE_SIZES } from '@shared/rules/conditions';
import type { Translate } from '../App';
import { Modal } from '../ui';
import { NumberField } from './NumberField';

interface TokenDialogProps {
  readonly t: Translate;
  readonly state: GameState;
  readonly token: Token;
  readonly isMaster: boolean;
  readonly onChange: (patch: TokenPatch) => void;
  readonly onPickImage: () => void;
  readonly onClose: () => void;
}

const MOST_HIT_POINTS = 10_000;
const NO_HIT_POINTS: HitPoints = { current: 10, max: 10, temporary: 0 };

export function TokenDialog({
  t,
  state,
  token,
  isMaster,
  onChange,
  onPickImage,
  onClose,
}: TokenDialogProps): ReactElement {
  // Texts are sent when the field is left: every letter would otherwise be a step to undo.
  const [name, setName] = useState(token.name);
  const [notes, setNotes] = useState(token.notes);
  const { hitPoints } = token;
  const close = (): void => {
    const patch = {
      ...(name === token.name ? {} : { name }),
      ...(notes === token.notes ? {} : { notes }),
    };
    if (Object.keys(patch).length) onChange(patch);
    onClose();
  };

  return (
    <Modal title={t('token.properties')} closeLabel={t('common.done')} onClose={close}>
      <div className="form">
        {isMaster && (
          <>
            <label className="field wide">
              <span>{t('token.name')}</span>
              <input
                value={name}
                maxLength={200}
                onChange={(event) => {
                  setName(event.target.value);
                }}
              />
            </label>
            <label className="field wide">
              <span>{t('token.size')}</span>
              <select
                value={token.size}
                onChange={(event) => {
                  const size = CREATURE_SIZES.find((known) => known === event.target.value);
                  if (size) onChange({ size });
                }}
              >
                {CREATURE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {t(`size.${size}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field wide">
              <span>{t('token.owner')}</span>
              <select
                value={token.ownerId ?? ''}
                onChange={(event) => {
                  onChange({ ownerId: event.target.value || null });
                }}
              >
                <option value="">{t('token.noOwner')}</option>
                {Object.values(state.players).map(({ id, name: playerName }) => (
                  <option key={id} value={id}>
                    {playerName}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <div className="row">
          <button type="button" onClick={onPickImage}>
            {t(token.imageId ? 'token.changeImage' : 'token.addImage')}
          </button>
          <label className="check">
            <input
              type="color"
              value={token.frameColor}
              onChange={(event) => {
                onChange({ frameColor: event.target.value });
              }}
            />
            {t('token.frame')}
          </label>
        </div>
        {isMaster && !token.characterId && (
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={hitPoints !== null}
                onChange={(event) => {
                  onChange({ hitPoints: event.target.checked ? NO_HIT_POINTS : null });
                }}
              />
              {t('token.trackHitPoints')}
            </label>
            {hitPoints && (
              <>
                <NumberField
                  label={t('token.currentHitPoints')}
                  value={hitPoints.current}
                  min={0}
                  max={MOST_HIT_POINTS}
                  onChange={(current) => {
                    onChange({ hitPoints: { ...hitPoints, current } });
                  }}
                />
                <NumberField
                  label={t('token.maxHitPoints')}
                  value={hitPoints.max}
                  min={1}
                  max={MOST_HIT_POINTS}
                  onChange={(max) => {
                    onChange({ hitPoints: { ...hitPoints, max } });
                  }}
                />
              </>
            )}
          </>
        )}
        {isMaster && (
          <label className="field-block">
            <span>{t('token.notes')}</span>
            <textarea
              value={notes}
              rows={4}
              maxLength={10_000}
              onChange={(event) => {
                setNotes(event.target.value);
              }}
            />
          </label>
        )}
      </div>
    </Modal>
  );
}
