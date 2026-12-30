import { join } from 'node:path';
import { app, BrowserWindow, dialog } from 'electron';
import { registerAssetScheme } from './asset-protocol';
import { registerIpc } from './ipc';
import { loadSettings } from './settings-store';
import { appPaths, prepareStorage } from './storage';
import { createMainWindow } from './window';

registerAssetScheme();
// A second copy may run, to play both the Master and a player on one computer, but only the first
// one tidies up: it could otherwise delete what the other is working with.
const isFirstCopy = app.requestSingleInstanceLock();

async function start(): Promise<void> {
  try {
    await app.whenReady();
    const paths = appPaths(app.getPath('userData'));
    await prepareStorage(paths, isFirstCopy);
    const settingsPath = join(app.getPath('userData'), 'settings.json');
    const { closeSession } = registerIpc(paths, settingsPath);
    const openWindow = async (): Promise<void> => {
      await createMainWindow(await loadSettings(settingsPath));
    };
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) void openWindow();
    });
    app.on('before-quit', (event) => {
      const closing = closeSession();
      if (!closing) return;
      event.preventDefault();
      void quitAfter(closing);
    });
    await openWindow();
  } catch (error) {
    dialog.showErrorBox('MapTool Lite', error instanceof Error ? error.message : String(error));
    app.exit(1);
  }
}

/** The campaign is already saved by then; this folds its journal and says goodbye to players. */
async function quitAfter(closing: Promise<void>): Promise<void> {
  try {
    await closing;
  } catch (error) {
    console.error('The game did not close cleanly', error);
  }
  app.quit();
}

app.on('window-all-closed', () => {
  app.quit();
});

void start();
