import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import type {
  CampaignListItem,
  InvitationResult,
  OpenResult,
  RestorePoint,
  SessionStatus,
  TransferResult,
} from '@shared/campaigns';
import type { ServerMessage } from '@shared/game/protocol';
import type { Creature } from '@shared/game/state';
import type { ImageResult } from '@shared/images';
import { IpcChannel, type Bootstrap, type MaptoolApi } from '@shared/ipc';
import type { ImportResult } from '@shared/maps';
import type { UpdateStatus } from '@shared/updates';

/** `ipcRenderer.on` types its arguments as `any`; the main process sends exactly one `TValue`. */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- names the type at the call site
const subscribe = <TValue>(channel: string, listener: (value: TValue) => void): (() => void) => {
  const forward = (_event: IpcRendererEvent, value: TValue): void => {
    listener(value);
  };
  ipcRenderer.on(channel, forward);
  return () => {
    ipcRenderer.off(channel, forward);
  };
};

// invoke() is untyped by design: each cast below repeats the return type that the matching
// handler in the main process declares.
const api: MaptoolApi = {
  getBootstrap: () => ipcRenderer.invoke(IpcChannel.GetBootstrap) as Promise<Bootstrap>,
  saveSettings: (settings) =>
    ipcRenderer.invoke(IpcChannel.SaveSettings, settings) as Promise<void>,

  setFullscreen: (fullscreen) =>
    ipcRenderer.invoke(IpcChannel.SetFullscreen, fullscreen) as Promise<void>,
  onFullscreenChange: (listener) => subscribe<boolean>(IpcChannel.FullscreenChanged, listener),
  flashWindow: () => {
    ipcRenderer.send(IpcChannel.FlashWindow);
  },
  openDataFolder: () => ipcRenderer.invoke(IpcChannel.OpenDataFolder) as Promise<boolean>,

  getUpdateStatus: () => ipcRenderer.invoke(IpcChannel.GetUpdateStatus) as Promise<UpdateStatus>,
  onUpdateStatus: (listener) => subscribe<UpdateStatus>(IpcChannel.UpdateStatus, listener),
  checkForUpdate: () => ipcRenderer.invoke(IpcChannel.CheckForUpdate) as Promise<void>,
  downloadUpdate: () => ipcRenderer.invoke(IpcChannel.DownloadUpdate) as Promise<void>,
  installUpdate: () => ipcRenderer.invoke(IpcChannel.InstallUpdate) as Promise<void>,

  listCampaigns: () =>
    ipcRenderer.invoke(IpcChannel.ListCampaigns) as Promise<readonly CampaignListItem[]>,
  createCampaign: (name) => ipcRenderer.invoke(IpcChannel.CreateCampaign, name) as Promise<string>,
  openCampaign: (id) => ipcRenderer.invoke(IpcChannel.OpenCampaign, id) as Promise<OpenResult>,
  deleteCampaign: (id) => ipcRenderer.invoke(IpcChannel.DeleteCampaign, id) as Promise<void>,

  exportCampaign: () => ipcRenderer.invoke(IpcChannel.ExportCampaign) as Promise<TransferResult>,
  importCampaign: () => ipcRenderer.invoke(IpcChannel.ImportCampaign) as Promise<TransferResult>,
  cancelTransfer: () => ipcRenderer.invoke(IpcChannel.CancelTransfer) as Promise<void>,
  onTransferProgress: (listener) => subscribe<number>(IpcChannel.TransferProgress, listener),

  listCreatures: () => ipcRenderer.invoke(IpcChannel.ListCreatures) as Promise<readonly Creature[]>,
  saveCreature: (creature) =>
    ipcRenderer.invoke(IpcChannel.SaveCreature, creature) as Promise<readonly Creature[]>,
  deleteCreature: (id) =>
    ipcRenderer.invoke(IpcChannel.DeleteCreature, id) as Promise<readonly Creature[]>,
  saveCreatureImage: (data) =>
    ipcRenderer.invoke(IpcChannel.SaveCreatureImage, data) as Promise<string>,

  joinGame: (request) => ipcRenderer.invoke(IpcChannel.JoinGame, request) as Promise<boolean>,
  leaveGame: () => ipcRenderer.invoke(IpcChannel.LeaveGame) as Promise<void>,
  sendToSession: (message) => {
    ipcRenderer.send(IpcChannel.SendToSession, message);
  },
  onSessionMessage: (listener) => subscribe<ServerMessage>(IpcChannel.SessionMessage, listener),
  onSessionStatus: (listener) => subscribe<SessionStatus>(IpcChannel.SessionStatus, listener),
  invitePlayers: () => ipcRenderer.invoke(IpcChannel.InvitePlayers) as Promise<InvitationResult>,
  stopInviting: () => ipcRenderer.invoke(IpcChannel.StopInviting) as Promise<void>,
  listRestorePoints: () =>
    ipcRenderer.invoke(IpcChannel.ListRestorePoints) as Promise<readonly RestorePoint[]>,
  addRestorePoint: (name) => ipcRenderer.invoke(IpcChannel.AddRestorePoint, name) as Promise<void>,
  openRestorePoint: (id) => ipcRenderer.invoke(IpcChannel.OpenRestorePoint, id) as Promise<void>,
  saveImage: (data) => ipcRenderer.invoke(IpcChannel.SaveImage, data) as Promise<string>,
  saveHandoutImage: (data) =>
    ipcRenderer.invoke(IpcChannel.SaveHandoutImage, data) as Promise<ImageResult>,

  pickAndImportMap: () => ipcRenderer.invoke(IpcChannel.PickAndImportMap) as Promise<ImportResult>,
  importMapFile: (file) =>
    ipcRenderer.invoke(
      IpcChannel.ImportMapFile,
      webUtils.getPathForFile(file),
    ) as Promise<ImportResult>,
  cancelMapImport: () => ipcRenderer.invoke(IpcChannel.CancelMapImport) as Promise<void>,
  onMapImportProgress: (listener) => subscribe<number>(IpcChannel.MapImportProgress, listener),

  printSheet: (html, fileName) =>
    ipcRenderer.invoke(IpcChannel.PrintSheet, html, fileName) as Promise<boolean>,
  fetchPortrait: (url) =>
    ipcRenderer.invoke(IpcChannel.FetchPortrait, url) as Promise<ArrayBuffer | undefined>,
};

contextBridge.exposeInMainWorld('maptool', api);
