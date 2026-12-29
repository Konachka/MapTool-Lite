import { rename } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { hasErrorCode } from './errors';

const HELD_FILE_CODES = ['EPERM', 'EACCES', 'EBUSY'] as const;
const RENAME_RETRY_MS = 250;

/** Antivirus software on Windows briefly holds freshly written files, which blocks the rename. */
export async function renameWhenReleased(
  from: string,
  to: string,
  attemptsLeft = 20,
): Promise<void> {
  try {
    await rename(from, to);
  } catch (error) {
    const held = HELD_FILE_CODES.some((code) => hasErrorCode(error, code));
    if (!held || !attemptsLeft) throw error;
    await delay(RENAME_RETRY_MS);
    await renameWhenReleased(from, to, attemptsLeft - 1);
  }
}
