import { app, dialog, ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { z } from 'zod';
import type {
  CampaignListItem,
  InvitationResult,
  OpenResult,
  RestorePoint,
} from '@shared/campaigns';
import { DEFAULT_PORT } from '@shared/game/protocol';
import { IdSchema } from '@shared/game/state';
import type { ImageResult } from '@shared/images';
import { IpcChannel, type Bootstrap } from '@shared/ipc';
import { MAP_EXTENSIONS, type ImportResult } from '@shared/maps';
import { SettingsSchema } from '@shared/settings';
import { serveAssets } from './asset-protocol';
import { registerCreatureIpc } from './creature-ipc';
import { CreatureLibrary } from './creature-library';
import { registerFilesIpc } from './files-ipc';
import { loadIdentity } from './identity';
import { saveHandoutImage, saveImage } from './image-store';
import { createMapImporter, type MapImporter } from './map-importer';
import { readMap } from './map-library';
import { hostAddresses, parseAddress } from './session/addresses';
import { localAssets } from './session/asset-source';
import {
  createCampaign,
  deleteCampaign,
  listCampaigns,
  openCampaign,
} from './session/campaign-library';
import { problemOf } from './session/campaign-store';
import {
  hostGame,
  joinGame,
  type GameSession,
  type HostedSession,
  type SessionListener,
} from './session/game-session';
import { loadSettings, saveSettings } from './settings-store';
import type { AppPaths } from './storage';
import { registerTransferIpc } from './transfer-ipc';
import { registerUpdates } from './updates';
import { applyInterfaceScale } from './window';
import { registerWindowIpc } from './window-ipc';

const NameSchema = z.string().trim().min(1).max(200);
const JoinRequestSchema = z.object({
  address: z.string().max(200),
  code: z.string().trim().max(20),
  name: z.string().trim().min(1).max(40),
});
const ImageDataSchema = z.instanceof(ArrayBuffer);

type RunningSession =
  | { readonly role: 'master'; readonly game: HostedSession; readonly campaignId: string }
  | { readonly role: 'player'; readonly game: GameSession };

const listenerFor = (window: WebContents): SessionListener => ({
  onMessage: (message) => {
    if (!window.isDestroyed()) window.send(IpcChannel.SessionMessage, message);
  },
  onStatus: (status) => {
    if (!window.isDestroyed()) window.send(IpcChannel.SessionStatus, status);
  },
});

/** Connects the window to the rest of the application. There is at most one running game. */
export function registerIpc(
  paths: AppPaths,
  settingsPath: string,
): {
  /** Undefined when there is nothing to close. */
  readonly closeSession: () => Promise<void> | undefined;
} {
  let running: RunningSession | undefined;

  const closeSession = (): Promise<void> | undefined => {
    const closing = running?.game.close();
    running = undefined;
    return closing;
  };
  const hosted = (): HostedSession => {
    if (running?.role !== 'master')
      throw new Error('Only the Master of a running game can do this');
    return running.game;
  };

  serveAssets((asset) =>
    (running?.role === 'player' ? running.game.assets : localAssets(paths.assets))(asset),
  );

  ipcMain.handle(IpcChannel.GetBootstrap, async (): Promise<Bootstrap> => ({
    version: app.getVersion(),
    settings: await loadSettings(settingsPath),
  }));
  ipcMain.handle(IpcChannel.SaveSettings, (event, raw: unknown): void => {
    const settings = SettingsSchema.parse(raw);
    // Before saving, so that a full disk does not get in the way.
    applyInterfaceScale(event.sender, settings);
    saveSettings(settingsPath, settings);
  });

  ipcMain.handle(IpcChannel.ListCampaigns, (): Promise<readonly CampaignListItem[]> =>
    listCampaigns(paths.campaigns),
  );
  ipcMain.handle(IpcChannel.CreateCampaign, (_event, name: unknown): Promise<string> =>
    createCampaign(paths.campaigns, NameSchema.parse(name)),
  );
  ipcMain.handle(IpcChannel.DeleteCampaign, async (_event, raw: unknown): Promise<void> => {
    const id = IdSchema.parse(raw);
    if (running?.role === 'master' && running.campaignId === id) await closeSession();
    await deleteCampaign(paths.campaigns, id);
  });
  ipcMain.handle(IpcChannel.OpenCampaign, async (event, raw: unknown): Promise<OpenResult> => {
    const id = IdSchema.parse(raw);
    await closeSession();
    const [{ roomCode }, settings] = await Promise.all([
      loadIdentity(paths.identity),
      loadSettings(settingsPath),
    ]);
    try {
      const { store, state, recovered } = openCampaign(paths.campaigns, id);
      const game = hostGame({
        store,
        state,
        masterName: settings.language === 'ru' ? 'Мастер' : 'Game Master',
        assetsDirectory: paths.assets,
        readMap: (mapId) => readMap(paths.maps, mapId),
        saveImage: (data) => saveImage(paths.images, data),
        code: roomCode,
        port: DEFAULT_PORT,
        addresses: () => hostAddresses(),
        listener: listenerFor(event.sender),
      });
      running = { role: 'master', campaignId: id, game };
      return { status: 'opened', recovered };
    } catch (error) {
      console.error(`Campaign ${id} did not open`, error);
      return { status: 'failed', reason: problemOf(error) };
    }
  });

  ipcMain.handle(IpcChannel.JoinGame, async (event, raw: unknown): Promise<boolean> => {
    const { address, ...request } = JoinRequestSchema.parse(raw);
    const target = parseAddress(address, DEFAULT_PORT);
    if (!target) return false;
    await closeSession();
    const { playerKey } = await loadIdentity(paths.identity);
    running = {
      role: 'player',
      game: joinGame({
        ...request,
        ...target,
        key: playerKey,
        cacheDirectory: paths.cache,
        listener: listenerFor(event.sender),
      }),
    };
    return true;
  });
  ipcMain.handle(IpcChannel.LeaveGame, async (): Promise<void> => {
    await closeSession();
  });
  ipcMain.on(IpcChannel.SendToSession, (_event, message: unknown) => {
    running?.game.send(message);
  });
  ipcMain.handle(IpcChannel.SaveImage, (_event, raw: unknown): Promise<string> => {
    if (!running) throw new Error('There is no game to add a picture to');
    return running.game.saveImage(new Uint8Array(ImageDataSchema.parse(raw)));
  });

  ipcMain.handle(
    IpcChannel.SaveHandoutImage,
    async (_event, raw: unknown): Promise<ImageResult> => {
      if (running?.role !== 'master') throw new Error('Only the Master has pictures to show');
      return saveHandoutImage(paths.images, new Uint8Array(ImageDataSchema.parse(raw)));
    },
  );

  ipcMain.handle(IpcChannel.InvitePlayers, (): Promise<InvitationResult> => hosted().invite());
  ipcMain.handle(IpcChannel.StopInviting, (): Promise<void> => hosted().stopInviting());
  ipcMain.handle(IpcChannel.ListRestorePoints, (): readonly RestorePoint[] =>
    hosted().restorePoints(),
  );
  ipcMain.handle(IpcChannel.AddRestorePoint, (_event, name: unknown): void => {
    hosted().addRestorePoint(NameSchema.parse(name));
  });
  ipcMain.handle(IpcChannel.OpenRestorePoint, (_event, id: unknown): void => {
    hosted().openRestorePoint(z.int().parse(id));
  });

  const importer = createMapImporter(paths.maps);
  registerMapImport(importer);
  const creatures = new CreatureLibrary(paths);
  registerCreatureIpc(creatures, paths.images);
  registerTransferIpc({ paths, importer, creatures, currentState: () => hosted().state() });
  registerFilesIpc();
  registerWindowIpc();
  registerUpdates();
  return { closeSession };
}

function registerMapImport(importer: MapImporter): void {
  const importFrom = (event: IpcMainInvokeEvent, source: string): Promise<ImportResult> =>
    importer.run(source, (fraction) => {
      if (!event.sender.isDestroyed()) event.sender.send(IpcChannel.MapImportProgress, fraction);
    });

  ipcMain.handle(IpcChannel.PickAndImportMap, async (event): Promise<ImportResult> => {
    const { filePaths } = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'PNG, JPEG', extensions: [...MAP_EXTENSIONS] }],
    });
    const [source] = filePaths;
    return source ? importFrom(event, source) : { status: 'cancelled' };
  });
  ipcMain.handle(IpcChannel.ImportMapFile, (event, raw: unknown): Promise<ImportResult> =>
    importFrom(event, z.string().parse(raw)),
  );
  ipcMain.handle(IpcChannel.CancelMapImport, (): void => {
    importer.cancel();
  });
}
