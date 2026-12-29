import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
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
  pick,
  toScreen,
} from './table';

const MAP = { width: 2800, height: 1960 } as const;
const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const HERO = 'Тестовый Монах';

const picture = (path: string, size: { width: number; height: number }, background: string) =>
  sharp({ create: { ...size, channels: 3, background } })
    .jpeg()
    .toFile(path);

const answerSaveDialog = (app: ElectronApplication, path: string): Promise<void> =>
  app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath });
  }, path);

async function join127(page: Page, name: string, code: string): Promise<void> {
  await page.getByText('Подключиться').first().click();
  await page.getByLabel('Ваше имя').fill(name);
  await page.getByLabel('Адрес Мастера').fill('127.0.0.1');
  await page.getByLabel('Код').fill(code);
  await page.getByRole('button', { name: 'Подключиться' }).click();
}

const watch = (page: Page, problems: string[]): void => {
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(String(error)));
};

test('a Game Master and two players share one table', async () => {
  test.setTimeout(180_000);
  await withTemporaryDirectory(async (directory) => {
    const mapFile = join(directory, 'Таверна.jpg');
    const goblinFile = join(directory, 'Гоблин.jpg');
    await picture(mapFile, MAP, '#a08a6a');
    await picture(goblinFile, { width: 600, height: 900 }, '#3f7a3a');
    const problems: string[] = [];

    const masterApp = await launch(join(directory, 'master'));
    const master = await masterApp.firstWindow();
    watch(master, problems);
    await answerFileDialog(masterApp, mapFile);
    await createCampaign(master, 'Проклятие тестов');
    await master.getByRole('button', { name: 'Добавить карту' }).click();
    await expect(canvasOf(master)).toHaveAttribute('data-pending', '0');

    const code = await test.step('invites players', async () => {
      await openPanel(master, 'left');
      await master.getByRole('button', { name: 'Игроки' }).click();
      const shown = await master.locator('.room-code').textContent();
      await master.screenshot({ path: 'test-results/g-players.png' });
      await master.getByRole('button', { name: 'Готово' }).click();
      return shown ?? '';
    });
    expect(code).toMatch(/^\d{6}$/);

    const [annaApp, borisApp] = await Promise.all([
      launch(join(directory, 'anna')),
      launch(join(directory, 'boris')),
    ]);
    const anna = await annaApp.firstWindow();
    const boris = await borisApp.firstWindow();
    watch(anna, problems);
    watch(boris, problems);

    await test.step('players join', async () => {
      await join127(anna, 'Анна', code === '000000' ? '000001' : '000000');
      await expect(anna.getByText('Код не подошёл')).toBeVisible();
      await anna.getByLabel('Код').fill(code);
      await anna.getByRole('button', { name: 'Подключиться' }).click();
      await expect(master.getByText('Анна хочет войти в игру')).toBeVisible();
      await master.screenshot({ path: 'test-results/g-knock.png' });
      await master.getByRole('button', { name: 'Впустить' }).click();
      await join127(boris, 'Борис', code);
      await expect(master.getByText('Борис хочет войти в игру')).toBeVisible();
      await master.getByRole('button', { name: 'Впустить' }).click();
      for (const page of [anna, boris])
        await expect(canvasOf(page)).toHaveAttribute('data-pending', '0');
    });

    await test.step('a player imports a sheet and rolls from it', async () => {
      await openPanel(anna, 'right');
      await pick(anna, 'Импорт листа', join(FIXTURES, 'lss-monk.json'));
      await expect(anna.locator('.sheet-window')).toBeVisible();
      await anna.waitForTimeout(500);
      await anna.screenshot({ path: 'test-results/g-sheet.png' });
      await openTab(boris, 'Герои');
      await expect(boris.locator('.item-list .character')).toHaveCount(0);
    });
    const hero = (await anna.locator('.sheet-window-bar .grow').textContent()) ?? HERO;
    await anna.locator('.sheet-window-bar').getByRole('button', { name: 'Закрыть' }).click();

    await test.step('tokens appear for everyone', async () => {
      await openTab(master, 'Герои');
      await master.getByRole('button', { name: 'На карту' }).click();
      await openTab(master, 'Токены');
      await pick(master, 'Добавить с картинкой', goblinFile);
      await master.waitForTimeout(500);
      await master.screenshot({ path: 'test-results/g-token-image.png' });
      await master.getByRole('dialog').getByRole('button', { name: 'Готово' }).click();
      await openTab(anna, 'Токены');
      await expect(anna.getByRole('button', { name: 'Гоблин' })).toBeVisible();
      await expect(anna.getByRole('button', { name: hero })).toBeVisible();
    });

    // The cell nearest to the middle of the map; the goblin stands on top.
    const middle: [number, number] = [1450, 950];
    const goblinAt: [number, number] = [850, 1050];
    await test.step('the master drags the goblin away', async () => {
      await leavePanels(master);
      await drag(master, middle, goblinAt);
      await expect.poll(() => hoverAt(master, ...goblinAt)).toBe('movable');
      await leavePanels(anna);
      await expect.poll(() => hoverAt(anna, ...goblinAt)).toBe('fixed');
      await expect.poll(() => hoverAt(anna, ...middle)).toBe('movable');
      await expect.poll(() => hoverAt(boris, ...middle)).toBe('fixed');
    });
    const heroAt: [number, number] = [1850, 950];
    await test.step('a player moves only her own token', async () => {
      await drag(anna, middle, heroAt);
      await expect.poll(() => hoverAt(master, ...heroAt)).toBe('movable');
      await drag(boris, heroAt, middle);
      await expect.poll(() => hoverAt(master, ...heroAt)).toBe('movable');
    });

    await test.step('token menu', async () => {
      await master.mouse.click(...(await toScreen(master, ...goblinAt)), { button: 'right' });
      await master.locator('.token-menu').getByRole('button', { name: 'Отравлен' }).click();
      await master.screenshot({ path: 'test-results/g-token-menu.png' });
      await master.getByRole('button', { name: 'Свойства токена' }).click();
      await master.getByLabel('Считать хиты').check();
      await master.getByLabel('Максимум хитов').fill('7');
      await master.getByLabel('Хиты сейчас').fill('3');
      await master.screenshot({ path: 'test-results/g-token-dialog.png' });
      await master.keyboard.press('Escape');
      await master.mouse.click(...(await toScreen(master, ...goblinAt)), { button: 'right' });
      await master.getByRole('button', { name: 'Скрыть от игроков' }).click();
      await openTab(anna, 'Токены');
      await expect(anna.getByRole('button', { name: 'Гоблин' })).toBeHidden();
      await master.mouse.click(...(await toScreen(master, ...goblinAt)), { button: 'right' });
      await master.getByRole('button', { name: 'Показать игрокам' }).click();
      await expect(anna.getByRole('button', { name: 'Гоблин' })).toBeVisible();
    });

    await test.step('fog hides tokens from players', async () => {
      await openPanel(master, 'left');
      await master.getByRole('button', { name: 'Туман' }).click();
      await master.getByLabel('Туман войны').check();
      await expect(anna.getByRole('button', { name: 'Гоблин' })).toBeHidden();
      await leavePanels(master);
      await drag(master, [heroAt[0] - 200, heroAt[1]], [heroAt[0] + 200, heroAt[1] + 100]);
      await leavePanels(anna);
      await master.waitForTimeout(300);
      await master.screenshot({ path: 'test-results/g-fog-master.png' });
      await anna.screenshot({ path: 'test-results/g-fog-player.png' });
      await master.keyboard.press('Escape');
    });

    await test.step('dice are seen by everyone', async () => {
      await openPanel(anna, 'bottom');
      await anna.getByLabel('Что бросить').fill('2к6+к20+3');
      await anna.screenshot({ path: 'test-results/g-dice-tray.png' });
      await anna.getByLabel('Что бросить').press('Enter');
      await leavePanels(anna);
      await boris.waitForTimeout(900);
      await boris.screenshot({ path: 'test-results/g-dice-rolling.png' });
      await expect(boris.locator('.roll-notices .roll-total')).toBeVisible({ timeout: 15_000 });
      await boris.screenshot({ path: 'test-results/g-dice-rest.png' });
      const total = await boris.locator('.roll-notices .roll-total').textContent();
      await expect(anna.locator('.roll-notices .roll-total')).toHaveText(total ?? '');

      await openPanel(master, 'bottom');
      await master.getByLabel('Скрытый бросок').check();
      await master.getByLabel('Что бросить').fill('к20');
      await master.getByLabel('Что бросить').press('Enter');
      await openTab(master, 'Журнал');
      await expect(master.locator('.journal li')).toHaveCount(2);
      await master.screenshot({ path: 'test-results/g-journal.png' });
      await openTab(boris, 'Журнал');
      await expect(boris.locator('.journal li')).toHaveCount(1);
    });

    await test.step('the sheet is printed to a PDF', async () => {
      const printed = join(directory, 'sheet.pdf');
      await answerSaveDialog(annaApp, printed);
      await openTab(anna, 'Герои');
      await anna.locator('.item-list .item').click();
      await anna.getByRole('button', { name: 'Сохранить в PDF' }).click();
      await expect
        .poll(async () => (await stat(printed).catch(() => ({ size: 0 }))).size, {
          timeout: 20_000,
        })
        .toBeGreaterThan(10_000);
      await anna.keyboard.press('Escape');
    });

    await test.step('a PDF is opened for notes', async () => {
      await openPanel(boris, 'left');
      await pick(boris, 'Открыть PDF', join(FIXTURES, 'lss-monk.pdf'));
      await expect(boris.locator('.pdf-window canvas').first()).toBeVisible({ timeout: 20_000 });
      await boris.waitForTimeout(1500);
      await boris.screenshot({ path: 'test-results/g-pdf.png' });
      await boris.getByRole('button', { name: /^Текст/ }).click();
      await boris
        .locator('.pdf-notes-layer')
        .first()
        .click({ position: { x: 300, y: 60 } });
      await boris.keyboard.type('Пометка');
      await boris.keyboard.press('Escape');
      const saveNotes = boris.locator('.pdf-window').getByRole('button', { name: 'Сохранить' });
      await expect(saveNotes).toBeEnabled();
      await boris.keyboard.press('Control+z');
      await expect(saveNotes).toBeDisabled();
      await boris
        .locator('.pdf-notes-layer')
        .first()
        .click({ position: { x: 300, y: 60 } });
      await boris.keyboard.type('Пометка');
      await boris.keyboard.press('Escape');
      const noted = join(directory, 'noted.pdf');
      await answerSaveDialog(borisApp, noted);
      await boris.keyboard.press('Escape');
      await expect(boris.getByText('Пометки не сохранены')).toBeVisible();
      await boris.screenshot({ path: 'test-results/g-pdf-unsaved.png' });
      await boris.getByRole('button', { name: 'Отмена' }).click();
      await boris.locator('.pdf-window').getByRole('button', { name: 'Сохранить' }).click();
      await expect
        .poll(async () => (await stat(noted).catch(() => ({ size: 0 }))).size)
        .toBeTruthy();
      await expect(
        boris.locator('.pdf-window').getByRole('button', { name: 'Сохранить' }),
      ).toBeDisabled();
      await boris.keyboard.press('Escape');
      await expect(boris.locator('.pdf-window')).toBeHidden();
    });

    await test.step('leaving ends the game for the players', async () => {
      await openPanel(master, 'left');
      await master.getByRole('button', { name: 'Выйти в меню' }).click();
      await expect(anna.getByText('Мастер закончил игру')).toBeVisible();
      await expect(master.getByText('Играть Мастером')).toBeVisible();
    });

    await test.step('the campaign is kept', async () => {
      await master.getByText('Играть Мастером').click();
      await master.screenshot({ path: 'test-results/g-campaigns.png' });
      await master.getByRole('button', { name: 'Проклятие тестов' }).first().click();
      await openTab(master, 'Токены');
      await expect(master.getByRole('button', { name: 'Гоблин' }).last()).toBeVisible();
      const archive = join(directory, 'campaign.mtlite');
      await answerSaveDialog(masterApp, archive);
      await openPanel(master, 'left');
      await master.getByRole('button', { name: 'Сохранения' }).click();
      await master.getByLabel('Например: перед битвой с драконом').fill('Перед драконом');
      await master.getByRole('button', { name: 'Запомнить' }).click();
      await master.getByRole('button', { name: 'Сохранить файл' }).click();
      await expect(master.getByText('Готово').first()).toBeVisible();
      await master.screenshot({ path: 'test-results/g-saves.png' });
      expect((await stat(archive)).size).toBeGreaterThan(1000);
      await master.keyboard.press('Escape');

      await answerFileDialog(borisApp, archive);
      await openPanel(boris, 'left');
      await boris.getByRole('button', { name: 'Выйти в меню' }).click();
      await boris.getByText('Играть Мастером').click();
      await boris.getByRole('button', { name: 'Открыть файл кампании' }).click();
      await expect(boris.getByText('Проклятие тестов').first()).toBeVisible();
    });
    expect(problems).toEqual([]);
  });
});
