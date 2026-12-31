import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { launch, withTemporaryDirectory } from './launch';
import {
  answerFileDialog,
  canvasOf,
  chooseInMenu,
  createCampaign,
  leavePanels,
  openTab,
  pick,
} from './table';

const libraryOf = (page: Page): ReturnType<Page['getByRole']> =>
  page.getByRole('dialog', { name: 'Библиотека существ' });

async function openAtTable(page: Page): Promise<void> {
  await openTab(page, 'Токены');
  await page.getByRole('button', { name: 'Библиотека существ' }).click();
}

const openInMenu = (page: Page): Promise<void> =>
  page.locator('.start-action', { hasText: 'Библиотека существ' }).click();

const expectPicture = (page: Page): Promise<void> =>
  expect
    .poll(() =>
      libraryOf(page)
        .locator('.creature-details img')
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBeGreaterThan(0);

test('one library of creatures serves the main menu and every campaign', async () => {
  test.setTimeout(120_000);
  await withTemporaryDirectory(async (directory) => {
    const map = join(directory, 'map.png');
    const picture = join(directory, 'goblin.png');
    const archive = join(directory, 'forest.mtlite');
    await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#a08a6a' } })
      .png()
      .toFile(map);
    await sharp({ create: { width: 400, height: 400, channels: 3, background: '#3f7a3a' } })
      .png()
      .toFile(picture);
    const app = await launch(join(directory, 'master'));
    const page = await app.firstWindow();
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(String(error)));
    const library = libraryOf(page);

    await test.step('a creature is made in the main menu', async () => {
      await expect(page.getByText('Играть Мастером')).toBeVisible();
      await page.screenshot({ path: 'test-results/l-start.png' });
      await openInMenu(page);
      await expect(library.getByText('Здесь пока никого нет')).toBeVisible();
      await page.screenshot({ path: 'test-results/l-menu-empty.png' });
      await library.getByRole('button', { name: 'Создать существо' }).click();
      await library.getByLabel('Имя', { exact: true }).fill('Гоблин');
      await library.getByLabel('Опасность').fill('1/4');
      await pick(page, 'Картинка токена', picture);
      await page
        .getByRole('dialog', { name: 'Картинка токена' })
        .getByRole('button', { name: 'Готово' })
        .click();
      await expect(library.locator('.creature-editor img')).toBeVisible();
      await library.getByRole('button', { name: 'Сохранить' }).click();
      await expect(library.getByRole('heading', { name: 'Гоблин' })).toBeVisible();
      await expectPicture(page);
      await expect(library.getByRole('button', { name: 'Поставить на карту' })).toHaveCount(0);
      await page.screenshot({ path: 'test-results/l-menu.png' });
    });

    await test.step('a failed save keeps what was typed', async () => {
      await library.getByRole('button', { name: 'Изменить' }).click();
      const name = library.getByLabel('Имя', { exact: true });
      await name.fill('Гоблин-воин');
      await app.evaluate(({ ipcMain }) => {
        ipcMain.removeHandler('creatures:save');
      });
      await library.getByRole('button', { name: 'Сохранить' }).click();
      await expect(library.getByRole('alert')).toContainText('Не удалось сохранить существо');
      await expect(name).toHaveValue('Гоблин-воин');
      await page.screenshot({ path: 'test-results/l-failed.png' });
    });
    await app.close();

    const again = await launch(join(directory, 'master'));
    const second = await again.firstWindow();
    second.on('pageerror', (error) => problems.push(String(error)));
    const secondLibrary = libraryOf(second);
    await test.step('it waits in a new campaign and is changed there', async () => {
      await answerFileDialog(again, map);
      await createCampaign(second, 'Лес');
      await second.getByRole('button', { name: 'Добавить карту' }).click();
      await expect(canvasOf(second)).toHaveAttribute('data-pending', '0');
      await openAtTable(second);
      await secondLibrary.getByRole('button', { name: /Гоблин/ }).click();
      await expectPicture(second);
      await second.screenshot({ path: 'test-results/l-table.png' });
      await secondLibrary.getByRole('button', { name: 'Поставить на карту' }).click();
      await expect(secondLibrary).toBeHidden();

      await openAtTable(second);
      await secondLibrary.getByRole('button', { name: /Гоблин/ }).click();
      await secondLibrary.getByRole('button', { name: 'Изменить' }).click();
      await secondLibrary.getByLabel('Имя', { exact: true }).fill('Вожак гоблинов');
      await secondLibrary.getByRole('button', { name: 'Сохранить' }).click();
      await expect(secondLibrary.getByRole('heading', { name: 'Вожак гоблинов' })).toBeVisible();
      await secondLibrary.getByRole('button', { name: 'Закрыть' }).click();
    });

    const openCard = async (): Promise<void> => {
      await openTab(second, 'Токены');
      await second.locator('.item-list').getByRole('button', { name: 'Гоблин' }).click();
      await leavePanels(second);
      const box = await canvasOf(second).boundingBox();
      if (!box) throw new Error('The map canvas is not on screen');
      await canvasOf(second).dblclick({ position: { x: box.width / 2, y: box.height / 2 } });
    };
    const card = second.locator('.creature-window');
    await test.step('the token on the map follows the change and outlives the deletion', async () => {
      await openCard();
      await expect(card).toHaveAccessibleName('Вожак гоблинов');
      await card.getByRole('button', { name: 'Закрыть' }).click();

      await again.evaluate(({ dialog }, filePath) => {
        dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath });
      }, archive);
      await chooseInMenu(second, 'Сохранения');
      await second.getByRole('button', { name: 'Сохранить файл' }).click();
      const saves = second.getByRole('dialog').filter({ hasText: 'Сохранить файл' });
      await expect(saves.getByRole('status')).toHaveText('Готово');
      await saves.getByRole('button', { name: 'Готово' }).click();

      await openAtTable(second);
      await secondLibrary.getByRole('button', { name: /Вожак/ }).click();
      await secondLibrary.getByRole('button', { name: 'Удалить' }).click();
      const question = second.getByRole('alertdialog');
      await expect(question).toContainText('из библиотеки');
      await second.screenshot({ path: 'test-results/l-delete.png' });
      await question.getByRole('button', { name: 'Отмена' }).click();
      await secondLibrary.getByRole('button', { name: 'Закрыть' }).click();
      await chooseInMenu(second, 'Выйти');
    });

    await test.step('another campaign sees the changed creature; there it is deleted', async () => {
      await createCampaign(second, 'Горы');
      await openAtTable(second);
      await secondLibrary.getByRole('button', { name: /Вожак гоблинов/ }).click();
      await expect(
        secondLibrary.getByRole('button', { name: 'Поставить на карту' }),
      ).toBeDisabled();
      await secondLibrary.getByRole('button', { name: 'Удалить' }).click();
      await second.getByRole('alertdialog').getByRole('button', { name: 'Удалить' }).click();
      await expect(secondLibrary.getByText('Здесь пока никого нет')).toBeVisible();
      await secondLibrary.getByRole('button', { name: 'Закрыть' }).click();
      // Without a map the panel stays open, so there is no waiting for it to leave.
      await second.keyboard.press('Escape');
      await second.getByRole('button', { name: 'Выйти в меню' }).click();

      await second.getByText('Играть Мастером').click();
      await second.getByRole('button', { name: /Лес/ }).first().click();
      await openCard();
      await expect(card).toHaveAccessibleName('Вожак гоблинов');
    });
    await again.close();

    await test.step('a campaign from a file brings its creatures along', async () => {
      const friendApp = await launch(join(directory, 'friend'));
      const friend = await friendApp.firstWindow();
      await answerFileDialog(friendApp, archive);
      await friend.getByText('Играть Мастером').click();
      await friend.getByRole('button', { name: 'Открыть файл кампании' }).click();
      await expect(friend.locator('.campaign')).toHaveCount(1);
      await friend.getByRole('button', { name: 'Назад' }).click();
      await openInMenu(friend);
      await libraryOf(friend)
        .getByRole('button', { name: /Вожак гоблинов/ })
        .click();
      await expectPicture(friend);
    });
    expect(problems).toEqual([]);
  });
});
