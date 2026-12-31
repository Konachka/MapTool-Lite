import type { ReactElement } from 'react';
import type { Scene } from '@shared/game/state';
import type { Translate } from '../App';
import type { GameClient } from '../game/game-client';
import type { Pen } from './table-input';

interface DrawOptionsProps {
  readonly t: Translate;
  readonly client: GameClient;
  readonly scene: Scene;
  readonly pen: Pen;
  readonly isMaster: boolean;
  readonly onPenChange: (pen: Pen) => void;
}

const COLORS = ['red', 'yellow', 'green', 'blue', 'white', 'black'] as const;
export const PEN_COLORS = {
  red: '#e0452f',
  yellow: '#f2c14e',
  green: '#4fae5c',
  blue: '#4a8fe0',
  white: '#ffffff',
  black: '#101816',
} as const satisfies Record<(typeof COLORS)[number], string>;

/** Shown over the map while the drawing tool is chosen. */
export function DrawOptions({
  t,
  client,
  scene,
  pen,
  isMaster,
  onPenChange,
}: DrawOptionsProps): ReactElement {
  return (
    <div className="map-options">
      <div className="pen-colors" role="group" aria-label={t('draw.color')}>
        {COLORS.map((name) => (
          <button
            key={name}
            type="button"
            title={t(`draw.color.${name}`)}
            aria-label={t(`draw.color.${name}`)}
            aria-pressed={!pen.erases && pen.color === PEN_COLORS[name]}
            style={{ backgroundColor: PEN_COLORS[name] }}
            onClick={() => {
              onPenChange({ color: PEN_COLORS[name], erases: false });
            }}
          />
        ))}
      </div>
      <button
        type="button"
        title={t(isMaster ? 'draw.eraserHintMaster' : 'draw.eraserHint')}
        aria-pressed={pen.erases}
        onClick={() => {
          onPenChange({ ...pen, erases: !pen.erases });
        }}
      >
        {t('draw.eraser')}
      </button>
      {isMaster && (
        <button
          type="button"
          onClick={() => {
            client.run({ type: 'drawing.clear', sceneId: scene.id });
          }}
        >
          {t('draw.clear')}
        </button>
      )}
    </div>
  );
}
