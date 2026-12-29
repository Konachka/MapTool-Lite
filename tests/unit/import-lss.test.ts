import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { changeHitPoints, deriveStats, EMPTY_SHEET } from '@shared/rules/character';
import { importLssJson, SheetImportError } from '@shared/rules/import-lss';

const { sheet, notes, portraitUrl } = importLssJson(
  readFileSync('tests/fixtures/lss-monk.json', 'utf8'),
);

describe('a character from Long Story Short', () => {
  test('basic fields', () => {
    expect(sheet).toMatchObject({
      name: 'Артьйом',
      level: 14,
      experience: 140000,
      proficiencyBonus: 5,
      speed: 65,
      hitPoints: { current: 67, max: 67, temporary: 0 },
      hitDice: { die: 'd8', current: 14, max: 14 },
      spellAbility: 'wis',
    });
    expect(sheet.info).toMatchObject({
      class: 'Монах',
      subclass: 'Путь Кэнсея',
      race: 'Человек',
      alignment: 'Хаотично - Нейтральный',
      hair: 'Ранет',
    });
    expect(portraitUrl).toContain('portrait.webp');
  });

  // Every number here is printed on the PDF that the site makes from the same character.
  test('calculated numbers match the printed sheet', () => {
    const stats = deriveStats(sheet);
    expect(stats.modifiers).toEqual({ str: -1, dex: 5, con: 0, int: 0, wis: 4, cha: 2 });
    expect(stats.saves).toEqual({ str: 4, dex: 10, con: 5, int: 5, wis: 9, cha: 7 });
    expect(stats.skills).toMatchObject({
      athletics: -1,
      acrobatics: 5,
      sleightOfHand: 5,
      stealth: 10,
      history: 5,
      perception: 9,
      insight: 9,
      animalHandling: 4,
      persuasion: 2,
    });
    expect(stats).toMatchObject({
      armorClass: 21,
      initiative: 5,
      passivePerception: 19,
      spellAttack: 9,
      spellSaveDifficulty: 17,
      attackBonuses: [10, 10, 11, 10, 10, 10],
    });
  });

  test('resources keep their amounts and rests', () => {
    expect(sheet.resources).toHaveLength(6);
    expect(sheet.resources.find(({ name }) => name === 'Энергия Ци')).toMatchObject({
      current: 14,
      max: 15,
      reset: 'short',
    });
  });

  test('long texts arrive whole, unlike in the PDF', () => {
    expect(sheet.texts.equipment).toContain('5 зелье долгой смерти');
    expect(sheet.texts.equipment).toContain('1 колбы');
    expect(sheet.texts.traits).toContain('**ОШЕЛОМЛЯЮЩИЙ УДАР**');
    expect(sheet.texts.traits).toContain('**ЯЗЫК СОЛНЦА И ЛУНЫ**');
    expect(sheet.texts.notes).toContain('**Предметы из необычных металлов**\nКатана из квиксотия:');
    expect(sheet.texts.proficiencies).toContain('Языки: Все');
  });

  test('points out a shield that switches off unarmored defense', () => {
    expect(notes).toEqual(['shieldWithUnarmoredDefense']);
  });
});

test.each([
  { name: 'not JSON', text: 'hello' },
  { name: 'another JSON', text: '{"a":1}' },
  { name: 'broken inner JSON', text: '{"data":"{"}' },
])('refuses $name', ({ text }) => {
  expect(() => importLssJson(text)).toThrow(SheetImportError);
});

test('a nearly empty character still opens', () => {
  const imported = importLssJson('{"data":{"stats":{"str":{"score":"abc"}},"weaponsList":[{}]}}');
  expect(imported.sheet.abilities).toEqual(EMPTY_SHEET.abilities);
  expect(imported.sheet.weapons).toHaveLength(1);
});

test.each([
  { delta: -5, expected: { current: 8, max: 10, temporary: 0 } },
  { delta: -2, expected: { current: 10, max: 10, temporary: 1 } },
  { delta: -99, expected: { current: 0, max: 10, temporary: 0 } },
  { delta: 99, expected: { current: 10, max: 10, temporary: 3 } },
])('hit points change by $delta', ({ delta, expected }) => {
  expect(changeHitPoints({ current: 10, max: 10, temporary: 3 }, delta)).toEqual(expected);
});
