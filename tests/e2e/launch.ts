import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, type ElectronApplication } from '@playwright/test';

// Chromium's own sandbox cannot start as root, which is how Linux containers usually run.
const SANDBOX_ARGS = process.getuid?.() === 0 ? ['--no-sandbox'] : [];

// Set to test an already packaged application instead of the build in out/.
const PACKAGED = process.env['MAPTOOL_EXECUTABLE'];

const running = new Set<ElectronApplication>();

export async function launch(userData: string): Promise<ElectronApplication> {
  const app = await _electron.launch({
    ...(PACKAGED ? { executablePath: PACKAGED } : {}),
    args: [...(PACKAGED ? [] : ['.']), `--user-data-dir=${userData}`, ...SANDBOX_ARGS],
  });
  running.add(app);
  app.once('close', () => running.delete(app));
  return app;
}

export async function withTemporaryDirectory(
  run: (directory: string) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'maptool-lite-e2e-'));
  try {
    await run(directory);
  } finally {
    // After a failed check the application is still open, and Windows would not let its files go:
    // the clean-up would then hang and hide the real failure behind a timeout.
    await Promise.all([...running].map((app) => app.close()));
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
}
