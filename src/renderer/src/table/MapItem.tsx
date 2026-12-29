import { useState, type ReactElement } from 'react';
import { thumbnailUrl, type MapInfo } from '@shared/maps';
import type { Translate } from '../App';

interface MapItemProps {
  readonly t: Translate;
  readonly map: MapInfo;
  readonly active: boolean;
  readonly onSelect: () => void;
  readonly onDelete: () => void;
}

export function MapItem({ t, map, active, onSelect, onDelete }: MapItemProps): ReactElement {
  const [confirming, setConfirming] = useState(false);
  const { name } = map;

  if (confirming) {
    return (
      <li
        className="map-delete"
        role="alertdialog"
        aria-label={t('maps.deleteQuestion', { name })}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setConfirming(false);
        }}
      >
        <p>{t('maps.deleteQuestion', { name })}</p>
        <p className="hint">{t('maps.deleteHint')}</p>
        <div className="map-delete-actions">
          <button
            type="button"
            className="danger"
            onClick={() => {
              setConfirming(false);
              onDelete();
            }}
          >
            {t('maps.deleteConfirm')}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => {
              setConfirming(false);
            }}
          >
            {t('maps.deleteCancel')}
          </button>
        </div>
      </li>
    );
  }

  return (
    <li>
      <button type="button" className="map-select" aria-pressed={active} onClick={onSelect}>
        <img src={thumbnailUrl(map.id)} alt="" />
        <span className="map-name" title={name}>
          {name}
        </span>
        <span className="hint">
          {t('maps.size', { width: String(map.width), height: String(map.height) })}
        </span>
      </button>
      <button
        type="button"
        className="map-remove"
        aria-label={t('maps.delete', { name })}
        title={t('maps.delete', { name })}
        onClick={() => {
          setConfirming(true);
        }}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2 4h12M6 4V2h4v2M3.5 4l.7 10h7.6l.7-10M6.5 7v4.5M9.5 7v4.5" />
        </svg>
      </button>
    </li>
  );
}
