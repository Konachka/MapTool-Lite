import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { launch, withTemporaryDirectory } from './launch';
import {
  answerFileDialog,
  canvasOf,
  chooseInMenu,
  createCampaign,
  leavePanels,
  openPanel,
  openTab,
} from './table';

test('players see a new map once it is loaded and come back with one click', async () => {
  test.setTimeout(120_000);
  await withTemporaryDirectory(async (directory) => {
    const paint = async (name: string, background: string): Promise<string> => {
      const path = join(directory, name);
      await sharp({ create: { width: 2000, height: 1400, channels: 3, background } })
        .png()
        .toFile(path);
      return path;
    };
    const first = await paint('first.png', '#a08a6a');
    const second = await paint('second.png', '#6a8aa0');
    const masterApp = await launch(join(directory, 'master'));
    const master = await masterApp.firstWindow();
    await answerFileDialog(masterApp, first);
    await createCampaign(master, 'Две карты');
    await master.getByRole('button', { name: 'Добавить карту' }).click();
    await expect(canvasOf(master)).toHaveAttribute('data-pending', '0');
    await openPanel(master, 'left');
    await master.getByRole('button', { name: 'Игроки' }).click();
    const code = (await master.locator('.room-code').textContent()) ?? '';
    await master.keyboard.press('Escape');

    const annaApp = await launch(join(directory, 'anna'));
    const anna = await annaApp.firstWindow();
    await anna.getByText('Подключиться').first().click();
    await anna.getByLabel('Ваше имя').fill('Анна');
    await anna.getByLabel('Адрес Мастера').fill('127.0.0.1');
    await anna.getByLabel('Код').fill(code);
    await anna.getByRole('button', { name: 'Подключиться' }).click();
    await master.getByRole('button', { name: 'Впустить' }).click();
    await expect(canvasOf(anna)).toHaveAttribute('data-pending', '0');
    const curtain = anna.getByText('Карта загружается…');
    const notice = master.locator('.loading-notice');
    await expect(curtain).toBeHidden();
    await expect(notice).toBeHidden();

    await test.step('a slow player holds nobody and sees no half of a map', async () => {
      await anna.evaluate(() => {
        const load = window.fetch.bind(window);
        const opened = new Promise((resolve) => {
          window.addEventListener('test-open', resolve, { once: true });
        });
        window.fetch = async (...request) => {
          await opened;
          return load(...request);
        };
      });
      await answerFileDialog(masterApp, second);
      await openTab(master, 'Карты');
      await master.getByRole('button', { name: 'Добавить карту' }).click();
      await expect(curtain).toBeVisible();
      await expect(notice).toContainText('Анна');
      await expect(notice).toContainText('загружает');
      await expect(canvasOf(master)).toHaveAttribute('data-pending', '0');
      await leavePanels(master);
      await anna.screenshot({ path: 'test-results/l-anna.png' });
      await master.screenshot({ path: 'test-results/l-master.png' });
      await anna.evaluate(() => window.dispatchEvent(new Event('test-open')));
      await expect(curtain).toBeHidden();
      await expect(notice).toContainText('Карта загружена у всех');
      await expect(notice).toBeHidden();
    });

    await test.step('the last game is one click away', async () => {
      await leavePanels(anna);
      await anna.keyboard.press('Escape');
      await anna.screenshot({ path: 'test-results/l-menu.png' });
      await anna.keyboard.press('Escape');
      await expect(anna.getByRole('dialog')).toHaveCount(0);
      await chooseInMenu(anna, 'Выйти в меню');
      await anna.getByText('Подключиться').first().click();
      await anna.screenshot({ path: 'test-results/l-recent.png' });
      await anna.getByRole('button', { name: 'Две карты 127.0.0.1' }).click();
      await expect(canvasOf(anna)).toHaveAttribute('data-pending', '0');
    });
    await Promise.all([masterApp.close(), annaApp.close()]);
  });
});
