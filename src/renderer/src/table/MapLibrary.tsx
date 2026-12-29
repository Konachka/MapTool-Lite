import type { ReactElement } from 'react';
import type { ImportFailure, MapInfo } from '@shared/maps';
import type { Translate } from '../App';
import { MapItem } from './MapItem';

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
  readonly onDelete: (id: string) => void;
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
  onDelete,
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
          <MapItem
            key={map.id}
            t={t}
            map={map}
            active={map.id === activeId}
            onSelect={() => {
              onSelect(map.id);
            }}
            onDelete={() => {
              onDelete(map.id);
            }}
          />
        ))}
      </ul>
    </section>
  );
}
