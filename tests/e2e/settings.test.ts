import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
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
  pick,
  toScreen,
} from './table';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');

const zoomOf = (app: ElectronApplication): Promise<number | undefined> =>
  app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]?.webContents.getZoomFactor(),
  );

const openSettings = async (page: Page, section: string): Promise<void> => {
  await page.getByRole('button', { name: 'Настройки' }).click();
  await page.getByRole('dialog').getByRole('tab', { name: section }).click();
};

const makeMap = (path: string) =>
  sharp({ create: { width: 2000, height: 2000, channels: 3, background: '#a08a6a' } })
    .png()
    .toFile(path);

async function startGame(app: ElectronApplication, page: Page, map: string): Promise<void> {
  await answerFileDialog(app, map);
  await createCampaign(page, 'Проба');
  await page.getByRole('button', { name: 'Добавить карту' }).click();
  await expect(canvasOf(page)).toHaveAttribute('data-pending', '0');
}

/** Counts sounds in the page and requests to flash the window. */
async function countSignals(
  app: ElectronApplication,
  page: Page,
): Promise<() => Promise<number[]>> {
  await app.evaluate(({ ipcMain }) => {
    process.env['TEST_FLASHES'] = '0';
    ipcMain.on('window:flash', () => {
      process.env['TEST_FLASHES'] = String(Number(process.env['TEST_FLASHES']) + 1);
    });
  });
  await page.evaluate(() => {
    document.body.dataset['sounds'] = '0';
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        document.body.dataset['sounds'] = String(Number(document.body.dataset['sounds']) + 1);
      }
    };
  });
  return async () => [
    await page.evaluate(() => Number(document.body.dataset['sounds'])),
    await app.evaluate(() => Number(process.env['TEST_FLASHES'])),
  ];
}

test('settings apply at once and survive a restart', async () => {
  await withTemporaryDirectory(async (directory) => {
    const data = join(directory, 'data');
    const map = join(directory, 'map.png');
    await makeMap(map);
    const first = await launch(data);
    const page = await first.firstWindow();
    await openSettings(page, 'Общие');
    await page.getByLabel('Ваше имя в игре').fill('Анна');
    const slider = page.getByLabel('Размер интерфейса');
    await test.step('the size waits until the slider is released', async () => {
      const box = await slider.boundingBox();
      if (!box) throw new Error('The slider is not on screen');
      await page.mouse.move(box.x + box.width / 4, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 4 });
      await expect(page.locator('output')).toHaveText('150%');
      expect(await zoomOf(first)).toBe(1);
      await page.mouse.up();
      await expect.poll(() => zoomOf(first)).toBeCloseTo(1.5);
    });
    // At this size the window is a whole number of CSS pixels wide, which `leavePanels` relies on.
    await slider.fill('80');
    await expect.poll(() => zoomOf(first)).toBeCloseTo(0.8);
    await page.getByRole('tab', { name: 'Карта' }).click();
    await page.getByRole('button', { name: 'Метры' }).click();
    await first.close();

    const second = await launch(data);
    const again = await second.firstWindow();
    await expect(again.getByText('Играть Мастером')).toBeVisible();
    expect(await zoomOf(second)).toBeCloseTo(0.8);

    await startGame(second, again, map);
    await openPanel(again, 'left');
    await again.getByRole('button', { name: 'Линейка' }).click();
    await leavePanels(again);
    await again.mouse.move(...(await toScreen(again, 550, 550)));
    await again.mouse.down();
    await again.mouse.move(...(await toScreen(again, 850, 650)), { steps: 5 });
    await expect(again.getByText('4,5 м')).toBeVisible();
    await again.mouse.up();

    // The first Esc puts the ruler away, the next one opens the menu.
    await again.keyboard.press('Escape');
    await chooseInMenu(again, 'Настройки');
    await again.getByRole('dialog').getByRole('tab', { name: 'Карта' }).click();
    await expect(again.getByRole('button', { name: 'Метры' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await again.getByRole('tab', { name: 'Общие' }).click();
    await again.getByRole('button', { name: 'Вернуть обычные настройки' }).click();
    await again.getByRole('button', { name: 'Вернуть', exact: true }).click();
    await expect.poll(() => zoomOf(second)).toBe(1);
    const [host, canvas] = [canvasOf(again), canvasOf(again).locator('canvas')];
    await expect.poll(() => canvas.boundingBox()).toEqual(await host.boundingBox());
    await expect(again.getByLabel('Ваше имя в игре')).toHaveValue('Анна');
    await again.getByRole('tab', { name: 'Карта' }).click();
    await expect(again.getByRole('button', { name: 'Футы' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await second.close();
  });
});

test('a knock calls the Game Master, a turn calls its player', async () => {
  test.setTimeout(120_000);
  await withTemporaryDirectory(async (directory) => {
    const map = join(directory, 'map.png');
    await makeMap(map);
    const masterApp = await launch(join(directory, 'master'));
    const master = await masterApp.firstWindow();
    await startGame(masterApp, master, map);
    const masterSignals = await countSignals(masterApp, master);
    await openPanel(master, 'left');
    await master.getByRole('button', { name: 'Игроки' }).click();
    const code = (await master.locator('.room-code').textContent()) ?? '';
    await master.keyboard.press('Escape');

    const playerApp = await launch(join(directory, 'player'));
    const player = await playerApp.firstWindow();
    await player.getByText('Подключиться').first().click();
    await player.getByLabel('Ваше имя').fill('Анна');
    await player.getByLabel('Адрес Мастера').fill('127.0.0.1');
    await player.getByLabel('Код').fill(code);
    await player.getByRole('button', { name: 'Подключиться' }).click();
    await expect(master.getByText('Анна хочет войти в игру')).toBeVisible();
    await expect.poll(masterSignals).toEqual([1, 1]);
    await master.getByRole('button', { name: 'Впустить' }).click();
    await expect(canvasOf(player)).toHaveAttribute('data-pending', '0');
    const playerSignals = await countSignals(playerApp, player);

    await openPanel(player, 'right');
    await pick(player, 'Импорт листа', join(FIXTURES, 'lss-monk.json'));
    await leavePanels(player);
    await openTab(master, 'Герои');
    await master.getByRole('button', { name: 'На карту' }).click();
    await openTab(master, 'Бой');
    await master.getByRole('button', { name: 'Добавить всех с карты' }).click();
    await player.getByRole('button', { name: 'Бросить инициативу' }).click();
    const bar = master.locator('.battle-bar');
    await bar.getByRole('button', { name: 'Начать бой' }).click();
    await expect(player.getByText('Ваш ход!')).toBeVisible();
    await expect.poll(playerSignals).toEqual([1, 1]);
    await player.getByRole('button', { name: 'Закончить ход' }).click();
    await expect(bar.getByText('Раунд 2')).toBeVisible();
    await expect.poll(playerSignals).toEqual([2, 2]);
    expect(await masterSignals()).toEqual([1, 1]);
    await Promise.all([masterApp.close(), playerApp.close()]);
  });
});
