import type { Settings } from './settings';

export const IpcChannel = {
  GetBootstrap: 'app:get-bootstrap',
  SaveSettings: 'settings:save',
} as const;

export interface Bootstrap {
  readonly version: string;
  readonly settings: Settings;
}

/** Everything the interface may ask of the main process; exposed as `window.maptool`. */
export interface MaptoolApi {
  readonly getBootstrap: () => Promise<Bootstrap>;
  readonly saveSettings: (settings: Settings) => Promise<void>;
}
