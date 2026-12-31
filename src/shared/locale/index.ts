import { battleEn, battleRu } from './battle';
import { commonEn, commonRu } from './common';
import { tableEn, tableRu } from './table';
import { diceEn, diceRu } from './dice';
import { diceSkinEn, diceSkinRu } from './diceSkin';
import { settingsEn, settingsRu } from './settings';
import { sheetEn, sheetRu } from './sheet';
import { updatesEn, updatesRu } from './updates';
import { imagesEn, imagesRu } from './images';
import { tokenImageEn, tokenImageRu } from './tokenImage';

export const LANGUAGES = ['ru', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

export const DEFAULT_LANGUAGE: Language = 'ru';

export const LANGUAGE_NAMES = {
  ru: 'Русский',
  en: 'English',
} as const satisfies Record<Language, string>;

const ru = {
  ...commonRu,
  ...tableRu,
  ...battleRu,
  ...diceRu,
  ...diceSkinRu,
  ...sheetRu,
  ...settingsRu,
  ...tokenImageRu,
  ...updatesRu,
  ...imagesRu,
} as const;

export type MessageKey = keyof typeof ru;

const en = {
  ...commonEn,
  ...tableEn,
  ...battleEn,
  ...diceEn,
  ...diceSkinEn,
  ...sheetEn,
  ...settingsEn,
  ...tokenImageEn,
  ...updatesEn,
  ...imagesEn,
} as const satisfies Record<MessageKey, string>;

const DICTIONARIES: Readonly<Record<Language, Readonly<Record<MessageKey, string>>>> = { ru, en };

/** Substitutes `{name}` placeholders; an unknown placeholder stays visible so it gets noticed. */
export function translate(
  language: Language,
  key: MessageKey,
  params: Readonly<Record<string, string>> = {},
): string {
  return Object.entries(params).reduce<string>(
    (text, [name, value]) => text.replaceAll(`{${name}}`, () => value),
    DICTIONARIES[language][key],
  );
}
