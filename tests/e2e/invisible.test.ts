import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import sharp from 'sharp';
import { launch, withTemporaryDirectory } from './launch';
import {
  answerFileDialog,
  canvasOf,
  chooseInMenu,
  createCampaign,
  hoverAt,
  leavePanels,
  openConditions,
  openPanel,
  openTab,
  pick,
  toScreen,
} from './table';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const HERO = 'Артьйом';

async function enter(
  data: string,
  master: Page,
  name: string,
  code: string,
): Promise<readonly [ElectronApplication, Page]> {
  const app = await launch(data);
  const page = await app.firstWindow();
  await page.getByText('Подключиться').first().click();
  await page.getByLabel('Ваше имя').fill(name);
  await page.getByLabel('Адрес Мастера').fill('127.0.0.1');
  await page.getByLabel('Код').fill(code);
  await page.getByRole('button', { name: 'Подключиться' }).click();
  await master.getByRole('button', { name: 'Впустить' }).click();
  await expect(canvasOf(page)).toHaveAttribute('data-pending', '0');
  return [app, page];
}

test('an invisible hero is seen by its owner and the Master only', async () => {
  test.setTimeout(150_000);
  await withTemporaryDirectory(async (directory) => {
    const map = join(directory, 'map.png');
    const tile = `<svg width="100" height="100"><path d="M0 0H100V100" fill="none" stroke="#5f4f38" stroke-width="3"/></svg>`;
    await sharp({ create: { width: 2000, height: 1400, channels: 3, background: '#a08a6a' } })
      .composite([{ input: Buffer.from(tile), tile: true }])
      .png()
      .toFile(map);
    const masterApp = await launch(join(directory, 'master'));
    const master = await masterApp.firstWindow();
    await answerFileDialog(masterApp, map);
    await createCampaign(master, 'Невидимка');
    await master.getByRole('button', { name: 'Добавить карту' }).click();
    await expect(canvasOf(master)).toHaveAttribute('data-pending', '0');
    await openPanel(master, 'left');
    await master.getByRole('button', { name: 'Игроки' }).click();
    const code = (await master.locator('.room-code').textContent()) ?? '';
    await master.keyboard.press('Escape');
    const [annaApp, anna] = await enter(join(directory, 'anna'), master, 'Анна', code);
    const [borisApp, boris] = await enter(join(directory, 'boris'), master, 'Борис', code);

    await openTab(anna, 'Герои');
    await pick(anna, 'Импорт листа', join(FIXTURES, 'lss-monk.json'));
    await anna.locator('.sheet-window-bar').getByRole('button', { name: 'Закрыть' }).click();
    await openTab(master, 'Герои');
    await master.getByRole('button', { name: 'На карту' }).click();
    await openTab(master, 'Бой');
    await master.getByRole('button', { name: 'Добавить всех с карты' }).click();

    await openTab(master, 'Токены');
    await master.locator('.item-list').getByRole('button', { name: HERO }).click();
    await leavePanels(master);
    const [x, y] = await canvasOf(master).evaluate((host: HTMLElement) =>
      [host.dataset['centerX'], host.dataset['centerY']].map(Number),
    );
    if (x === undefined || y === undefined) throw new Error('No view yet');
    await leavePanels(anna);
    await leavePanels(boris);
    await expect.poll(() => hoverAt(anna, x, y)).toBe('movable');
    await expect.poll(() => hoverAt(boris, x, y)).toBe('fixed');

    await anna.mouse.click(...(await toScreen(anna, x, y)), { button: 'right' });
    await (await openConditions(anna)).getByRole('button', { name: 'Невидим' }).click();
    await anna.keyboard.press('Escape');
    await expect(anna.locator('.token-menu')).toBeVisible();
    await anna.keyboard.press('Escape');
    await expect.poll(() => hoverAt(boris, x, y)).toBe('');
    await expect(boris.locator('.battle-order')).toContainText(HERO);
    await expect.poll(() => hoverAt(anna, x, y)).toBe('movable');
    await expect(canvasOf(anna)).toHaveAttribute('title', 'Невидим');
    expect(await hoverAt(master, x, y)).toBe('movable');
    await anna.screenshot({ path: 'test-results/i-anna.png' });
    await boris.screenshot({ path: 'test-results/i-boris.png' });
    await master.screenshot({ path: 'test-results/i-master.png' });

    await test.step('dice in the chosen skin lie on the map of everybody', async () => {
      await chooseInMenu(anna, 'Настройки');
      await anna.getByRole('dialog').getByRole('tab', { name: 'Кубики' }).click();
      await anna.getByRole('group', { name: 'Готовые' }).getByRole('button').nth(3).click();
      await anna.screenshot({ path: 'test-results/i-skins.png' });
      await anna.keyboard.press('Escape');
      await openPanel(anna, 'bottom');
      await anna.getByRole('button', { name: 'к20', exact: true }).click();
      await anna.getByRole('button', { name: 'к6', exact: true }).click();
      await anna.getByRole('button', { name: 'Бросить', exact: true }).click();
      await leavePanels(anna);
      await expect(boris.getByText('1к20+1к6 =')).toBeVisible();
      await boris.screenshot({ path: 'test-results/i-dice.png' });
      await boris.mouse.move(500, 300);
      await boris.mouse.wheel(0, 500);
      await boris.waitForTimeout(300);
      await boris.screenshot({ path: 'test-results/i-dice-far.png' });
    });
    await Promise.all([masterApp.close(), annaApp.close(), borisApp.close()]);
  });
});
