import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test';

export const answerFileDialog = (app: ElectronApplication, path: string): Promise<void> =>
  app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [filePath] });
  }, path);

export const canvasOf = (page: Page): ReturnType<Page['getByTestId']> =>
  page.getByTestId('map-canvas');

type Side = 'left' | 'right' | 'bottom';

/** Panels hide at the edges of the window until the mouse gets there; the right one has only tabs. */
export const openPanel = (page: Page, side: Side): Promise<void> =>
  side === 'right'
    ? page.locator('.panels-tabs [aria-selected="true"]').hover()
    : page.locator(`.edge[data-side="${side}"]`).hover();

export const isOnScreen = (page: Page, side: Side): Promise<boolean> =>
  page.locator(`.edge[data-side="${side}"] .edge-content`).evaluate((panel) => {
    const { left, right, top } = panel.getBoundingClientRect();
    // A zoomed window is wider by its own account than the part of a pixel the panel stops at.
    return right > 0 && left < window.innerWidth - 1 && top < window.innerHeight - 1;
  });

/** Moves to the map and waits, because a closing panel still covers part of it for a moment. */
export async function leavePanels(page: Page): Promise<void> {
  await page.mouse.move(500, 300);
  await expect.poll(() => isOnScreen(page, 'right')).toBe(false);
  await expect.poll(() => isOnScreen(page, 'left')).toBe(false);
  await expect.poll(() => isOnScreen(page, 'bottom')).toBe(false);
}

/** Opens the menu of the game with Esc and chooses something in it. */
export async function chooseInMenu(page: Page, name: string): Promise<void> {
  await leavePanels(page);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Меню игры' }).getByRole('button', { name }).click();
}

export async function openTab(page: Page, name: string): Promise<void> {
  const tab = page.locator('.panels-tabs').getByRole('tab', { name });
  await tab.hover();
  // Hovering does not switch while a field of another tab is being edited.
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

export async function createCampaign(page: Page, name: string): Promise<void> {
  await page.getByText('Играть Мастером').click();
  await page.getByLabel('Название новой кампании').fill(name);
  await page.getByRole('button', { name: 'Создать' }).click();
}

export async function pick(page: Page, button: string, file: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).click();
  await (await chooser).setFiles(file);
}

/** Where a point of the map is in the window right now. */
export async function toScreen(page: Page, x: number, y: number): Promise<[number, number]> {
  const canvas = canvasOf(page);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('The map canvas is not on screen');
  const [scale, centerX, centerY] = await canvas.evaluate((host: HTMLElement) =>
    [host.dataset['scale'], host.dataset['centerX'], host.dataset['centerY']].map(Number),
  );
  if (!scale || centerX === undefined || centerY === undefined) throw new Error('No view yet');
  return [
    box.x + box.width / 2 + (x - centerX) * scale,
    box.y + box.height / 2 + (y - centerY) * scale,
  ];
}

export const hoverAt = async (page: Page, x: number, y: number): Promise<string | null> => {
  await page.mouse.move(...(await toScreen(page, x + 1, y)));
  await page.mouse.move(...(await toScreen(page, x, y)));
  return canvasOf(page).getAttribute('data-hover');
};

export async function drag(
  page: Page,
  from: [number, number],
  to: [number, number],
): Promise<void> {
  await page.mouse.move(...(await toScreen(page, ...from)));
  await page.mouse.down();
  await page.mouse.move(...(await toScreen(page, ...to)), { steps: 8 });
  await page.mouse.up();
}

/** Opens the small window with conditions in the open menu of a token. */
export async function openConditions(page: Page): Promise<Locator> {
  await page.locator('.token-menu').getByRole('button', { name: 'Состояния' }).click();
  return page.locator('.token-menu').getByRole('group', { name: 'Состояния' });
}

/** The open dice menu stays where it is, whatever way of rolling is chosen in it. */
export async function expectSteadyDiceMenu(page: Page): Promise<void> {
  await openPanel(page, 'bottom');
  const menu = page.locator('.edge[data-side="bottom"] .edge-content');
  const place = (): Promise<string> =>
    menu.evaluate((panel) => {
      const { left, top, width } = panel.getBoundingClientRect();
      return [left, top, width].map(Math.round).join(' ');
    });
  await expect(menu).toHaveCSS('transform', 'none');
  const before = await place();
  for (const name of ['преимущество', 'помеха', 'обычный бросок']) {
    const mode = menu.getByRole('button', { name });
    await mode.click();
    await expect(mode).toHaveAttribute('aria-pressed', 'true');
    // Longer than the panel slides.
    await page.waitForTimeout(250);
    expect(await place()).toBe(before);
  }
}
