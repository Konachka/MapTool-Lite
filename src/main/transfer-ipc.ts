import { randomUUID } from 'node:crypto';
import { basename, extname, join } from 'node:path';
import { app, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { ARCHIVE_EXTENSION, type TransferResult } from '@shared/campaigns';
import { repairState } from '@shared/game/repair-state';
import { CAMPAIGN_KEY, type GameState } from '@shared/game/state';
import { IpcChannel } from '@shared/ipc';
import type { MapInfo } from '@shared/maps';
import { CampaignArchiveError, exportCampaign, importCampaign } from './campaign-archive';
import type { CreatureLibrary } from './creature-library';
import { safeFileName } from './files-ipc';
import type { MapImporter } from './map-importer';
import { createCampaign } from './session/campaign-library';
import type { AppPaths } from './storage';

interface TransferOptions {
  readonly paths: AppPaths;
  /** The running game, if this window is its Master. */
  readonly currentState: () => GameState;
  readonly importer: MapImporter;
  readonly creatures: CreatureLibrary;
}

/** Carries the reason of a failed map to the archive code, which decides what it means. */
class MapRejectedError extends Error {
  override readonly name = 'MapRejectedError';

  constructor(readonly reason: string) {
    super(`A map of the campaign was rejected: ${reason}`);
  }
}

const FILTERS = [{ name: 'MapTool Lite', extensions: [ARCHIVE_EXTENSION] }];

export function registerTransferIpc({
  paths,
  currentState,
  importer,
  creatures,
}: TransferOptions): void {
  let running: AbortController | undefined;

  const transfer = async (
    event: IpcMainInvokeEvent,
    work: (onProgress: (fraction: number) => void, signal: AbortSignal) => Promise<void>,
  ): Promise<TransferResult> => {
    const controller = new AbortController();
    running = controller;
    try {
      await work((fraction) => {
        if (!event.sender.isDestroyed()) event.sender.send(IpcChannel.TransferProgress, fraction);
      }, controller.signal);
      return { status: 'done' };
    } catch (error) {
      if (controller.signal.aborted) return { status: 'cancelled' };
      console.error('The campaign was not transferred', error);
      const reason = error instanceof CampaignArchiveError ? error.reason : 'unknown';
      return { status: 'failed', reason };
    } finally {
      running = undefined;
    }
  };

  const importMap = async (
    source: string,
    onProgress: (fraction: number) => void,
  ): Promise<MapInfo> => {
    const result = await importer.run(source, onProgress);
    if (result.status === 'imported') return result.map;
    throw new MapRejectedError(result.status === 'failed' ? result.reason : result.status);
  };

  ipcMain.handle(IpcChannel.ExportCampaign, async (event): Promise<TransferResult> => {
    const state = currentState();
    const name = safeFileName(state.campaign[CAMPAIGN_KEY]?.name ?? '');
    const { filePath, canceled } = await dialog.showSaveDialog({
      defaultPath: join(app.getPath('documents'), `${name}.${ARCHIVE_EXTENSION}`),
      filters: FILTERS,
    });
    if (canceled || !filePath) return { status: 'cancelled' };
    const source = { state, mapsDirectory: paths.maps, imagesDirectory: paths.images };
    return transfer(event, (onProgress, signal) =>
      exportCampaign(source, filePath, onProgress, signal),
    );
  });

  ipcMain.handle(IpcChannel.ImportCampaign, async (event): Promise<TransferResult> => {
    const { filePaths } = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: FILTERS,
    });
    const [source] = filePaths;
    if (!source) return { status: 'cancelled' };
    return transfer(event, async (onProgress, signal) => {
      signal.addEventListener('abort', () => {
        importer.cancel();
      });
      const target = { mapsDirectory: paths.maps, imagesDirectory: paths.images, importMap };
      const state = await importCampaign(source, target, onProgress, signal);
      const name = basename(source, extname(source));
      const repaired = repairState(state, {
        id: randomUUID(),
        name,
        activeSceneId: null,
        curtain: false,
      });
      await createCampaign(paths.campaigns, name, () => repaired);
      try {
        creatures.addUnknown(Object.values(repaired.creatures));
      } catch (error) {
        // The campaign itself is in place and can be played.
        console.warn('The creatures of the campaign did not get into the library', error);
      }
    });
  });

  ipcMain.handle(IpcChannel.CancelTransfer, (): void => {
    running?.abort();
  });
}
