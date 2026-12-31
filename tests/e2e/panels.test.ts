import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import sharp from 'sharp';
import { launch, withTemporaryDirectory } from './launch';
import {
  answerFileDialog,
  canvasOf,
  createCampaign,
  expectSteadyDiceMenu,
  isOnScreen,
  leavePanels,
  openPanel,
  openTab,
} from './table';

const FIGHTERS = 14;

const tabOf = (page: Page, name: string): ReturnType<Page['getByRole']> =>
  page.locator('.panels-tabs').getByRole('tab', { name });

const resize = (
  app: ElectronApplication,
  size: { readonly width: number; readonly height: number; readonly zoom: number },
): Promise<void> =>
  app.evaluate(({ BrowserWindow }, { width, height, zoom }) => {
    const [window] = BrowserWindow.getAllWindows();
    // On Windows the title bar takes its height from the smallest window; here there is none.
    window?.setMinimumSize(1, 1);
    window?.setContentSize(width, height);
    window?.webContents.setZoomFactor(zoom);
  }, size);

/** Playwright cuts its own screenshots of a zoomed window. */
async function photograph(app: ElectronApplication, path: string): Promise<void> {
  const picture = await app.evaluate(async ({ BrowserWindow }) => {
    const image = await BrowserWindow.getAllWindows()[0]?.webContents.capturePage();
    return image?.toPNG().toString('base64') ?? '';
  });
  await writeFile(path, picture, 'base64');
}

/** Tabs that leave the window, run out of their button or lie on each other or the battle bar. */
const misplacedTabs = (page: Page): Promise<readonly string[]> =>
  page.evaluate(() => {
    const bar = document.querySelector('.battle-bar')?.getBoundingClientRect();
    const tabs = [...document.querySelectorAll<HTMLElement>('.panels-tabs [role="tab"]')];
    return tabs
      .filter((tab, index) => {
        const box = tab.getBoundingClientRect();
        const next = tabs[index + 1]?.getBoundingClientRect();
        const isOutside = box.top < 0 || box.bottom > innerHeight || box.right > innerWidth + 0.5;
        const isCut = tab.scrollHeight > tab.offsetHeight || tab.scrollWidth > tab.offsetWidth;
        const isOnBar = bar !== undefined && box.top < bar.bottom && box.left < bar.right;
        return isOutside || isCut || isOnBar || (next !== undefined && next.top < box.bottom);
      })
      .map((tab) => tab.textContent);
  });

/** Part of the height left to the tabs that they take, and how much they differ in height. */
const spreadOfTabs = (
  page: Page,
): Promise<{ readonly share: number; readonly unevenness: number }> =>
  page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.panels-tabs [role="tab"]')].map((tab) =>
      tab.getBoundingClientRect(),
    );
    const top = Math.min(...boxes.map((box) => box.top));
    const bottom = Math.max(...boxes.map((box) => box.bottom));
    const heights = boxes.map(({ height }) => height);
    const bar = document.querySelector('.battle-bar')?.getBoundingClientRect().bottom ?? 0;
    return {
      share: (bottom - top) / (innerHeight - bar),
      unevenness: Math.max(...heights) - Math.min(...heights),
    };
  });

/** Which of the elements lie under the tabs, at least in part. */
const coveredByTabs = (page: Page, selectors: readonly string[]): Promise<readonly string[]> =>
  page.evaluate((wanted) => {
    const tabs = document.querySelector('.panels-tabs')?.getBoundingClientRect();
    return wanted.filter((selector) => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      if (!tabs || !box) return true;
      const isBeside = box.right <= tabs.left || box.left >= tabs.right;
      return !isBeside && box.bottom > tabs.top && box.top < tabs.bottom;
    });
  }, selectors);

const DICE_TAB = '.edge[data-side="bottom"] .edge-tab';

const SIZES = [
  { width: 1440, height: 900, zoom: 1 },
  { width: 1440, height: 900, zoom: 1.5 },
  { width: 1024, height: 768, zoom: 1 },
  { width: 1024, height: 768, zoom: 1.5 },
  { width: 960, height: 600, zoom: 1 },
  { width: 960, height: 600, zoom: 1.5 },
  // The smallest window with the title bar taken off its height.
  { width: 944, height: 561, zoom: 1.5 },
] as const;

async function expectTabsToFit(app: ElectronApplication, page: Page, name: string): Promise<void> {
  for (const size of SIZES) {
    const file = `${name}-${String(size.width)}x${String(size.height)}-${String(size.zoom)}`;
    await resize(app, size);
    await expect
      .poll(async () => Math.abs((await page.evaluate(() => innerWidth)) - size.width / size.zoom))
      // Changing the scale back and forth can cost the page a pixel.
      .toBeLessThan(2);
    await tabOf(page, 'Бой').hover();
    await expect.poll(() => isOnScreen(page, 'right')).toBe(true);
    await page.waitForTimeout(250);
    await photograph(app, `test-results/p-open-${file}.png`);
    expect(await misplacedTabs(page)).toEqual([]);
    expect(await coveredByTabs(page, [DICE_TAB])).toEqual([]);
    await page.mouse.move(150, 250);
    await expect.poll(() => isOnScreen(page, 'right')).toBe(false);
    await photograph(app, `test-results/p-closed-${file}.png`);
    expect(await misplacedTabs(page)).toEqual([]);
    expect(await coveredByTabs(page, [DICE_TAB, '.notices'])).toEqual([]);
    const { share, unevenness } = await spreadOfTabs(page);
    expect(share).toBeGreaterThan(0.85);
    expect(unevenness).toBeLessThan(1);
  }
}

test('every tab of the game opens from the edge of the window', async () => {
  await withTemporaryDirectory(async (directory) => {
    const file = join(directory, 'map.png');
    await sharp({ create: { width: 2000, height: 2000, channels: 3, background: '#a08a6a' } })
      .png()
      .toFile(file);
    const app = await launch(join(directory, 'data'));
    const page = await app.firstWindow();
    await answerFileDialog(app, file);
    await createCampaign(page, 'Ярлыки');

    await test.step('without a map the maps stay open', async () => {
      await expect.poll(() => isOnScreen(page, 'right')).toBe(true);
      await tabOf(page, 'Герои').hover();
      await expect(tabOf(page, 'Герои')).toHaveAttribute('aria-selected', 'true');
      await page.mouse.move(400, 300);
      await expect(tabOf(page, 'Карты')).toHaveAttribute('aria-selected', 'true');
      expect(await isOnScreen(page, 'right')).toBe(true);
      await page.getByRole('button', { name: 'Добавить карту' }).click();
      await expect(canvasOf(page)).toHaveAttribute('data-pending', '0');
      await leavePanels(page);
    });

    await test.step('hovering opens and switches', async () => {
      await tabOf(page, 'Токены').hover();
      await expect.poll(() => isOnScreen(page, 'right')).toBe(true);
      await expect(page.getByRole('button', { name: 'Добавить без картинки' })).toBeVisible();
      await page.getByRole('button', { name: 'Добавить без картинки' }).hover();
      await tabOf(page, 'Журнал').hover();
      await expect(tabOf(page, 'Журнал')).toHaveAttribute('aria-selected', 'true');
      expect(await isOnScreen(page, 'right')).toBe(true);
      await leavePanels(page);
    });

    await test.step('crossing the tabs on the way out does not switch', async () => {
      await tabOf(page, 'Карты').hover();
      await expect.poll(() => isOnScreen(page, 'right')).toBe(true);
      await page.locator('.panels-content').hover();
      const box = await tabOf(page, 'Бой').boundingBox();
      if (!box) throw new Error('The tab is not on screen');
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.move(400, 300);
      await expect.poll(() => isOnScreen(page, 'right')).toBe(false);
      await expect(tabOf(page, 'Карты')).toHaveAttribute('aria-selected', 'true');
    });

    await test.step('a field in use keeps its tab open', async () => {
      await tabOf(page, 'Карты').hover();
      const field = page.locator('.panels-content input[type="number"]').first();
      await field.click();
      await tabOf(page, 'Журнал').hover();
      await page.waitForTimeout(300);
      await expect(tabOf(page, 'Карты')).toHaveAttribute('aria-selected', 'true');
      await page.mouse.move(400, 300);
      await page.waitForTimeout(700);
      expect(await isOnScreen(page, 'right')).toBe(true);
      await field.blur();
      await leavePanels(page);
    });

    await test.step('the keyboard reaches every tab', async () => {
      await tabOf(page, 'Карты').focus();
      await page.keyboard.press('ArrowUp');
      await expect(tabOf(page, 'Журнал')).toBeFocused();
      await expect(tabOf(page, 'Журнал')).toHaveAttribute('aria-selected', 'true');
      await expect.poll(() => isOnScreen(page, 'right')).toBe(true);
      await page.keyboard.press('Home');
      await page.keyboard.press('ArrowDown');
      await expect(tabOf(page, 'Токены')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.locator('.panels-content :focus')).toHaveCount(1);
      await page.locator(':focus').blur();
      await leavePanels(page);
    });

    await test.step('tabs share the height of the window', async () => {
      await openPanel(page, 'left');
      await page.getByRole('button', { name: 'Скрыть карту' }).click();
      await expect(page.locator('.notice-card')).toBeVisible();
      await leavePanels(page);
      await expectTabsToFit(app, page, 'calm');
    });

    await test.step('tabs fit beside a long order of turns', async () => {
      await openTab(page, 'Токены');
      for (let count = 0; count < FIGHTERS; count += 1)
        await page.getByRole('button', { name: 'Добавить без картинки' }).click();
      await openTab(page, 'Бой');
      await page.getByRole('button', { name: 'Добавить всех с карты' }).click();
      await expect(page.locator('.battle-order li')).toHaveCount(FIGHTERS);
      await expectTabsToFit(app, page, 'battle');
    });

    await test.step('the dice menu does not move', async () => {
      for (const width of [960, 1280]) {
        await resize(app, { width, height: 700, zoom: 1 });
        await expect.poll(() => page.evaluate(() => innerWidth)).toBe(width);
        await expectSteadyDiceMenu(page);
      }
      await page.screenshot({ path: 'test-results/p-dice.png' });
    });
    await app.close();
  });
});
