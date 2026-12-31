import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import sharp from 'sharp';
import { launch, withTemporaryDirectory } from './launch';
import {
  answerFileDialog,
  canvasOf,
  createCampaign,
  isOnScreen,
  leavePanels,
  openPanel,
  openTab,
} from './table';

type Place = readonly [number, number];
type FileDrag = (
  type: 'dragEnter' | 'dragOver' | 'drop' | 'dragCancel',
  at: Place,
) => Promise<void>;

/** Drags files the way the system does: the page hears no mouse until they are let go. */
async function fileDrag(page: Page, files: readonly string[]): Promise<FileDrag> {
  const devtools = await page.context().newCDPSession(page);
  const data = { items: [], files: [...files], dragOperationsMask: 1 };
  return async (type, [x, y]) => {
    await devtools.send('Input.dispatchDragEvent', { type, x, y, data });
  };
}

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

const picture = (width: number, height: number, text: string): Promise<Buffer> =>
  sharp(
    Buffer.from(
      `<svg width="${String(width)}" height="${String(height)}"><rect width="100%" height="100%" fill="#d8c49a"/>
       <circle cx="50%" cy="50%" r="30%" fill="none" stroke="#7a3b22" stroke-width="40"/>
       <text x="50%" y="12%" font-size="120" text-anchor="middle" fill="#3b2a18">${text}</text></svg>`,
    ),
  )
    .jpeg()
    .toBuffer();

test('the Master shows pictures to the players of their choice', async () => {
  test.setTimeout(180_000);
  await withTemporaryDirectory(async (directory) => {
    const file = (name: string): string => join(directory, name);
    await sharp({ create: { width: 2000, height: 1400, channels: 3, background: '#a08a6a' } })
      .png()
      .toFile(file('map.png'));
    await writeFile(file('Старое письмо.jpg'), await picture(3000, 1800, 'Letter'));
    await writeFile(file('Портрет графа.jpg'), await picture(1200, 2400, 'Count'));
    await writeFile(file('Заметки.txt'), 'это не картинка');

    const masterApp = await launch(join(directory, 'master'));
    const master = await masterApp.firstWindow();
    await answerFileDialog(masterApp, file('map.png'));
    await createCampaign(master, 'Картинки');
    await master.getByRole('button', { name: 'Добавить карту' }).click();
    await expect(canvasOf(master)).toHaveAttribute('data-pending', '0');
    const cards = master.locator('.handout');
    const nameOf = (index: number): ReturnType<Page['getByLabel']> =>
      cards.nth(index).getByLabel('Название', { exact: true });

    await test.step('added with the button', async () => {
      await openTab(master, 'Изображения');
      const chooser = master.waitForEvent('filechooser');
      await master.getByRole('button', { name: 'Добавить изображения' }).click();
      await (await chooser).setFiles([file('Заметки.txt'), file('Старое письмо.jpg')]);
      await expect(cards).toHaveCount(1);
      await expect(nameOf(0)).toHaveValue('Старое письмо');
      const failures = master.locator('.images-failures');
      await expect(failures).toContainText('«Заметки.txt»: это не PNG, JPEG или WebP');
      await expect(cards.getByRole('button', { name: 'Показать' })).toBeDisabled();
      await master.screenshot({ path: 'test-results/i-failure.png' });
      await failures.getByRole('button', { name: 'Закрыть' }).click();
    });

    await test.step('dragged onto the tab of a closed panel', async () => {
      await openTab(master, 'Карты');
      await leavePanels(master);
      const label = await master
        .locator('.panels-tabs')
        .getByRole('tab', { name: 'Изображения' })
        .boundingBox();
      if (!label) throw new Error('The tab is not on screen');
      const at: Place = [label.x + label.width / 2, label.y + label.height / 2];
      const drag = await fileDrag(master, [file('Портрет графа.jpg')]);

      await drag('dragEnter', [500, 300]);
      await drag('dragOver', [500, 300]);
      await drag('dragOver', at);
      await expect.poll(() => isOnScreen(master, 'right')).toBe(true);
      // Longer than a panel that nobody holds takes to close.
      await master.waitForTimeout(700);
      expect(await isOnScreen(master, 'right')).toBe(true);
      await drag('dragOver', [500, 300]);
      await expect.poll(() => isOnScreen(master, 'right')).toBe(false);

      await drag('dragOver', at);
      await expect.poll(() => isOnScreen(master, 'right')).toBe(true);
      await drag('dragOver', [at[0], 400]);
      await master.waitForTimeout(700);
      await master.screenshot({ path: 'test-results/i-drag.png' });
      await drag('drop', [at[0], 400]);
      await expect(cards).toHaveCount(2);
      await expect(nameOf(0)).toHaveValue('Портрет графа');
      // It stayed a picture and did not become a map.
      await openTab(master, 'Карты');
      await expect(master.locator('.item-list li')).toHaveCount(1);
      await leavePanels(master);
    });

    await test.step('over the map a file is still a map', async () => {
      const drag = await fileDrag(master, [file('Портрет графа.jpg')]);
      await drag('dragEnter', [500, 300]);
      await drag('dragOver', [500, 300]);
      await drag('drop', [500, 300]);
      await openTab(master, 'Карты');
      await expect(master.locator('.item-list li')).toHaveCount(2);
      await openTab(master, 'Изображения');
      await expect(cards).toHaveCount(2);
    });

    await test.step('renamed in place', async () => {
      await nameOf(0).fill('Граф');
      await nameOf(0).press('Enter');
      await expect(cards.nth(0).getByRole('button', { name: 'Удалить «Граф»' })).toBeAttached();
      await leavePanels(master);
    });

    await openPanel(master, 'left');
    await master.getByRole('button', { name: 'Игроки' }).click();
    const code = (await master.locator('.room-code').textContent()) ?? '';
    await master.keyboard.press('Escape');
    const [annaApp, anna] = await enter(join(directory, 'anna'), master, 'Анна', code);
    const [borisApp, boris] = await enter(join(directory, 'boris'), master, 'Борис', code);
    const window = (page: Page): ReturnType<Page['getByRole']> =>
      page.getByRole('dialog', { name: 'Изображение от Мастера' });
    const letter = cards.nth(1);
    const showToAnna = async (): Promise<void> => {
      await openTab(master, 'Изображения');
      await letter.getByRole('button', { name: 'Показать', exact: true }).click();
      await expect(letter.getByRole('checkbox', { name: 'Анна' })).toBeChecked();
      await letter.getByRole('checkbox', { name: 'Борис' }).uncheck();
      await master.screenshot({ path: 'test-results/i-choose.png' });
      await letter.getByRole('button', { name: 'Показать выбранным' }).click();
    };

    await test.step('shown to Anna only, large and sharp', async () => {
      // The keys go to the picture even when it comes over another window.
      await anna.keyboard.press('Escape');
      await expect(anna.getByRole('dialog', { name: 'Меню игры' })).toBeVisible();
      await showToAnna();
      await expect(letter).toContainText('Сейчас показано: Анна');
      const image = window(anna).locator('img');
      await expect(image).toBeVisible();
      await expect
        .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
        .toBe(2048);
      await anna.screenshot({ path: 'test-results/i-anna.png' });
      await expect(window(boris)).toHaveCount(0);
      await master.screenshot({ path: 'test-results/i-shown.png' });
    });

    await test.step('closed by Anna, it stays closed until it is shown again', async () => {
      await anna.keyboard.press('Escape');
      await expect(window(anna)).toHaveCount(0);
      await expect(anna.getByRole('dialog', { name: 'Меню игры' })).toBeVisible();
      await anna.keyboard.press('Escape');
      await expect(anna.getByRole('dialog')).toHaveCount(0);
      await nameOf(1).fill('Письмо');
      await nameOf(1).press('Enter');
      await anna.waitForTimeout(500);
      await expect(window(anna)).toHaveCount(0);

      await showToAnna();
      await expect(window(anna)).toBeVisible();
      const { width, height } = await anna.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
      }));
      await anna.mouse.click(width / 2, height / 2);
      await expect(window(anna)).toBeVisible();
      await anna.mouse.click(width / 2, height - 4);
      await expect(window(anna)).toHaveCount(0);
    });

    await test.step('taken away from everyone', async () => {
      await showToAnna();
      await expect(window(anna)).toBeVisible();
      await openTab(master, 'Изображения');
      const count = cards.nth(0);
      await count.getByRole('button', { name: 'Показать', exact: true }).click();
      await count.getByRole('button', { name: 'Показать выбранным' }).click();
      await expect(window(boris)).toBeVisible();
      await expect(letter).not.toContainText('Сейчас показано');
      await boris.screenshot({ path: 'test-results/i-boris.png' });
      await count.getByRole('button', { name: 'Убрать у всех' }).click();
      await expect(window(anna)).toHaveCount(0);
      await expect(window(boris)).toHaveCount(0);
    });

    await test.step('a player who comes back sees what is shown to them', async () => {
      await showToAnna();
      await expect(window(anna)).toBeVisible();
      await anna.keyboard.press('Escape');
      await anna.keyboard.press('Escape');
      await anna.getByRole('button', { name: 'Выйти в меню' }).click();
      await anna.getByText('Подключиться').first().click();
      await anna.getByRole('button', { name: 'Картинки 127.0.0.1' }).click();
      await expect(window(anna)).toBeVisible();
      await borisApp.close();
    });

    await test.step('with one player there is nobody to choose', async () => {
      await openTab(master, 'Изображения');
      const count = cards.nth(0);
      await count.getByRole('button', { name: 'Показать', exact: true }).click();
      await expect(count).toContainText('Сейчас показано: Анна');
      await count.getByRole('button', { name: 'Открыть крупно: Граф' }).click();
      const large = master.getByRole('dialog', { name: 'Граф' });
      await expect(large.locator('img')).toBeVisible();
      await master.screenshot({ path: 'test-results/i-large.png' });
      await master.keyboard.press('Escape');
      await expect(large).toHaveCount(0);
      await openTab(master, 'Изображения');
      await count.getByRole('button', { name: 'Удалить «Граф»' }).click();
      await count.getByRole('button', { name: 'Да', exact: true }).click();
      await expect(cards).toHaveCount(1);
      await expect(window(anna)).toHaveCount(0);
    });
    await Promise.all([masterApp.close(), annaApp.close()]);
  });
});
