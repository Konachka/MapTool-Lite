import { renameSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { DEFAULT_SETTINGS, SettingsSchema, type Settings } from '@shared/settings';

const MISSING_FILE_CODE = 'ENOENT';

const isMissingFile = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === MISSING_FILE_CODE;

/** Damaged settings must not stop the application from starting, so they fall back to defaults. */
export async function loadSettings(path: string): Promise<Settings> {
  try {
    return SettingsSchema.parse(JSON.parse(await readFile(path, 'utf8')));
  } catch (error) {
    if (!isMissingFile(error)) console.warn('Settings are unreadable, using defaults', error);
    return DEFAULT_SETTINGS;
  }
}

/**
 * Writes beside the target and renames, so a crash mid-write cannot leave half a file.
 * Synchronous on purpose: an asynchronous write is lost when the user changes a setting and
 * closes the window straight away.
 */
export function saveSettings(path: string, settings: Settings): void {
  const temporaryPath = `${path}.tmp`;
  writeFileSync(temporaryPath, JSON.stringify(settings, null, 2), 'utf8');
  renameSync(temporaryPath, path);
}
