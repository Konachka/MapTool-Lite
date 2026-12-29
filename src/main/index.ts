import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { IpcChannel, type Bootstrap } from '@shared/ipc';
import { SettingsSchema } from '@shared/settings';
import { loadSettings, saveSettings } from './settings-store';
import { createMainWindow } from './window';

const SETTINGS_FILE = 'settings.json';

function registerIpc(): void {
  const settingsPath = join(app.getPath('userData'), SETTINGS_FILE);
  ipcMain.handle(IpcChannel.GetBootstrap, async (): Promise<Bootstrap> => ({
    version: app.getVersion(),
    settings: await loadSettings(settingsPath),
  }));
  ipcMain.handle(IpcChannel.SaveSettings, (_event, raw: unknown): void => {
    saveSettings(settingsPath, SettingsSchema.parse(raw));
  });
}

async function start(): Promise<void> {
  try {
    await app.whenReady();
    registerIpc();
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) void createMainWindow();
    });
    await createMainWindow();
  } catch (error) {
    dialog.showErrorBox('MapTool Lite', error instanceof Error ? error.message : String(error));
    app.exit(1);
  }
}

app.on('window-all-closed', () => {
  app.quit();
});

void start();
