import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { launch, withTemporaryDirectory } from './launch';
import {
  answerFileDialog,
  canvasOf,
  createCampaign,
  drag,
  hoverAt,
  leavePanels,
  openPanel,
  openTab,
  toScreen,
} from './table';

test('areas of spells are put on the map, moved, used and removed', async () => {
  test.setTimeout(120_000);
  await withTemporaryDirectory(async (directory) => {
    const map = join(directory, 'map.png');
    await sharp({ create: { width: 2000, height: 1400, channels: 3, background: '#a08a6a' } })
      .png()
      .toFile(map);
    const masterApp = await launch(join(directory, 'master'));
    const master = await masterApp.firstWindow();
    await answerFileDialog(masterApp, map);
    await createCampaign(master, 'Чары');
    await master.getByRole('button', { name: 'Добавить карту' }).click();
    await expect(canvasOf(master)).toHaveAttribute('data-pending', '0');
    await openPanel(master, 'left');
    await master.getByRole('button', { name: 'Игроки' }).click();
    const code = (await master.locator('.room-code').textContent()) ?? '';
    await master.keyboard.press('Escape');
    await openTab(master, 'Токены');
    await master.getByRole('button', { name: 'Без картинки' }).click();

    const annaApp = await launch(join(directory, 'anna'));
    const anna = await annaApp.firstWindow();
    await anna.getByText('Подключиться').first().click();
    await anna.getByLabel('Ваше имя').fill('Анна');
    await anna.getByLabel('Адрес Мастера').fill('127.0.0.1');
    await anna.getByLabel('Код').fill(code);
    await anna.getByRole('button', { name: 'Подключиться' }).click();
    await master.getByRole('button', { name: 'Впустить' }).click();
    await expect(canvasOf(anna)).toHaveAttribute('data-pending', '0');

    const options = master.locator('.map-options');
    await openPanel(master, 'left');
    await master.getByRole('button', { name: 'Заклинание' }).click();
    await leavePanels(master);
    // Around the new token, which stands in the middle of the map.
    await master.mouse.click(...(await toScreen(master, 1010, 690)));
    await options.getByRole('button', { name: 'Конус' }).click();
    await options.getByLabel('Длина, фт.').fill('30');
    await drag(master, [300, 300], [600, 600]);
    await options.getByRole('button', { name: 'Линия' }).click();
    await options.getByRole('button', { name: 'Синий' }).click();
    await drag(master, [1500, 300], [1500, 900]);
    await options.getByRole('button', { name: 'Куб' }).click();
    await options.getByLabel('Сторона, фт.').fill('15');
    await master.mouse.click(...(await toScreen(master, 450, 1050)));
    await master.mouse.move(...(await toScreen(master, 1250, 1150)));
    await master.waitForTimeout(300);
    await master.screenshot({ path: 'test-results/s-master.png' });

    await test.step('an area is moved by its starting point', async () => {
      await master.keyboard.press('Escape');
      await drag(master, [300, 300], [500, 200]);
      await master.mouse.click(...(await toScreen(master, 350, 330)), { button: 'right' });
      await expect(master.locator('.area-menu')).toHaveCount(0);
      await master.mouse.click(...(await toScreen(master, 650, 350)), { button: 'right' });
      await expect(master.locator('.area-menu')).toContainText('Конус, 30 фт.');
      await master.getByRole('button', { name: 'Убрать область' }).click();
    });

    await test.step('the Master selects everyone inside', async () => {
      await master.mouse.click(...(await toScreen(master, 1150, 850)), { button: 'right' });
      await expect(master.locator('.area-menu')).toContainText('Круг, 20 фт.');
      await master.getByRole('button', { name: 'Выделить токены внутри' }).click();
      await master.keyboard.press('Delete');
      await expect.poll(() => hoverAt(master, 1050, 750)).toBe('');
      await master.keyboard.press('Control+z');
    });

    await test.step('a player sees all of them and removes only her own', async () => {
      await openPanel(anna, 'left');
      await anna.getByRole('button', { name: 'Заклинание' }).click();
      await leavePanels(anna);
      const own = anna.locator('.map-options').getByRole('button', { name: 'Убрать мои' });
      await expect(own).toBeDisabled();
      await anna.mouse.click(...(await toScreen(anna, 800, 1100)));
      await expect(own).toBeEnabled();
      await anna.screenshot({ path: 'test-results/s-anna.png' });
      await anna.mouse.click(...(await toScreen(anna, 1150, 850)), { button: 'right' });
      await expect(anna.locator('.area-menu')).toHaveCount(0);
      await own.click();
      await expect(own).toBeDisabled();
    });

    await openPanel(master, 'left');
    await master.getByRole('button', { name: 'Заклинание' }).click();
    await leavePanels(master);
    await options.getByRole('button', { name: 'Убрать все' }).click();
    await expect(options.getByRole('button', { name: 'Убрать все' })).toBeDisabled();
    await Promise.all([masterApp.close(), annaApp.close()]);
  });
});
