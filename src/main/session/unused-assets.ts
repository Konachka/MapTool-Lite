import { readdir, rm, stat } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { join, parse } from 'node:path';
import { z } from 'zod';

const TextRow = z.object({ text: z.string() });
const DAY_MS = 24 * 60 * 60 * 1000;

// A reference to a map or picture inside saved JSON; the group is its id.
// Matches "imageId":"<64 hex digits>", also with a space after the colon → (id); rejects "imageId":null and "id":"<64 hex digits>".
// https://regex101.com/?flavor=javascript&regex=%22%28%3F%3AmapId%7CimageId%7CportraitId%29%22%3A%5Cs%2A%22%28%5B0-9a-f%5D%7B64%7D%29%22&flags=g&testString=%22imageId%22%3A%220123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef%22%0A%22imageId%22%3Anull
const REFERENCE = /"(?:mapId|imageId|portraitId)":\s*"([0-9a-f]{64})"/g;

export const referencesIn = (json: string): readonly string[] =>
  [...json.matchAll(REFERENCE)].map(([, id = '']) => id);

/** Every map and picture mentioned anywhere in the campaign, its restore points included. */
export function referencedAssets(databasePath: string): readonly string[] {
  const database = new DatabaseSync(databasePath, { readOnly: true });
  try {
    return database
      .prepare(
        `SELECT state AS text FROM snapshot UNION ALL SELECT changes FROM changes
         UNION ALL SELECT state FROM restore_points`,
      )
      .all()
      .flatMap((row) => referencesIn(TextRow.parse(row).text));
  } finally {
    database.close();
  }
}

/**
 * Frees the space of maps and pictures that nothing mentions. Deleting a scene does not touch
 * them at once, because the deletion can be undone. Fresh ones are spared: they may have been
 * imported a moment before the application was closed.
 */
export async function removeUnusedAssets(
  folders: readonly string[],
  referenced: ReadonlySet<string>,
  now = Date.now(),
): Promise<void> {
  const candidates = await Promise.all(
    folders.map(async (folder) => (await readdir(folder)).map((name) => join(folder, name))),
  );
  await Promise.all(
    candidates
      .flat()
      .filter((path) => !referenced.has(parse(path).name))
      .map(async (path) => {
        const { mtimeMs } = await stat(path);
        if (now - mtimeMs > DAY_MS)
          await rm(path, { recursive: true, force: true, maxRetries: 10 });
      }),
  );
}
