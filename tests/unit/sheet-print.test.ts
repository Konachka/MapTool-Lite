import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { splitBold } from '@shared/bold-text';
import { escapeHtml } from '@shared/html';
import { translate } from '@shared/locale';
import { EMPTY_SHEET, TEXT_SECTIONS } from '@shared/rules/character';
import { importLssJson } from '@shared/rules/import-lss';
import { renderSheetHtml } from '@shared/sheet-print';

const { sheet } = importLssJson(readFileSync('tests/fixtures/lss-monk.json', 'utf8'));
const EVIL = `<script>alert("1")</script><img src=x onerror='a&b'>`;

describe('the printed sheet', () => {
  test.each(TEXT_SECTIONS)('has every paragraph of "%s"', (section) => {
    const page = renderSheetHtml(sheet, 'ru', undefined);
    const paragraphs = sheet.texts[section].split('\n').filter((line) => line.trim());
    const printed = paragraphs.map(
      (line) =>
        `${splitBold(line)
          .map(({ text, bold }) => (bold ? `<b>${escapeHtml(text)}</b>` : escapeHtml(text)))
          .join('')}</p>`,
    );
    expect(printed.filter((paragraph) => !page.includes(paragraph))).toEqual([]);
    const title = `<h2>${translate('ru', `sheet.text.${section}`)}</h2>`;
    expect(page.includes(title)).toBe(paragraphs.length > 0);
  });

  test('has every weapon and resource', () => {
    const page = renderSheetHtml(sheet, 'ru', undefined);
    const names = [
      ...sheet.weapons.map(({ name }) => `<td>${name}</td>`),
      ...sheet.resources.map(({ name }) => `<span>${name} <small>`),
    ];
    expect(names.filter((name) => !page.includes(name))).toEqual([]);
  });

  test('escapes everything the user wrote', () => {
    const page = renderSheetHtml(
      {
        ...EMPTY_SHEET,
        name: EVIL,
        info: { ...EMPTY_SHEET.info, class: EVIL, subclass: EVIL, race: EVIL, eyes: EVIL },
        hitDice: { die: EVIL, current: 1, max: 1 },
        weapons: [
          {
            id: EVIL,
            name: EVIL,
            ability: 'str',
            proficient: true,
            bonus: 0,
            damage: EVIL,
            notes: EVIL,
          },
        ],
        resources: [{ id: EVIL, name: EVIL, current: 1, max: 1, reset: 'none' }],
        texts: { ...EMPTY_SHEET.texts, notes: `**${EVIL}** ${EVIL}` },
      },
      'en',
      undefined,
    );
    expect(page).not.toContain('<script');
    expect(page).not.toContain('<img');
    expect(page).toContain(`<b>${escapeHtml(EVIL)}</b> ${escapeHtml(EVIL)}`);
  });

  test('embeds only pictures that come with the page', () => {
    expect(renderSheetHtml(sheet, 'ru', 'data:image/png;base64,AAAA')).toContain(
      'src="data:image/png;base64,AAAA"',
    );
    expect(renderSheetHtml(sheet, 'ru', 'https://example.com/a.png')).not.toContain('<img');
    expect(renderSheetHtml(sheet, 'ru', 'data:image/png,"><script>')).not.toContain('<script');
  });
});

test.each([
  { line: 'a **b** c', expected: ['a ', '*b', ' c'] },
  { line: '**b**', expected: ['*b'] },
  { line: 'a ** b', expected: ['a ', '** b'] },
  { line: '**a** 2**3', expected: ['*a', ' 2', '**3'] },
  { line: 'a****b', expected: ['a', '****', 'b'] },
  { line: '', expected: [] },
])('finds bold in "$line"', ({ line, expected }) => {
  expect(splitBold(line).map(({ text, bold }) => (bold ? `*${text}` : text))).toEqual(expected);
});
