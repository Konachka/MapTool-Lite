import { join } from 'node:path';
import { app, BrowserWindow } from 'electron';

const WINDOW_SIZE = { width: 1280, height: 800, minWidth: 960, minHeight: 600 } as const;
const BACKGROUND = '#18211f';

export async function createMainWindow(): Promise<BrowserWindow> {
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
  window.once('ready-to-show', () => {
    window.show();
  });

  const devServerUrl = process.env['ELECTRON_RENDERER_URL'];
  await (devServerUrl
    ? window.loadURL(devServerUrl)
    : window.loadFile(join(import.meta.dirname, '../renderer/index.html')));
  return window;
}
