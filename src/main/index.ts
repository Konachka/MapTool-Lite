import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { GridSchema } from '@shared/grid';
import { IpcChannel, type Bootstrap } from '@shared/ipc';
import { MAP_EXTENSIONS, MapIdSchema, type ImportResult, type MapInfo } from '@shared/maps';
import { SettingsSchema } from '@shared/settings';
import { createMapImporter } from './map-importer';
import { deleteMap, listMaps, removePartialImports, saveGrid } from './map-library';
import { registerMapScheme, serveMaps } from './map-protocol';
import { loadSettings, saveSettings } from './settings-store';
import { createMainWindow } from './window';

const SETTINGS_FILE = 'settings.json';
const MAPS_DIRECTORY = 'maps';

function registerSettingsIpc(settingsPath: string): void {
  ipcMain.handle(IpcChannel.GetBootstrap, async (): Promise<Bootstrap> => ({
    version: app.getVersion(),
    settings: await loadSettings(settingsPath),
  }));
  ipcMain.handle(IpcChannel.SaveSettings, (_event, raw: unknown): void => {
    saveSettings(settingsPath, SettingsSchema.parse(raw));
  });
}

function registerMapsIpc(library: string): void {
  const importer = createMapImporter(library);
  const importFrom = (event: IpcMainInvokeEvent, source: string): Promise<ImportResult> =>
    importer.run(source, (fraction) => {
      if (!event.sender.isDestroyed()) event.sender.send(IpcChannel.MapImportProgress, fraction);
    });

  ipcMain.handle(IpcChannel.ListMaps, (): Promise<readonly MapInfo[]> => listMaps(library));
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
  ipcMain.handle(IpcChannel.SaveGrid, (_event, id: unknown, grid: unknown): void => {
    saveGrid(library, MapIdSchema.parse(id), GridSchema.parse(grid));
  });
  ipcMain.handle(IpcChannel.DeleteMap, async (_event, id: unknown): Promise<void> => {
    await deleteMap(library, MapIdSchema.parse(id));
  });
}

async function start(): Promise<void> {
  try {
    await app.whenReady();
    const userData = app.getPath('userData');
    const library = join(userData, MAPS_DIRECTORY);
    await removePartialImports(library);
    serveMaps(library);
    registerSettingsIpc(join(userData, SETTINGS_FILE));
    registerMapsIpc(library);
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) void createMainWindow();
    });
    await createMainWindow();
  } catch (error) {
    dialog.showErrorBox('MapTool Lite', error instanceof Error ? error.message : String(error));
    app.exit(1);
  }
}

registerMapScheme();
app.on('window-all-closed', () => {
  app.quit();
});

void start();
