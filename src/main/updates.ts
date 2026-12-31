import { app, BrowserWindow, ipcMain } from 'electron';
import electronUpdater, { type AppUpdater } from 'electron-updater';
import { IpcChannel } from '@shared/ipc';
import type { UpdateStatus } from '@shared/updates';

const PERCENT = 100;

/**
 * Looks for a newer release on GitHub, downloads it and starts its installer. Each step waits for
 * the user: nothing may be downloaded or restarted in the middle of a game.
 */
export function registerUpdates(): void {
  let current: UpdateStatus = { status: app.isPackaged ? 'idle' : 'unsupported' };
  let updater: AppUpdater | undefined;

  const report = (next: UpdateStatus): void => {
    current = next;
    BrowserWindow.getAllWindows().forEach(({ webContents }) => {
      webContents.send(IpcChannel.UpdateStatus, next);
    });
  };

  // Created on demand: outside an installed application it has nothing to read its settings from.
  const prepare = (): AppUpdater => {
    if (updater) return updater;
    const { autoUpdater } = electronUpdater;
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.on('download-progress', ({ percent }) => {
      if (current.status !== 'downloading') return;
      // A large file reports many times a second; whole percents are enough for the eye.
      const fraction = Math.floor(percent) / PERCENT;
      if (fraction !== current.fraction) report({ ...current, fraction });
    });
    // Every failure also rejects the call that led to it, where it is handled.
    autoUpdater.on('error', (error) => {
      console.warn('The updater reports a problem', error);
    });
    updater = autoUpdater;
    return autoUpdater;
  };

  const check = async (): Promise<void> => {
    if (['unsupported', 'checking', 'downloading', 'ready'].includes(current.status)) return;
    report({ status: 'checking' });
    try {
      const result = await prepare().checkForUpdates();
      report(
        result?.isUpdateAvailable
          ? { status: 'available', version: result.updateInfo.version }
          : { status: 'latest' },
      );
    } catch (error) {
      console.warn('No answer about new versions', error);
      report({ status: 'failed', during: 'check' });
    }
  };

  const download = async (): Promise<void> => {
    if (current.status !== 'available') return;
    const { version } = current;
    report({ status: 'downloading', version, fraction: 0 });
    try {
      await prepare().downloadUpdate();
      report({ status: 'ready', version });
    } catch (error) {
      console.warn('The new version was not downloaded', error);
      report({ status: 'failed', during: 'download' });
    }
  };

  ipcMain.handle(IpcChannel.GetUpdateStatus, (): UpdateStatus => current);
  ipcMain.handle(IpcChannel.CheckForUpdate, check);
  ipcMain.handle(IpcChannel.DownloadUpdate, download);
  ipcMain.handle(IpcChannel.InstallUpdate, (): void => {
    // Without questions from the installer, and back into the application afterwards.
    if (current.status === 'ready') prepare().quitAndInstall(true, true);
  });
}
