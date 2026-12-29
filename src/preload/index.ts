import { contextBridge, ipcRenderer } from 'electron';
import { IpcChannel, type Bootstrap, type MaptoolApi } from '@shared/ipc';

const api: MaptoolApi = {
  // invoke() is untyped by design; the main process handler declares this exact return type.
  getBootstrap: () => ipcRenderer.invoke(IpcChannel.GetBootstrap) as Promise<Bootstrap>,
  saveSettings: async (settings) => {
    await ipcRenderer.invoke(IpcChannel.SaveSettings, settings);
  },
};

contextBridge.exposeInMainWorld('maptool', api);
