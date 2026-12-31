import { join } from 'node:path';
import { app, BrowserWindow, type WebContents } from 'electron';
import { IpcChannel } from '@shared/ipc';
import type { Settings } from '@shared/settings';

const WINDOW_SIZE = { width: 1280, height: 800, minWidth: 960, minHeight: 600 } as const;
const BACKGROUND = '#18211f';

const PERCENT = 100;
const ZOOM_KEYS: readonly string[] = ['+', '-', '=', '_', '0'];

export const applyInterfaceScale = (contents: WebContents, { interfaceScale }: Settings): void => {
  contents.setZoomFactor(interfaceScale / PERCENT);
};

/** The interface keeps the setting, so it hears about every change, whoever made it. */
function watchFullscreen(window: BrowserWindow): void {
  const report = (fullscreen: boolean) => () => {
    window.webContents.send(IpcChannel.FullscreenChanged, fullscreen);
  };
  window.on('enter-full-screen', report(true));
  window.on('leave-full-screen', report(false));
  window.webContents.on('before-input-event', (event, { type, key, control, isAutoRepeat }) => {
    // The built-in menu would change the size of the interface behind the back of the settings.
    if (control && ZOOM_KEYS.includes(key)) event.preventDefault();
    if (key !== 'F11') return;
    // The built-in menu would answer the same key once more.
    event.preventDefault();
    if (type === 'keyDown' && !isAutoRepeat) window.setFullScreen(!window.isFullScreen());
  });
}

export async function createMainWindow(settings: Settings): Promise<BrowserWindow> {
  const window = new BrowserWindow({
    ...WINDOW_SIZE,
    show: false,
    backgroundColor: BACKGROUND,
    autoHideMenuBar: true,
    // An installed application takes the icon from its own .exe.
    ...(app.isPackaged ? {} : { icon: join(import.meta.dirname, '../../build/icon.png') }),
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  // The window only ever shows our own interface; players' data must not be able to redirect it.
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });
  watchFullscreen(window);
  window.on('focus', () => {
    window.flashFrame(false);
  });
  // Chromium keeps the scale with the page rather than the window, so it needs a loaded page.
  window.webContents.on('dom-ready', () => {
    applyInterfaceScale(window.webContents, settings);
  });
  window.once('ready-to-show', () => {
    window.show();
    if (settings.fullscreen) window.setFullScreen(true);
  });

  const devServerUrl = process.env['ELECTRON_RENDERER_URL'];
  await (devServerUrl
    ? window.loadURL(devServerUrl)
    : window.loadFile(join(import.meta.dirname, '../renderer/index.html')));
  return window;
}
