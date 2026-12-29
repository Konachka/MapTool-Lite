import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import sharp from 'sharp';
import { maxLevelOf } from '@shared/tiles';
import { launch, withTemporaryDirectory } from './launch';

const MAP = { width: 5000, height: 3000 } as const;
const CELL = 100;
const GRID_OFFSET = 30;

/** A stone floor with cell borders painted every 100 px, starting 30 px from the corner. */
async function writeMap(path: string): Promise<void> {
  const lines = `<svg width="${MAP.width}" height="${MAP.height}">
    <defs><pattern id="g" x="${GRID_OFFSET}" y="${GRID_OFFSET}" width="${CELL}" height="${CELL}" patternUnits="userSpaceOnUse">
      <path d="M0 0H${CELL}M0 0V${CELL}" stroke="#3b2f22" stroke-width="6"/></pattern></defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <circle cx="4900" cy="2900" r="60" fill="#e01010"/></svg>`;
  await sharp({ create: { ...MAP, channels: 3, background: '#a08a6a' } })
    .composite([{ input: Buffer.from(lines) }])
    .png()
    .toFile(path);
}

const answerFileDialog = (app: ElectronApplication, path: string): Promise<void> =>
  app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [filePath] });
  }, path);

const canvasOf = (page: Page): ReturnType<Page['getByTestId']> => page.getByTestId('map-canvas');

/** Panels hide at the edges of the window until the mouse gets there. */
const openPanel = (page: Page, side: 'left' | 'right'): Promise<void> =>
  page.locator(`.edge[data-side="${side}"]`).hover();

const isOnScreen = (page: Page, side: 'left' | 'right'): Promise<boolean> =>
  page.locator(`.edge[data-side="${side}"] .edge-content`).evaluate((panel) => {
    const { left, right } = panel.getBoundingClientRect();
    return right > 0 && left < window.innerWidth;
  });

/** Moves to the map and waits, because a closing panel still covers part of it for a moment. */
async function leavePanels(page: Page): Promise<void> {
  await page.mouse.move(500, 300);
  await expect.poll(() => isOnScreen(page, 'right')).toBe(false);
  await expect.poll(() => isOnScreen(page, 'left')).toBe(false);
}

test('imports a map, zooms to full detail, fits the grid and keeps it after a restart', async () => {
  await withTemporaryDirectory(async (directory) => {
    const source = join(directory, 'Подземелье.png');
    await writeMap(source);
    const userData = join(directory, 'data');

    const first = await launch(userData);
    const page = await first.firstWindow();
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });
    await answerFileDialog(first, source);
    await page.getByText('Создать игру').click();
    await expect(page.getByText('Перетащите сюда карту')).toBeVisible();
    await page.getByRole('button', { name: 'Добавить карту' }).click();
    await expect(page.getByRole('button', { name: 'Подземелье 5000 × 3000' })).toBeVisible();

    const canvas = canvasOf(page);
    await expect(canvas).toHaveAttribute('data-pending', '0');
    // The window size differs between machines, so the level is checked against the actual scale.
    const fittedScale = Number(await canvas.getAttribute('data-scale'));
    const fittedLevel = maxLevelOf(MAP) + Math.ceil(Math.log2(fittedScale));
    await expect(canvas).toHaveAttribute('data-level', String(fittedLevel));
    await test.step('map is shown', () => page.screenshot({ path: 'test-results/map-fit.png' }));

    await leavePanels(page);
    await page.screenshot({ path: 'test-results/panels-hidden.png' });

    const box = await canvas.boundingBox();
    if (!box) throw new Error('The map canvas is not on screen');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -2000);
    await expect(canvas).toHaveAttribute('data-level', String(maxLevelOf(MAP)));
    await expect(canvas).toHaveAttribute('data-pending', '0');

    await page.mouse.down();
    await page.mouse.move(box.x + 100, box.y + 100, { steps: 10 });
    await page.mouse.up();
    await expect(canvas).toHaveAttribute('data-pending', '0');
    await test.step('zoomed and panned', () =>
      page.screenshot({ path: 'test-results/map-close.png' }));

    await openPanel(page, 'left');
    await expect.poll(() => isOnScreen(page, 'left')).toBe(true);
    await page.screenshot({ path: 'test-results/panel-left.png' });
    await page.getByRole('button', { name: 'Показать всё' }).click();
    await openPanel(page, 'right');
    await page.getByRole('button', { name: 'Обвести клетку' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Обведите клетку на карте')).toBeHidden();
    await page.getByRole('button', { name: 'Обвести клетку' }).click();
    await leavePanels(page);
    const scale = Number(await canvas.getAttribute('data-scale'));
    const toScreen = (x: number, y: number): [number, number] => [
      box.x + box.width / 2 + (x - MAP.width / 2) * scale,
      box.y + box.height / 2 + (y - MAP.height / 2) * scale,
    ];
    await page.mouse.move(...toScreen(530, 530));
    await page.mouse.down();
    await page.mouse.move(...toScreen(830, 830), { steps: 5 });
    await expect.poll(() => isOnScreen(page, 'right')).toBe(false);
    await page.screenshot({ path: 'test-results/outlining.png' });
    await page.mouse.up();
    // One outlined cell of 300 px sets the size of every cell.
    const size = page.getByLabel('Размер клетки, px');
    await expect.poll(async () => Math.abs(Number(await size.inputValue()) - 300)).toBeLessThan(5);

    await size.fill('100');
    // A field being edited keeps its panel open even when the mouse has wandered off.
    await page.mouse.move(500, 300);
    await page.waitForTimeout(800);
    expect(await isOnScreen(page, 'right')).toBe(true);
    await page.getByLabel('Сдвиг по горизонтали, px').fill('30');
    await page.getByLabel('Сдвиг по вертикали, px').fill('30');
    await test.step('grid is fitted', () => page.screenshot({ path: 'test-results/map-grid.png' }));
    expect(problems).toEqual([]);
    await test.step('first run closes', () => first.close());

    const second = await launch(userData);
    const reopened = await second.firstWindow();
    await reopened.getByText('Создать игру').click();
    await expect(reopened.getByLabel('Размер клетки, px')).toHaveValue('100');
    await expect(reopened.getByLabel('Сдвиг по вертикали, px')).toHaveValue('30');
    await expect(canvasOf(reopened)).toHaveAttribute('data-pending', '0');
    await openPanel(reopened, 'right');
    await reopened.getByRole('button', { name: 'Удалить карту «Подземелье»' }).click();
    await reopened.getByRole('button', { name: 'Отмена' }).click();
    await reopened.getByRole('button', { name: 'Удалить карту «Подземелье»' }).click();
    await reopened.screenshot({ path: 'test-results/map-delete.png' });
    await reopened.getByRole('button', { name: 'Удалить', exact: true }).click();
    await expect(reopened.getByText('Перетащите сюда карту')).toBeVisible();
    await expect(reopened.getByLabel('Размер клетки, px')).toBeHidden();
    await reopened.screenshot({ path: 'test-results/map-deleted.png' });
    expect(await readdir(join(userData, 'maps'))).toEqual([]);
    await test.step('second run closes', () => second.close());
  });
});

test('explains why a file cannot be imported', async () => {
  await withTemporaryDirectory(async (directory) => {
    const source = join(directory, 'map.gif');
    await sharp({ create: { width: 10, height: 10, channels: 3, background: '#fff' } })
      .gif()
      .toFile(source);
    const app = await launch(join(directory, 'data'));
    const page = await app.firstWindow();
    await answerFileDialog(app, source);
    await page.getByText('Создать игру').click();
    await page.getByRole('button', { name: 'Добавить карту' }).click();
    await expect(page.getByRole('alert')).toContainText('Это не PNG и не JPEG');
    await app.close();
  });
});
