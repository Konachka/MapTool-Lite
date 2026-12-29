export const LANGUAGES = ['ru', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

export const DEFAULT_LANGUAGE: Language = 'ru';

export const LANGUAGE_NAMES = {
  ru: 'Русский',
  en: 'English',
} as const satisfies Record<Language, string>;

const ru = {
  'app.tagline': 'Виртуальный стол для D&D 5e',
  'start.create.title': 'Создать игру',
  'start.create.hint': 'Вы Мастер: карты, токены и туман на вашем компьютере',
  'start.join.title': 'Подключиться',
  'start.join.hint': 'Вы игрок: войти по адресу Мастера',
  'start.continue.title': 'Продолжить',
  'start.continue.hint': 'Открыть сохранённую кампанию',
  'start.inDevelopment': 'в разработке',
  'settings.language': 'Язык',
  'settings.saveFailed': 'Не удалось сохранить настройку. Она вернётся при следующем запуске.',
  'app.version': 'Версия {version}',
} as const;

export type MessageKey = keyof typeof ru;

const en = {
  'app.tagline': 'A virtual tabletop for D&D 5e',
  'start.create.title': 'Create a game',
  'start.create.hint': 'You are the Game Master: maps, tokens and fog live on your computer',
  'start.join.title': 'Join a game',
  'start.join.hint': "You are a player: connect using the Game Master's address",
  'start.continue.title': 'Continue',
  'start.continue.hint': 'Open a saved campaign',
  'start.inDevelopment': 'in development',
  'settings.language': 'Language',
  'settings.saveFailed': 'Could not save the setting. It will revert at the next launch.',
  'app.version': 'Version {version}',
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
