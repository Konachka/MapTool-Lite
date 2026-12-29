import type { MaptoolApi } from '@shared/ipc';

declare global {
  interface Window {
    readonly maptool: MaptoolApi;
  }
}
