import { renameSync, writeFileSync } from 'node:fs';

/**
 * Writes beside the target and renames, so a crash mid-write cannot leave half a file.
 * Synchronous on purpose: an asynchronous write is lost when the user changes a setting and
 * closes the window straight away.
 */
export function writeJsonFile(path: string, value: unknown): void {
  const temporaryPath = `${path}.tmp`;
  writeFileSync(temporaryPath, JSON.stringify(value, null, 2), 'utf8');
  renameSync(temporaryPath, path);
}
