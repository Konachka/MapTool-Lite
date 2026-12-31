import type { ReactElement } from 'react';
import type { User } from '@shared/game/apply-command';
import { AREA_LIMITS, AREA_SHAPES, type Area } from '@shared/game/state';
import type { Translate } from '../App';
import type { GameClient } from '../game/game-client';
import { PEN_COLORS } from './DrawOptions';
import { NumberField } from './NumberField';
import type { AreaPen } from './table-input';

interface AreaOptionsProps {
  readonly t: Translate;
  readonly client: GameClient;
  /** Those on the open map. */
  readonly areas: readonly Area[];
  readonly user: User;
  readonly pen: AreaPen;
  readonly onPenChange: (pen: AreaPen) => void;
}

const COLORS = ['red', 'yellow', 'green', 'blue', 'white'] as const;

/** Shown over the map while the tool for spells is chosen. */
export function AreaOptions({
  t,
  client,
  areas,
  user,
  pen,
  onPenChange,
}: AreaOptionsProps): ReactElement {
  const isMaster = user.role === 'master';
  const removable = areas.filter(({ authorId }) => isMaster || authorId === user.id);
  return (
    <div className="map-options">
      <div className="switch" role="group" aria-label={t('area.shape')}>
        {AREA_SHAPES.map((shape) => (
          <button
            key={shape}
            type="button"
            aria-pressed={pen.shape === shape}
            onClick={() => {
              onPenChange({ ...pen, shape });
            }}
          >
            {t(`area.${shape}`)}
          </button>
        ))}
      </div>
      <NumberField
        label={t(`area.length.${pen.shape}`)}
        value={pen.length}
        {...AREA_LIMITS.length}
        onChange={(length) => {
          onPenChange({ ...pen, length });
        }}
      />
      {pen.shape === 'line' && (
        <NumberField
          label={t('area.width')}
          value={pen.width}
          {...AREA_LIMITS.width}
          onChange={(width) => {
            onPenChange({ ...pen, width });
          }}
        />
      )}
      <div className="pen-colors" role="group" aria-label={t('area.color')}>
        {COLORS.map((name) => (
          <button
            key={name}
            type="button"
            title={t(`draw.color.${name}`)}
            aria-label={t(`draw.color.${name}`)}
            aria-pressed={pen.color === PEN_COLORS[name]}
            style={{ backgroundColor: PEN_COLORS[name] }}
            onClick={() => {
              onPenChange({ ...pen, color: PEN_COLORS[name] });
            }}
          />
        ))}
      </div>
      <button
        type="button"
        disabled={!removable.length}
        onClick={() => {
          client.run({ type: 'area.remove', ids: removable.map(({ id }) => id) });
        }}
      >
        {t(isMaster ? 'area.clear' : 'area.clearOwn')}
      </button>
    </div>
  );
}
