import { useCallback, useEffect, useState } from 'react';
import type { Grid } from '@shared/grid';
import type { MessageKey } from '@shared/i18n';
import type { ImportResult, MapInfo } from '@shared/maps';
import type { ImportState } from './MapLibrary';

export interface MapLibraryModel {
  readonly maps: readonly MapInfo[];
  readonly active: MapInfo | undefined;
  readonly importState: ImportState;
  readonly error: MessageKey | undefined;
  readonly select: (id: string) => void;
  readonly importWith: (start: () => Promise<ImportResult>) => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
  readonly changeGrid: (id: string, grid: Grid) => Promise<void>;
}

const IDLE: ImportState = { status: 'idle' };

export function useMapLibrary(): MapLibraryModel {
  const [maps, setMaps] = useState<readonly MapInfo[]>([]);
  const [activeId, setActiveId] = useState<string>();
  const [importState, setImportState] = useState<ImportState>(IDLE);
  const [error, setError] = useState<MessageKey>();

  useEffect(() => {
    let current = true;
    const load = async (): Promise<void> => {
      try {
        const loaded = await window.maptool.listMaps();
        if (!current) return;
        setMaps(loaded);
      } catch (cause) {
        console.error('Listing maps failed', cause);
        if (current) setError('maps.listFailed');
      }
    };
    void load();
    const unsubscribe = window.maptool.onMapImportProgress((fraction) => {
      setImportState((state) => (state.status === 'running' ? { ...state, fraction } : state));
    });
    return () => {
      current = false;
      unsubscribe();
    };
  }, []);

  const importWith = useCallback(async (start: () => Promise<ImportResult>): Promise<void> => {
    setImportState({ status: 'running', fraction: 0 });
    try {
      const result = await start();
      if (result.status === 'imported') {
        const { map } = result;
        setMaps((known) => [map, ...known.filter(({ id }) => id !== map.id)]);
        setActiveId(map.id);
      }
      setImportState(
        result.status === 'failed' ? { status: 'failed', reason: result.reason } : IDLE,
      );
    } catch (cause) {
      console.error('Map import failed', cause);
      setImportState({ status: 'failed', reason: 'unknown' });
    }
  }, []);

  const changeGrid = useCallback(async (id: string, grid: Grid): Promise<void> => {
    setMaps((known) => known.map((map) => (map.id === id ? { ...map, grid } : map)));
    try {
      await window.maptool.saveGrid(id, grid);
      setError(undefined);
    } catch (cause) {
      console.error('Saving the grid failed', cause);
      setError('grid.saveFailed');
    }
  }, []);

  const remove = useCallback(async (id: string): Promise<void> => {
    try {
      await window.maptool.deleteMap(id);
      setMaps((known) => known.filter((map) => map.id !== id));
      setError(undefined);
    } catch (cause) {
      console.error('Deleting the map failed', cause);
      setError('maps.deleteFailed');
    }
  }, []);

  return {
    maps,
    // The first map takes over when the chosen one has been deleted.
    active: maps.find(({ id }) => id === activeId) ?? maps[0],
    importState,
    error,
    select: setActiveId,
    importWith,
    remove,
    changeGrid,
  };
}
