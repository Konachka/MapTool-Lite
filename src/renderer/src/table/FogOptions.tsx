import type { ReactElement } from 'react';
import type { Scene } from '@shared/game/state';
import type { Translate } from '../App';
import type { GameClient } from '../game/game-client';
import type { FogBrush } from './table-input';

interface FogOptionsProps {
  readonly t: Translate;
  readonly client: GameClient;
  readonly scene: Scene;
  readonly brush: FogBrush;
  readonly onBrushChange: (brush: FogBrush) => void;
}

const OPERATIONS = ['reveal', 'hide'] as const;
const KINDS = ['brush', 'rectangle'] as const;
const BRUSH_CELLS = { min: 1, max: 15 } as const;

/** Shown over the map while the fog tool is chosen. */
export function FogOptions({
  t,
  client,
  scene,
  brush,
  onBrushChange,
}: FogOptionsProps): ReactElement {
  const setFog = (fogEnabled: boolean): void => {
    client.run({ type: 'scene.update', id: scene.id, patch: { fogEnabled } });
  };
  const reset = (to: 'covered' | 'revealed') => () => {
    client.run({ type: 'fog.reset', sceneId: scene.id, to });
  };
  return (
    <div className="map-options">
      <label className="check">
        <input
          type="checkbox"
          checked={scene.fogEnabled}
          onChange={(event) => {
            setFog(event.target.checked);
          }}
        />
        {t('fog.enabled')}
      </label>
      {scene.fogEnabled && (
        <>
          <div className="switch" role="group" aria-label={t('fog.operation')}>
            {OPERATIONS.map((operation) => (
              <button
                key={operation}
                type="button"
                aria-pressed={brush.operation === operation}
                onClick={() => {
                  onBrushChange({ ...brush, operation });
                }}
              >
                {t(`fog.${operation}`)}
              </button>
            ))}
          </div>
          <div className="switch" role="group" aria-label={t('fog.shape')}>
            {KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={brush.kind === kind}
                onClick={() => {
                  onBrushChange({ ...brush, kind });
                }}
              >
                {t(`fog.${kind}`)}
              </button>
            ))}
          </div>
          {brush.kind === 'brush' && (
            <label className="check">
              {t('fog.size')}
              <input
                type="range"
                {...BRUSH_CELLS}
                value={brush.cells}
                onChange={(event) => {
                  onBrushChange({ ...brush, cells: event.target.valueAsNumber });
                }}
              />
            </label>
          )}
          <button type="button" onClick={reset('revealed')}>
            {t('fog.revealAll')}
          </button>
          <button type="button" onClick={reset('covered')}>
            {t('fog.coverAll')}
          </button>
        </>
      )}
    </div>
  );
}
