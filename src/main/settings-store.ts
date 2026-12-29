import { readFile } from 'node:fs/promises';
import { DEFAULT_SETTINGS, SettingsSchema, type Settings } from '@shared/settings';
import { FileErrorCode, hasErrorCode } from './errors';
import { writeJsonFile } from './json-file';

/** Damaged settings must not stop the application from starting, so they fall back to defaults. */
export async function loadSettings(path: string): Promise<Settings> {
  try {
    return SettingsSchema.parse(JSON.parse(await readFile(path, 'utf8')));
  } catch (error) {
    if (!hasErrorCode(error, FileErrorCode.Missing)) {
      console.warn('Settings are unreadable, using defaults', error);
    }
    return DEFAULT_SETTINGS;
  }
}

export const saveSettings = (path: string, settings: Settings): void => {
  writeJsonFile(path, settings);
};
