import { useEffect, useState, type ReactElement } from 'react';
import { assetUrl } from '@shared/assets';
import { activeScene, type GameState } from '@shared/game/state';
import type { ImportFailure, ImportResult, MapInfo } from '@shared/maps';
import type { Translate } from '../App';
import type { GameClient } from '../game/game-client';
import { ConfirmButton, TrashIcon } from '../ui';

export type ImportState =
  | { readonly status: 'idle' }
  | { readonly status: 'running'; readonly fraction: number }
  | { readonly status: 'failed'; readonly reason: ImportFailure };

const IDLE: ImportState = { status: 'idle' };
const PERCENT = 100;

export interface MapImportModel {
  readonly state: ImportState;
  readonly start: (request: () => Promise<ImportResult>) => Promise<void>;
}

/** Imports maps and puts each on a scene of its own. */
export function useMapImport(client: GameClient): MapImportModel {
  const [state, setState] = useState<ImportState>(IDLE);
  useEffect(
    () =>
      window.maptool.onMapImportProgress((fraction) => {
        setState((current) => (current.status === 'running' ? { ...current, fraction } : current));
      }),
    [],
  );

  const addScene = (map: MapInfo): void => {
    client.run({
      type: 'scene.create',
      scene: {
        id: crypto.randomUUID(),
        name: map.name,
        mapId: map.id,
        width: map.width,
        height: map.height,
        grid: map.grid,
        fogEnabled: false,
        playersCanMove: true,
      },
    });
  };
  const start = async (request: () => Promise<ImportResult>): Promise<void> => {
    setState({ status: 'running', fraction: 0 });
    try {
      const result = await request();
      if (result.status === 'imported') addScene(result.map);
      setState(result.status === 'failed' ? { status: 'failed', reason: result.reason } : IDLE);
    } catch (cause) {
      console.error('Map import failed', cause);
      setState({ status: 'failed', reason: 'unknown' });
    }
  };
  return { state, start };
}

interface ScenesPanelProps {
  readonly t: Translate;
  readonly client: GameClient;
  readonly state: GameState;
  readonly mapImport: MapImportModel;
}

export function ScenesPanel({ t, client, state, mapImport }: ScenesPanelProps): ReactElement {
  const active = activeScene(state);
  const running = mapImport.state.status === 'running';
  const scenes = Object.values(state.scenes).sort((a, b) => b.order - a.order);
  return (
    <section className="panel-section">
      <button
        type="button"
        className="primary"
        disabled={running}
        onClick={() => void mapImport.start(window.maptool.pickAndImportMap)}
      >
        {t('maps.import')}
      </button>
      {mapImport.state.status === 'running' && (
        <div className="import-progress">
          <span>
            {t('maps.importing', {
              percent: String(Math.round(mapImport.state.fraction * PERCENT)),
            })}
          </span>
          <button type="button" onClick={() => void window.maptool.cancelMapImport()}>
            {t('common.cancel')}
          </button>
          <progress value={mapImport.state.fraction} max={1} />
        </div>
      )}
      {mapImport.state.status === 'failed' && (
        <p role="alert">{t(`import.${mapImport.state.reason}`)}</p>
      )}
      <ul className="item-list">
        {scenes.map((scene) => (
          <li key={scene.id}>
            <button
              type="button"
              className="item"
              aria-pressed={scene.id === active?.id}
              onClick={() => {
                client.run({ type: 'scene.activate', id: scene.id });
              }}
            >
              <img src={assetUrl({ kind: 'thumbnail', mapId: scene.mapId })} alt="" />
              <span className="item-name" title={scene.name}>
                {scene.name}
              </span>
              <span className="hint">
                {t('maps.size', { width: String(scene.width), height: String(scene.height) })}
              </span>
            </button>
            <ConfirmButton
              t={t}
              className="quiet"
              label={t('maps.delete', { name: scene.name })}
              question={t('maps.deleteQuestion', { name: scene.name })}
              onConfirm={() => {
                client.run({ type: 'scene.delete', id: scene.id });
              }}
            >
              <TrashIcon />
            </ConfirmButton>
          </li>
        ))}
      </ul>
      {active && (
        <label className="check">
          <input
            type="checkbox"
            checked={active.playersCanMove}
            onChange={(event) => {
              client.run({
                type: 'scene.update',
                id: active.id,
                patch: { playersCanMove: event.target.checked },
              });
            }}
          />
          {t('scene.playersCanMove')}
        </label>
      )}
    </section>
  );
}
