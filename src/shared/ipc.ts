import type { Grid } from './grid';
import type { ImportResult, MapInfo } from './maps';
import type { Settings } from './settings';

export const IpcChannel = {
  GetBootstrap: 'app:get-bootstrap',
  SaveSettings: 'settings:save',
  ListMaps: 'maps:list',
  PickAndImportMap: 'maps:pick-and-import',
  ImportMapFile: 'maps:import-file',
  CancelMapImport: 'maps:cancel-import',
  MapImportProgress: 'maps:import-progress',
  SaveGrid: 'maps:save-grid',
  DeleteMap: 'maps:delete',
} as const;

export interface Bootstrap {
  readonly version: string;
  readonly settings: Settings;
}

/** Everything the interface may ask of the main process; exposed as `window.maptool`. */
export interface MaptoolApi {
  readonly getBootstrap: () => Promise<Bootstrap>;
  readonly saveSettings: (settings: Settings) => Promise<void>;
  readonly listMaps: () => Promise<readonly MapInfo[]>;
  readonly pickAndImportMap: () => Promise<ImportResult>;
  readonly importMapFile: (file: File) => Promise<ImportResult>;
  readonly cancelMapImport: () => Promise<void>;
  /** `listener` receives a fraction from 0 to 1. Returns the function that unsubscribes. */
  readonly onMapImportProgress: (listener: (fraction: number) => void) => () => void;
  readonly saveGrid: (mapId: string, grid: Grid) => Promise<void>;
  readonly deleteMap: (mapId: string) => Promise<void>;
}
