import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { launch, withTemporaryDirectory } from './launch';
import {
  answerFileDialog,
  canvasOf,
  createCampaign,
  drag,
  leavePanels,
  openConditions,
  openPanel,
  openTab,
  pick,
  toScreen,
} from './table';

test('monsters from the library fight a player in turns', async () => {
  test.setTimeout(120_000);
  await withTemporaryDirectory(async (directory) => {
    const map = join(directory, 'map.jpg');
    await sharp({ create: { width: 2000, height: 1400, channels: 3, background: '#a08a6a' } })
      .jpeg()
      .toFile(map);
    const picture = join(directory, 'goblin.png');
    await sharp({ create: { width: 400, height: 400, channels: 3, background: '#3f7a3a' } })
      .png()
      .toFile(picture);
    const masterApp = await launch(join(directory, 'master'));
    const master = await masterApp.firstWindow();
    const problems: string[] = [];
    master.on('pageerror', (error) => problems.push(String(error)));
    await answerFileDialog(masterApp, map);
    await createCampaign(master, 'Засада');
    await master.getByRole('button', { name: 'Добавить карту' }).click();
    await expect(canvasOf(master)).toHaveAttribute('data-pending', '0');

    await openPanel(master, 'left');
    await master.getByRole('button', { name: 'Игроки' }).click();
    const code = (await master.locator('.room-code').textContent()) ?? '';
    await master.getByRole('button', { name: 'Готово' }).click();
    const playerApp = await launch(join(directory, 'player'));
    const player = await playerApp.firstWindow();
    player.on('pageerror', (error) => problems.push(String(error)));
    await player.getByText('Подключиться').first().click();
    await player.getByLabel('Ваше имя').fill('Анна');
    await player.getByLabel('Адрес Мастера').fill('127.0.0.1');
    await player.getByLabel('Код').fill(code);
    await player.getByRole('button', { name: 'Подключиться' }).click();
    await master.getByRole('button', { name: 'Впустить' }).click();
    await openPanel(player, 'right');
    await pick(
      player,
      'Импорт листа',
      join(import.meta.dirname, '..', 'fixtures', 'lss-monk.json'),
    );
    await player.locator('.sheet-window-bar').getByRole('button', { name: 'Закрыть' }).click();
    await openTab(master, 'Герои');
    await master.getByRole('button', { name: 'На карту' }).click();

    await openTab(master, 'Токены');
    await master.getByRole('button', { name: 'Библиотека существ' }).click();
    const library = master.getByRole('dialog', { name: 'Библиотека существ' });
    await expect(library.getByText('Здесь пока никого нет')).toBeVisible();
    await master.screenshot({ path: 'test-results/b-empty.png' });
    await library.getByRole('button', { name: 'Создать существо' }).click();
    await library.getByLabel('Имя', { exact: true }).fill('Гоблин');
    await library.getByLabel('Вид', { exact: true }).last().fill('гуманоид');
    await library.getByLabel('Опасность').fill('1/4');
    await library.getByLabel('Скорость').fill('30 фт.');
    await library.getByLabel('Лов', { exact: true }).fill('14');
    await library.getByRole('button', { name: 'Добавить атаку' }).click();
    await library.getByLabel('Название атаки').fill('Скимитар');
    await library.getByLabel('Бонус').fill('4');
    await library.getByLabel('Урон, например').fill('1к6+2 рубящий');
    await pick(master, 'Картинка токена', picture);
    await master
      .getByRole('dialog', { name: 'Картинка токена' })
      .getByRole('button', { name: 'Готово' })
      .click();
    await expect(library.locator('.creature-editor img')).toBeVisible();
    await master.keyboard.press('Escape');
    await library.getByRole('button', { name: 'Продолжить заполнение' }).click();
    await expect(library.getByLabel('Имя', { exact: true })).toHaveValue('Гоблин');
    await master.screenshot({ path: 'test-results/b-editor.png' });
    await library.getByRole('button', { name: 'Сохранить' }).click();
    await expect(library.getByRole('heading', { name: 'Гоблин' })).toBeVisible();
    await master.screenshot({ path: 'test-results/b-library.png' });
    await library.getByLabel('Сколько').fill('3');
    await library.getByLabel('Сразу в бой').check();
    await library.getByRole('button', { name: 'Поставить на карту' }).click();
    await expect(library).toBeHidden();
    await openTab(master, 'Токены');
    await master.getByRole('button', { name: 'Библиотека существ' }).click();
    await library.getByRole('button', { name: 'Создать существо' }).click();
    await library.getByLabel('Имя', { exact: true }).fill('Страж склепа');
    await library.getByRole('button', { name: 'Добавить атаку' }).click();
    await library.getByLabel('Название атаки').fill('Алебарда');
    await library.getByLabel('Урон, например').fill('1к10+3 рубящий');
    await library.getByRole('button', { name: 'Сохранить' }).click();
    await library.getByLabel('Скрыть от игроков').check();
    await library.getByLabel('Сразу в бой').check();
    await library.getByRole('button', { name: 'Поставить на карту' }).click();

    await openTab(master, 'Бой');
    await expect(master.locator('.battle-list > li')).toHaveCount(4);
    await master.getByRole('button', { name: 'Добавить всех с карты' }).click();
    await expect(master.locator('.battle-list > li')).toHaveCount(5);
    await expect(player.locator('.battle-order li')).toHaveCount(4);
    await expect(player.locator('.battle-bar')).not.toContainText('Страж склепа');

    await leavePanels(player);
    await player.locator('.battle-bar').getByRole('button', { name: 'Бросить инициативу' }).click();
    await expect(player.locator('.battle-initiative', { hasText: '?' })).toHaveCount(0);

    const options = master.locator('.fighter-options');
    const goblin = master.locator('.battle-list > li', { hasText: 'Гоблин 1' });
    const guard = master.locator('.battle-list > li', { hasText: 'Страж склепа' });
    const goblinToggle = goblin.getByRole('button').first();
    const guardToggle = guard.getByRole('button').first();
    await goblinToggle.click();
    await expect(goblin.locator('.fighter-options')).toBeVisible();
    await guardToggle.click();
    await expect(options).toHaveCount(1);
    await expect(guard.locator('.fighter-options')).toBeVisible();
    await expect(goblinToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(guardToggle).toHaveAttribute('aria-expanded', 'true');
    await guardToggle.click();
    await expect(options).toHaveCount(0);
    await expect(guardToggle).toHaveAttribute('aria-expanded', 'false');

    // A value above any roll puts the hero first, whatever the dice said.
    const hero = master.locator('.battle-list > li', { hasText: 'Артьйом' });
    await hero.getByRole('button').first().click();
    await hero.getByLabel('Инициатива').fill('50');
    const turns = hero.getByLabel('Ходов');
    const apply = hero.getByRole('button', { name: 'Наложить' });
    await expect(turns).toHaveValue('0');
    await expect(apply).toBeDisabled();
    await turns.fill('1');
    await apply.click();
    await expect(hero.locator('.item')).toContainText('Отравлен');
    await expect(turns).toHaveValue('0');
    await expect(apply).toBeDisabled();
    await master.screenshot({ path: 'test-results/b-panel.png' });
    await master.getByRole('tabpanel').getByRole('button', { name: 'Начать бой' }).click();
    await expect(player.getByText('Ваш ход!')).toBeVisible();
    await player.waitForTimeout(400);
    await player.screenshot({ path: 'test-results/b-player.png' });

    await openTab(master, 'Токены');
    await master.locator('.item-list').getByRole('button', { name: 'Гоблин 1' }).click();
    await leavePanels(master);
    await canvasOf(master).dblclick({ position: await middleOf(master) });
    const card = master.locator('.creature-window');
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Гоблин: Скимитар', exact: true }).click();
    await master.waitForTimeout(500);
    await master.screenshot({ path: 'test-results/b-card.png' });
    await test.step('the way of rolling stays chosen while the card is open', async () => {
      const newest = async (): Promise<string> => {
        await openTab(master, 'Журнал');
        return (await master.locator('.journal li').first().textContent()) ?? '';
      };
      const attack = card.getByRole('button', { name: 'Гоблин: Скимитар', exact: true });
      const disadvantage = card.getByRole('button', { name: 'помеха' });
      expect(await newest()).not.toContain('помеха');
      await disadvantage.click();
      for (let count = 0; count < 2; count += 1) {
        await attack.click();
        await expect.poll(newest).toContain('помеха');
      }
      await attack.click({ modifiers: ['Shift'] });
      await expect.poll(newest).toContain('преимущество');
      await expect(disadvantage).toHaveAttribute('aria-pressed', 'true');
      await card.getByRole('button', { name: /рубящий/ }).click();
      await expect.poll(newest).not.toMatch(/преимущество|помеха/);
      await leavePanels(master);
      await master.screenshot({ path: 'test-results/b-card-mode.png' });
    });
    await card.getByRole('button', { name: 'Закрыть' }).click();

    await test.step('damage and healing stand in line', async () => {
      await canvasOf(master).click({ position: await middleOf(master), button: 'right' });
      const menu = master.locator('.token-menu');
      await expect(menu).toBeVisible();
      await master.screenshot({ path: 'test-results/b-menu.png' });
      const parts = await menu.locator('.hit-points > :is(button, input)').evaluateAll((elements) =>
        elements.map((element) => {
          const { top, width, height } = element.getBoundingClientRect();
          return { top, width, height };
        }),
      );
      const [damage, amount, heal] = parts;
      expect(damage).toEqual(heal);
      expect(amount).toMatchObject({ top: damage?.top, height: damage?.height });
      await master.keyboard.press('Escape');
    });

    await leavePanels(master);
    const playerHero = async (): Promise<[number, number]> => {
      await openTab(player, 'Токены');
      await player.locator('.item-list').getByRole('button', { name: 'Артьйом' }).click();
      await leavePanels(player);
      const { x, y } = await middleOf(player);
      return [x, y];
    };
    await test.step('conditions are the same on the token and in the sheet', async () => {
      await player.mouse.click(...(await playerHero()), { button: 'right' });
      await (await openConditions(player)).getByRole('button', { name: 'Ослеплён' }).click();
      await player.locator('.token-menu').getByRole('button', { name: 'Открыть лист' }).click();
      const sheet = player.locator('.sheet-window');
      const blinded = sheet.getByRole('button', { name: 'Ослеплён' });
      await expect(blinded).toHaveAttribute('aria-pressed', 'true');
      await blinded.click();
      await expect(blinded).toHaveAttribute('aria-pressed', 'false');
      await player.locator('.sheet-window-bar').getByRole('button', { name: 'Закрыть' }).click();
      await player.mouse.click(...(await playerHero()), { button: 'right' });
      const onToken = (await openConditions(player)).getByRole('button', { name: 'Ослеплён' });
      await expect(onToken).toHaveAttribute('aria-pressed', 'false');
      await player.keyboard.press('Escape');
      await player.keyboard.press('Escape');
      await expect(player.locator('.token-menu')).toBeHidden();
    });

    await test.step('lines are seen by everyone and can be erased', async () => {
      for (const page of [master, player]) {
        await openPanel(page, 'left');
        await page.getByRole('button', { name: 'Рисование' }).click();
        await leavePanels(page);
      }
      await master.getByRole('button', { name: 'Синий' }).click();
      await drag(master, [500, 1000], [1500, 1150]);
      await drag(player, [600, 1200], [1300, 1250]);
      await expect.poll(() => colorAt(player, 1000, 1075)).toBe('blue');
      await expect.poll(() => colorAt(master, 950, 1225)).toBe('red');
      await player.screenshot({ path: 'test-results/b-drawing-player.png' });
      await master.screenshot({ path: 'test-results/b-drawing-master.png' });
      await player.getByRole('button', { name: 'Ластик' }).click();
      await drag(player, [1000, 1000], [950, 1300]);
      await expect.poll(() => colorAt(master, 950, 1225)).toBe('map');
      await expect.poll(() => colorAt(player, 1000, 1075)).toBe('blue');
      await master.getByRole('button', { name: 'Стереть всё' }).click();
      await expect.poll(() => colorAt(player, 1000, 1075)).toBe('map');
      for (const page of [master, player]) await page.keyboard.press('Escape');
    });

    await test.step('the map can be hidden', async () => {
      await openPanel(master, 'left');
      await master.getByRole('button', { name: 'Скрыть карту' }).click();
      await expect(player.locator('.curtain')).toBeVisible();
      await expect(player.locator('.battle-bar')).toBeHidden();
      await leavePanels(player);
      await leavePanels(master);
      await player.screenshot({ path: 'test-results/b-curtain-player.png' });
      await master.screenshot({ path: 'test-results/b-curtain-master.png' });
      await master.getByRole('button', { name: 'Показать игрокам' }).click();
      await expect(player.locator('.curtain')).toBeHidden();
      await expect(player.locator('.battle-bar')).toBeVisible();
    });
    const next = master.locator('.battle-bar').getByRole('button', { name: 'Следующий ход' });
    await next.click();
    await expect(player.getByText('Ваш ход!')).toBeHidden();
    for (let turn = 0; turn < 4; turn += 1) await next.click();
    await expect(player.getByText('Раунд 2')).toBeVisible();
    await expect(player.getByText('Ваш ход!')).toBeVisible();

    await openTab(master, 'Бой');
    await master.getByRole('button', { name: 'Закончить бой' }).click();
    await master.getByRole('alertdialog').getByRole('button', { name: 'Закончить бой' }).click();
    await expect(player.locator('.battle-bar')).toBeHidden();

    await test.step('deleting a hero asks shortly and moves nothing', async () => {
      await openTab(master, 'Герои');
      const row = master.locator('.character');
      const before = await row.boundingBox();
      const trash = row.getByRole('button', { name: 'Удалить персонажа' });
      const question = master.getByRole('alertdialog');
      await trash.click();
      await expect(question).toContainText('Уверены?');
      await expect(question.getByRole('button', { name: 'Нет' })).toBeFocused();
      expect(await row.boundingBox()).toEqual(before);
      await master.screenshot({ path: 'test-results/b-delete-hero.png' });
      await master.keyboard.press('Escape');
      await expect(question).toBeHidden();
      await trash.click();
      await question.getByRole('button', { name: 'Нет' }).click();
      await expect(row).toHaveCount(1);
      await trash.click();
      await question.getByRole('button', { name: 'Да' }).click();
      await expect(row).toHaveCount(0);
    });
    expect(problems).toEqual([]);
  });
});

/** The colour of the map's pixel, as far as this test can tell them apart. */
async function colorAt(page: Page, x: number, y: number): Promise<string> {
  const [left, top] = await toScreen(page, x, y);
  const clip = { x: Math.round(left), y: Math.round(top), width: 1, height: 1 };
  const { data } = await sharp(await page.screenshot({ clip }))
    .raw()
    .toBuffer({ resolveWithObject: true });
  const [red = 0, , blue = 0] = data;
  if (blue > red) return 'blue';
  return red > 200 ? 'red' : 'map';
}

async function middleOf(page: Page): Promise<{ x: number; y: number }> {
  const box = await canvasOf(page).boundingBox();
  if (!box) throw new Error('The map canvas is not on screen');
  return { x: box.width / 2, y: box.height / 2 };
}
