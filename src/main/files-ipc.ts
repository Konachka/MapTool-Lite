import { ipcMain } from 'electron';
import { z } from 'zod';
import { IpcChannel } from '@shared/ipc';
import { MAX_IMAGE_UPLOAD } from './session/network-server';

const MAX_FILE_NAME = 100;
const FALLBACK_NAME = 'document';
const PORTRAIT_HOST = 'longstoryshort.app';
const PORTRAIT_TIMEOUT_MS = 10_000;

// Characters that Windows does not allow in file names. "Ива: маг" → "Ива_ маг"; "Ива" is unchanged.
// https://regex101.com/?flavor=javascript&regex=%5B%3C%3E%3A%22%2F%5C%5C%7C%3F%2A%5Cp%7BC%7D%5D&flags=gu&testString=%D0%98%D0%B2%D0%B0%3A%20%D0%BC%D0%B0%D0%B3%0A%D0%98%D0%B2%D0%B0
const FORBIDDEN_IN_FILE_NAME = /[<>:"/\\|?*\p{C}]/gu;

export const safeFileName = (name: string): string =>
  name.replace(FORBIDDEN_IN_FILE_NAME, '_').slice(0, MAX_FILE_NAME).trim() || FALLBACK_NAME;

/** Only the site that sheets are exported from: a file must not make us call anywhere else. */
const isPortraitUrl = (text: string): boolean => {
  const url = URL.parse(text);
  if (url?.protocol !== 'https:') return false;
  return url.hostname === PORTRAIT_HOST || url.hostname.endsWith(`.${PORTRAIT_HOST}`);
};

async function fetchPortrait(url: string): Promise<ArrayBuffer | undefined> {
  if (!isPortraitUrl(url)) return undefined;
  try {
    const response = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(PORTRAIT_TIMEOUT_MS),
    });
    if (!response.ok) return undefined;
    const data = await response.arrayBuffer();
    return data.byteLength <= MAX_IMAGE_UPLOAD ? data : undefined;
  } catch (error) {
    // The character is worth importing without a portrait too.
    console.warn('The portrait could not be downloaded', error);
    return undefined;
  }
}

export function registerFilesIpc(): void {
  ipcMain.handle(
    IpcChannel.FetchPortrait,
    (_event, url: unknown): Promise<ArrayBuffer | undefined> =>
      fetchPortrait(z.string().parse(url)),
  );
}
