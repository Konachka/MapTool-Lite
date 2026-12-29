import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, expect, test, type ElectronApplication } from '@playwright/test';

// Chromium's own sandbox cannot start as root, which is how Linux containers usually run.
const SANDBOX_ARGS = process.getuid?.() === 0 ? ['--no-sandbox'] : [];

const launch = (userData: string): Promise<ElectronApplication> =>
  _electron.launch({ args: ['.', `--user-data-dir=${userData}`, ...SANDBOX_ARGS] });

test('starts in Russian and remembers the chosen language', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'maptool-lite-e2e-'));
  try {
    const first = await launch(userData);
    const page = await first.firstWindow();
    await expect(page.getByText('Создать игру')).toBeVisible();
    await page.screenshot({ path: 'test-results/start-ru.png' });
    expect(await page.evaluate(() => 'require' in window)).toBe(false);
    await page.getByLabel('English').check();
    await expect(page.getByText('Create a game')).toBeVisible();
    await first.close();

    const second = await launch(userData);
    await expect((await second.firstWindow()).getByText('Create a game')).toBeVisible();
    await second.close();
  } finally {
    await rm(userData, { recursive: true, force: true });
  }
});
