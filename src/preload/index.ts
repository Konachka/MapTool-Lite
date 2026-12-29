import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import { IpcChannel, type Bootstrap, type MaptoolApi } from '@shared/ipc';
import type { ImportResult, MapInfo } from '@shared/maps';

// invoke() is untyped by design: each cast below repeats the return type that the matching
// handler in the main process declares.
const api: MaptoolApi = {
  getBootstrap: () => ipcRenderer.invoke(IpcChannel.GetBootstrap) as Promise<Bootstrap>,
  saveSettings: async (settings) => {
    await ipcRenderer.invoke(IpcChannel.SaveSettings, settings);
  },
  listMaps: () => ipcRenderer.invoke(IpcChannel.ListMaps) as Promise<readonly MapInfo[]>,
  pickAndImportMap: () => ipcRenderer.invoke(IpcChannel.PickAndImportMap) as Promise<ImportResult>,
  importMapFile: (file) =>
    ipcRenderer.invoke(
      IpcChannel.ImportMapFile,
      webUtils.getPathForFile(file),
    ) as Promise<ImportResult>,
  cancelMapImport: async () => {
    await ipcRenderer.invoke(IpcChannel.CancelMapImport);
  },
  onMapImportProgress: (listener) => {
    const forward = (_event: IpcRendererEvent, fraction: number): void => {
      listener(fraction);
    };
    ipcRenderer.on(IpcChannel.MapImportProgress, forward);
    return () => {
      ipcRenderer.off(IpcChannel.MapImportProgress, forward);
    };
  },
  saveGrid: async (mapId, grid) => {
    await ipcRenderer.invoke(IpcChannel.SaveGrid, mapId, grid);
  },
  deleteMap: async (mapId) => {
    await ipcRenderer.invoke(IpcChannel.DeleteMap, mapId);
  },
};

contextBridge.exposeInMainWorld('maptool', api);
