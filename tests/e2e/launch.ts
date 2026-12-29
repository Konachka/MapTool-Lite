import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, type ElectronApplication } from '@playwright/test';

// Chromium's own sandbox cannot start as root, which is how Linux containers usually run.
const SANDBOX_ARGS = process.getuid?.() === 0 ? ['--no-sandbox'] : [];

// Set to test an already packaged application instead of the build in out/.
const PACKAGED = process.env['MAPTOOL_EXECUTABLE'];

export const launch = (userData: string): Promise<ElectronApplication> =>
  _electron.launch({
    ...(PACKAGED ? { executablePath: PACKAGED } : {}),
    args: [...(PACKAGED ? [] : ['.']), `--user-data-dir=${userData}`, ...SANDBOX_ARGS],
  });

export async function withTemporaryDirectory(
  run: (directory: string) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'maptool-lite-e2e-'));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
}
