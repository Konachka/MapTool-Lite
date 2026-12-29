import { readFileSync } from 'node:fs';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { beforeAll, describe, expect, test } from 'vitest';
import { deriveStats, type CharacterSheet, type TextSection } from '@shared/rules/character';
import { importLssJson, SheetImportError, type ImportedSheet } from '@shared/rules/import-lss';
import { importLssPdf } from '@shared/rules/import-lss-pdf';
import { explainAttack } from '@shared/rules/import-lss-pdf-tables';
import type { PdfPageText, PdfTextItem } from '@shared/rules/pdf-page';
import { PDF_OPTIONS } from '../../src/renderer/src/pdf/pdf-options';
import { readPages } from '../../src/renderer/src/pdf/read-pages';

const fromJson = importLssJson(readFileSync('tests/fixtures/lss-monk.json', 'utf8')).sheet;
let pages: readonly PdfPageText[] = [];
let imported: ImportedSheet;
let sheet: CharacterSheet;

beforeAll(async () => {
  const data = new Uint8Array(readFileSync('tests/fixtures/lss-monk.pdf'));
  const loading = getDocument({ ...PDF_OPTIONS, data });
  pages = await readPages(await loading.promise, OPS);
  await loading.destroy();
  imported = importLssPdf(pages);
  ({ sheet } = imported);
});

// Runs of spaces and line breaks: matches "a  b" and "a\nb" between the letters, not "ab".
// https://regex101.com/?flavor=javascript&regex=%5Cs%2B&flags=gu&testString=a%20%20b%0Aab
const SPACES = /\s+/gu;
const withoutSpaces = (text: string): string => text.replace(SPACES, '');

describe('the same character from the PDF and from JSON', () => {
  test('every field except the ones listed here is equal', () => {
    // These four are compared in the tests below.
    const { info, weapons, resources, texts } = fromJson;
    expect({ ...sheet, info, weapons, resources, texts }).toEqual(fromJson);
  });

  test('the background is cut off by the site and personal details are not printed', () => {
    const missing = { age: '', height: '', weight: '', eyes: '', skin: '', hair: '' };
    expect(sheet.info).toEqual({
      ...fromJson.info,
      ...missing,
      background: 'Дальний Путешествен',
    });
  });

  test('weapons differ only in ids, the spelling of damage and cut off notes', () => {
    const comparable = ({ weapons }: CharacterSheet): unknown =>
      weapons.map(({ name, ability, proficient, bonus }) => ({ name, ability, proficient, bonus }));
    expect(comparable(sheet)).toEqual(comparable(fromJson));

    expect(sheet.weapons.map(({ damage }) => damage)).toEqual([
      '2d4+5 Колющий',
      '1d8+5 Дробящий',
      '2d6+5 Силовое поле',
      '2d4+5 Колющий',
      '2d4+5 Колющий',
      '2d4+5 Силовое поле',
    ]);
    const cutOff = ['Дротик Скайрита', 'Дротик Темного железа'];
    sheet.weapons.forEach(({ name, notes }, index) => {
      const full = fromJson.weapons[index]?.notes ?? '';
      expect(full.startsWith(notes)).toBe(true);
      expect(notes === full).toBe(!cutOff.includes(name));
    });
  });

  test('resources differ only in ids, order and a maximum that is not printed', () => {
    const comparable = ({ resources }: CharacterSheet): unknown =>
      resources
        .map(({ name, current, max, reset }) => ({
          name,
          current,
          max: name === 'Удары Катаной' ? 'not printed' : max,
          reset,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    expect(comparable(sheet)).toEqual(comparable(fromJson));
  });

  test('complete texts are equal', () => {
    const cutOff: readonly string[] = ['traits', 'features', 'equipment'];
    const complete = ({ texts }: CharacterSheet): unknown =>
      Object.entries(texts)
        .filter(([section]) => !cutOff.includes(section))
        .map(([section, text]) => {
          const lines = text.split('\n').map((line) => line.replace(SPACES, ' ').trim());
          return [section, lines.join('\n').trim()];
        });
    expect(complete(sheet)).toEqual(complete(fromJson));
  });

  test.each<TextSection>(['traits', 'features', 'equipment'])(
    'what is printed of %s is the beginning of the full text',
    (section) => {
      // The one difference between the fixtures themselves: the PDF was made before this comma.
      const full = withoutSpaces(fromJson.texts[section]).replace('жидкости,не', 'жидкостине');
      const printed = withoutSpaces(sheet.texts[section]);
      expect(printed.length).toBeGreaterThan(300);
      expect(full.slice(0, printed.length)).toBe(printed);
    },
  );

  test('wrapped lines become paragraphs again and bold stays', () => {
    expect(sheet.texts.traits.split('\n')).toEqual(
      expect.arrayContaining([
        '**Критическое состояние** - 12 хитов',
        '**ТЕРПЕЛИВАЯ ОБОРОНА**',
        'Вы тратите 1 очко ци в свой ход, чтобы совершить бонусным действием **Уклонение**.',
      ]),
    );
    expect(sheet.texts.equipment).toContain(
      '\n2 дротика Скайрита\n2 дротика из Тёмного железа\n4 дротика из Квиксодия\n\nКольцо Мимика\n',
    );
    // A word longer than a line is printed in two pieces.
    expect(sheet.texts.equipment).toContain(`\n${'='.repeat(45)}\n`);
  });

  test('calculated numbers are the printed ones', () => {
    expect(deriveStats(sheet)).toEqual(deriveStats(fromJson));
  });

  test('points out the shield and the cut off texts', () => {
    expect(imported.notes).toEqual(['shieldWithUnarmoredDefense', 'textTruncated']);
  });
});

type Change = (item: PdfTextItem) => string | undefined;

/** Rewrites printed texts; `undefined` removes one. Widths follow the length of the text. */
const reprint = (page: PdfPageText, change: Change): PdfPageText => ({
  ...page,
  items: page.items.flatMap((item) => {
    const text = change(item);
    if (text === undefined) return [];
    const width = (item.width / Math.max(item.text.length, 1)) * text.length;
    return [{ ...item, text, width }];
  }),
});

const reprintAll = (
  change: (item: PdfTextItem, page: number) => string | undefined,
): readonly PdfPageText[] =>
  pages.map((page, index) => reprint(page, (item) => change(item, index)));

const replaceTexts =
  (replacements: Readonly<Record<string, string>>): Change =>
  ({ text }) =>
    replacements[text] ?? text;

/** Texts of the panels and amounts of resources; no field or label has this size. */
const isPanelText = ({ height }: PdfTextItem): boolean => height > 7.9 && height < 8.4;

/** Baselines of the rows of the weapon table. */
const isWeaponRow = ({ x, y }: PdfTextItem): boolean => x > 240 && y > 215 && y < 310;

describe('sheets of other characters', () => {
  test('a short name, no weapons and nothing filled in', () => {
    const labels = new Set(['ЗНАЧЕНИЕ', 'МОДИФИКАТОР', 'ЗАМЕТКИ']);
    const changed = reprintAll((item, page) => {
      const isTitle = item.height < 7 && item.text === item.text.toUpperCase();
      if (page > 0) return isTitle || labels.has(item.text) ? item.text : undefined;
      if (isWeaponRow(item)) return undefined;
      if (isPanelText(item) || item.height > 16) return undefined;
      const cleared = ['Монах', 'Путь Кэнсея', 'Дальний Путешествен', '67', '14 / 14', '140000'];
      if (cleared.includes(item.text)) return undefined;
      return replaceTexts({ Артьйом: 'Ян' })(item);
    });
    const { sheet: empty, notes } = importLssPdf(changed);
    expect(empty).toMatchObject({
      name: 'Ян',
      experience: 0,
      weapons: [],
      resources: [],
      spellAbility: null,
      hitPoints: { current: 0, max: 0, temporary: 0 },
      hitDice: { die: 'd8' },
      abilities: fromJson.abilities,
    });
    expect(empty.info).toMatchObject({ class: '', subclass: '', race: 'Человек', background: '' });
    expect(Object.values(empty.texts).join('')).toBe('');
    expect(notes).not.toContain('textTruncated');
  });

  test('a wizard with expertise, half of the marks and one cantrip', () => {
    const changed = pages.map((page) => {
      const reprinted = reprint(page, (item) => {
        // Intelligence is in the block that starts the second column.
        const isIntelligence = item.x > 135 && item.x < 228 && item.y > 132 && item.y < 285;
        if (isIntelligence) {
          const replaced = { '10': '18', '+0': '+4', '+5': '+9' } as const;
          if (item.text === '+5' && item.y > 230) return '14';
          return replaceTexts(replaced)(item);
        }
        if (isWeaponRow(item) && item.y > 230) return undefined;
        const text = replaceTexts({
          Монах: 'Волшебник',
          Мудрость: 'Интеллект',
          'Дротик 7': 'Огненный снаряд',
          '2d4+5 Колющий': '3d10 Огонь',
          '21': '15',
        })(item);
        return isWeaponRow(item) && text === '10' ? '9' : text;
      });
      const isShield = ({ x }: { readonly x: number }): boolean => x > 325 && x < 335;
      return {
        ...reprinted,
        marks: page.marks.map((mark) => ({ ...mark, checked: !isShield(mark) })),
      };
    });
    const { sheet: wizard, notes } = importLssPdf(changed);
    expect(wizard).toMatchObject({
      armor: 15,
      shield: false,
      spellAbility: 'int',
      exhaustion: 6,
      inspiration: true,
      deathSaves: { successes: 3, failures: 3 },
    });
    expect(wizard.abilities.int).toBe(18);
    expect(wizard.saves).toContain('int');
    expect(wizard.skills).toMatchObject({ history: 2, arcana: 0, perception: 1 });
    expect(wizard.weapons).toEqual([
      {
        id: 'weapon-0',
        name: 'Огненный снаряд',
        ability: 'int',
        proficient: true,
        bonus: 0,
        damage: '3d10 Огонь',
        notes: '',
      },
    ]);
    expect(notes).toEqual(['textTruncated']);
  });

  test('coins, a renamed panel, an initiative bonus and an odd skill bonus', () => {
    const changed = pages.map((page) => {
      const gold = page.items.find(({ text }) => text === 'ЗМ');
      const reprinted = reprint(page, (item) => {
        const isInitiative = item.text === '+5' && item.y > 155 && item.y < 170 && item.x > 240;
        if (isInitiative) return '+8';
        if (item.text === '-1') return '+1';
        return replaceTexts({ ЧЕРТЫ: 'МОИ ПРАВИЛА' })(item);
      });
      const coins = gold ? [{ ...gold, text: '1 250', y: gold.y + 15 }] : [];
      return { ...reprinted, items: [...reprinted.items, ...coins] };
    });
    const { sheet: changedSheet, notes } = importLssPdf(changed);
    expect(changedSheet.coins).toEqual({ cp: 0, sp: 0, ep: 0, gp: 1250, pp: 0 });
    expect(changedSheet.initiative).toBe(8);
    expect(changedSheet.skills.athletics).toBe(0);
    expect(changedSheet.texts.feats).toBe('**Мои правила**\nПодвижный (Отход без действия)');
    expect(notes).toContain('fieldsUnclear');
  });

  test('says so when the shield cannot be told', () => {
    const { sheet: unknown, notes } = importLssPdf(pages.map((page) => ({ ...page, marks: [] })));
    expect(unknown).toMatchObject({ shield: false, armor: 21 });
    expect(notes).toEqual(['textTruncated', 'fieldsUnclear']);
  });
});

describe('explaining a printed attack bonus', () => {
  const modifiers = { str: 3, dex: 3, con: 0, int: 0, wis: 4, cha: 0 };
  const rules = { modifiers, proficiencyBonus: 2, spellAbility: null };

  test.each([
    { total: 5, expected: { ability: 'str', proficient: true, bonus: 0 } },
    { total: 7, expected: { ability: 'str', proficient: true, bonus: 2 } },
    { total: 3, expected: { ability: 'str', proficient: false, bonus: 0 } },
    { total: 1, expected: { ability: 'str', proficient: false, bonus: -2 } },
  ])('$total', ({ total, expected }) => {
    expect(explainAttack(total, rules)).toEqual(expected);
  });

  test('a cantrip uses the spell ability', () => {
    expect(explainAttack(6, { ...rules, spellAbility: 'wis' })).toEqual({
      ability: 'wis',
      proficient: true,
      bonus: 0,
    });
  });
});

test('refuses other PDFs', () => {
  const blank = { width: 595, height: 842, items: [], frames: [], marks: [], icons: [] };
  expect(() => importLssPdf([])).toThrow(SheetImportError);
  expect(() => importLssPdf([blank])).toThrow(SheetImportError);
  expect(() => importLssPdf(pages.slice(1))).toThrow(SheetImportError);
});
