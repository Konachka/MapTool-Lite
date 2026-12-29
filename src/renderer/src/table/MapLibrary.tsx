import type { ReactElement } from 'react';
import { thumbnailUrl, type ImportFailure, type MapInfo } from '@shared/maps';
import type { Translate } from '../App';

export type ImportState =
  | { readonly status: 'idle' }
  | { readonly status: 'running'; readonly fraction: number }
  | { readonly status: 'failed'; readonly reason: ImportFailure };

interface MapLibraryProps {
  readonly t: Translate;
  readonly maps: readonly MapInfo[];
  readonly activeId: string | undefined;
  readonly importState: ImportState;
  readonly onSelect: (id: string) => void;
  readonly onImport: () => void;
  readonly onCancelImport: () => void;
}

const PERCENT = 100;

export function MapLibrary({
  t,
  maps,
  activeId,
  importState,
  onSelect,
  onImport,
  onCancelImport,
}: MapLibraryProps): ReactElement {
  const running = importState.status === 'running';
  return (
    <section className="panel-section">
      <h2>{t('maps.title')}</h2>
      <button type="button" className="primary" disabled={running} onClick={onImport}>
        {t('maps.import')}
      </button>
      {running && (
        <div className="import-progress">
          <span>
            {t('maps.importing', { percent: String(Math.round(importState.fraction * PERCENT)) })}
          </span>
          <button type="button" onClick={onCancelImport}>
            {t('maps.cancelImport')}
          </button>
          <progress value={importState.fraction} max={1} />
        </div>
      )}
      {importState.status === 'failed' && <p role="alert">{t(`import.${importState.reason}`)}</p>}
      <ul className="map-list">
        {maps.map((map) => (
          <li key={map.id}>
            <button
              type="button"
              aria-pressed={map.id === activeId}
              onClick={() => {
                onSelect(map.id);
              }}
            >
              <img src={thumbnailUrl(map.id)} alt="" />
              <span className="map-name">{map.name}</span>
              <span className="hint">
                {t('maps.size', { width: String(map.width), height: String(map.height) })}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
