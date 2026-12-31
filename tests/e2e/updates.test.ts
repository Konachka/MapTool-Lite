import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { _electron, expect, test, type Page } from '@playwright/test';
import { launch, withTemporaryDirectory } from './launch';

const PACKAGED = process.env['MAPTOOL_EXECUTABLE'];
/** The whole way, with a real installer: only where the program may be left installed. */
const INSTALLER = process.env['MAPTOOL_INSTALLER'];
const EXECUTABLE = 'MapTool Lite.exe';
const runFile = promisify(execFile);
const MEGABYTE = 1024 ** 2;

test('without an installer the program says why it cannot update itself', async () => {
  test.skip(Boolean(PACKAGED), 'only for the development build');
  await withTemporaryDirectory(async (userData) => {
    const app = await launch(userData);
    const page = await app.firstWindow();
    await page.getByRole('button', { name: 'Проверить обновления' }).click();
    await expect(page.getByText('только в установленной программе')).toBeVisible();
    await app.close();
  });
});

/** Makes an application ask a server of this test about new versions, and offers it version 99. */
async function withOffer(
  resources: string,
  installer: Buffer,
  run: () => Promise<void>,
): Promise<void> {
  const settings = join(resources, 'app-update.yml');
  const original = await readFile(settings, 'utf8');
  expect(original).toContain('provider: github');
  const file = process.platform === 'win32' ? 'Setup-99.0.0.exe' : 'Setup-99.0.0.AppImage';
  const sha512 = createHash('sha512').update(installer).digest('base64');
  const description = [
    'version: 99.0.0',
    'files:',
    `  - url: ${file}`,
    `    sha512: ${sha512}`,
    `    size: ${installer.byteLength}`,
    `path: ${file}`,
    `sha512: ${sha512}`,
    "releaseDate: '2027-01-01T00:00:00.000Z'",
  ].join('\n');
  const server = createServer(({ url }, response) => {
    const isKnown = url?.includes(file) === true && !url.includes('.blockmap');
    if (url?.includes('.yml')) response.end(description);
    else response.writeHead(isKnown ? 200 : 404).end(isKnown ? installer : undefined);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  // A listening TCP server always has an address of this kind.
  const { port } = server.address() as AddressInfo;
  const feed = `provider: generic\nurl: http://127.0.0.1:${port}\n`;
  await writeFile(settings, `${feed}updaterCacheDirName: maptool-lite-test\n`);
  try {
    await run();
  } finally {
    await writeFile(settings, original);
    server.close();
  }
}

async function downloadUpdate(page: Page): Promise<void> {
  await expect(page.getByText('Вышла версия 99.0.0')).toBeVisible();
  await page.screenshot({ path: 'test-results/u-available.png' });
  await page.getByRole('button', { name: 'Обновить', exact: true }).click();
  await expect(page.getByText('Версия 99.0.0 готова')).toBeVisible({ timeout: 60_000 });
  await page.screenshot({ path: 'test-results/u-ready.png' });
}

test('a newer version is found and downloaded', async () => {
  test.skip(!PACKAGED, 'only an installed application updates itself');
  const resources = join(dirname(PACKAGED ?? ''), 'resources');
  await withOffer(resources, randomBytes(3 * MEGABYTE), () =>
    withTemporaryDirectory(async (userData) => {
      const app = await launch(userData);
      await downloadUpdate(await app.firstWindow());
      await app.close();
    }),
  );
});

test('the new version replaces the old one and opens', async () => {
  test.skip(!INSTALLER, 'needs the installer, and leaves the program installed');
  test.setTimeout(300_000);
  const installer = INSTALLER ?? '';
  const directory = join(process.env['LOCALAPPDATA'] ?? '', 'Programs', 'maptool-lite-test');
  const executable = join(directory, EXECUTABLE);
  const settings = join(directory, 'resources', 'app-update.yml');
  await runFile(installer, ['/S', `/D=${directory}`]);
  await expect.poll(() => existsSync(settings), { timeout: 60_000 }).toBe(true);

  const isRunning = async (): Promise<boolean> =>
    (await runFile('tasklist', ['/FI', `IMAGENAME eq ${EXECUTABLE}`])).stdout.includes(EXECUTABLE);
  await withOffer(join(directory, 'resources'), await readFile(installer), async () => {
    const app = await _electron.launch({ executablePath: executable });
    const page = await app.firstWindow();
    await downloadUpdate(page);
    const closed = app.waitForEvent('close');
    await page.getByRole('button', { name: 'Перезапустить и обновить' }).click();
    await closed;
    // The settings changed by this test come back only when every file is written anew.
    await expect
      .poll(() => readFile(settings, 'utf8').catch(() => ''), { timeout: 120_000 })
      .toContain('provider: github');
    await expect.poll(isRunning, { timeout: 60_000 }).toBe(true);
  });
  await runFile('taskkill', ['/F', '/T', '/IM', EXECUTABLE]);
});
