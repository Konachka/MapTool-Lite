import { expect, test } from '@playwright/test';
import { launch, withTemporaryDirectory } from './launch';

test('starts in Russian and remembers the chosen language', async () => {
  await withTemporaryDirectory(async (userData) => {
    const first = await launch(userData);
    const page = await first.firstWindow();
    await expect(page.getByText('Играть Мастером')).toBeVisible();
    await expect
      .poll(() => page.locator('header img').evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await page.screenshot({ path: 'test-results/start.png' });
    expect(await page.evaluate(() => 'require' in window)).toBe(false);
    await page.getByLabel('English').check();
    await expect(page.getByText('Play as Game Master')).toBeVisible();
    await first.close();

    const second = await launch(userData);
    await expect((await second.firstWindow()).getByText('Play as Game Master')).toBeVisible();
    await second.close();
  });
});
