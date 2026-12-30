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

const CELL: [number, number] = [1050, 1050];
const NEXT_CELL: [number, number] = [1150, 1050];

test('the Game Master measures, uses the keyboard and goes back in time', async () => {
  await withTemporaryDirectory(async (directory) => {
    const file = join(directory, 'map.png');
    await sharp({ create: { width: 2000, height: 2000, channels: 3, background: '#a08a6a' } })
      .png()
      .toFile(file);
    const app = await launch(join(directory, 'data'));
    const page = await app.firstWindow();
    await answerFileDialog(app, file);
    await createCampaign(page, 'Проба');
    await page.getByRole('button', { name: 'Добавить карту' }).click();
    await expect(canvasOf(page)).toHaveAttribute('data-pending', '0');

    await openTab(page, 'Токены');
    await page.getByRole('button', { name: 'Добавить без картинки' }).click();
    const listed = page.locator('.item-list li');
    await expect(listed).toHaveCount(1);
    await leavePanels(page);
    await expect.poll(() => hoverAt(page, ...CELL)).toBe('movable');

    await page.keyboard.press('ArrowRight');
    await expect.poll(() => hoverAt(page, ...NEXT_CELL)).toBe('movable');
    await page.keyboard.press('Control+z');
    await expect.poll(() => hoverAt(page, ...CELL)).toBe('movable');
    await page.keyboard.press('Control+y');
    await expect.poll(() => hoverAt(page, ...NEXT_CELL)).toBe('movable');
    await page.keyboard.press('Control+d');
    await expect(listed).toHaveCount(2);

    const chosen = page.locator('.item-list [aria-pressed="true"]');
    await expect(chosen).toHaveCount(1);
    await drag(page, [750, 750], [1180, 1500]);
    await expect(chosen).toHaveCount(1);
    await drag(page, [750, 750], [1600, 1600]);
    await expect(chosen).toHaveCount(2);
    await page.mouse.click(...(await toScreen(page, 350, 350)));
    await expect(chosen).toHaveCount(0);
    await page.keyboard.press('Control+z');
    await expect(listed).toHaveCount(1);

    await openPanel(page, 'left');
    await page.getByRole('button', { name: 'Линейка' }).click();
    await leavePanels(page);
    await page.mouse.move(...(await toScreen(page, 550, 550)));
    await page.mouse.down();
    await page.mouse.move(...(await toScreen(page, 1050, 750)), { steps: 5 });
    await expect(page.getByText('25 фт.')).toBeVisible();
    await page.keyboard.press('Space');
    await page.mouse.move(...(await toScreen(page, 550, 750)), { steps: 5 });
    await expect(page.getByText('50 фт.')).toBeVisible();
    await page.mouse.up();
    await page.keyboard.press('Escape');

    // Round a corner: three cells up and two to the left, though the straight way is three.
    await page.mouse.move(...(await toScreen(page, ...NEXT_CELL)));
    await page.mouse.down();
    await page.mouse.move(...(await toScreen(page, 1150, 750)), { steps: 5 });
    await page.keyboard.press('Space');
    await page.mouse.move(...(await toScreen(page, 950, 750)), { steps: 5 });
    await expect(page.getByText('25 фт.')).toBeVisible();
    await page.screenshot({ path: 'test-results/m-route.png' });
    await page.mouse.up();
    await expect.poll(() => hoverAt(page, 950, 750)).toBe('movable');
    await page.keyboard.press('Control+z');
    await expect.poll(() => hoverAt(page, ...NEXT_CELL)).toBe('movable');

    await openPanel(page, 'left');
    await page.getByRole('button', { name: 'Сохранения' }).click();
    await page.getByLabel('Например: перед битвой с драконом').fill('До удаления');
    await page.getByRole('button', { name: 'Запомнить' }).click();
    await expect(page.getByText('До удаления')).toBeVisible();
    await page.keyboard.press('Escape');
    await leavePanels(page);
    await drag(page, NEXT_CELL, [350, 350]);
    await page.mouse.click(...(await toScreen(page, 350, 350)), { button: 'right' });
    await page.locator('.token-menu').getByRole('button', { name: 'Удалить' }).click();
    await expect(listed).toHaveCount(0);

    await openPanel(page, 'left');
    await page.getByRole('button', { name: 'Сохранения' }).click();
    await page
      .locator('.saves li', { hasText: 'До удаления' })
      .getByRole('button', { name: 'Вернуться' })
      .click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Вернуться' }).click();
    await expect(listed).toHaveCount(1);
    await page.screenshot({ path: 'test-results/m-restored.png' });
    await app.close();
  });
});
