import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { z } from 'zod';
import { IpcChannel } from '@shared/ipc';

/** What the interface may ask of its own window and of the system around it. */
export function registerWindowIpc(): void {
  ipcMain.handle(IpcChannel.SetFullscreen, (event, raw: unknown): void => {
    BrowserWindow.fromWebContents(event.sender)?.setFullScreen(z.boolean().parse(raw));
  });
  ipcMain.handle(IpcChannel.OpenDataFolder, async (): Promise<boolean> => {
    const problem = await shell.openPath(app.getPath('userData'));
    if (problem) console.error('The data folder did not open', problem);
    return !problem;
  });
  ipcMain.on(IpcChannel.FlashWindow, (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (window && !window.isFocused()) window.flashFrame(true);
  });
}
