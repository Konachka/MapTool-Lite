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
  'panel.tools': 'Инструменты',
  'panel.maps': 'Карты и сетка',
  'grid.outline.onMap': 'Обведите клетку на карте. Esc — отменить',
  'table.back': 'Выйти в меню',
  'table.empty.title': 'Перетащите сюда карту',
  'table.empty.hint': 'PNG или JPEG, до 40 000 пикселей по стороне',
  'tool.pan': 'Рука',
  'tool.cell': 'Обвести клетку',
  'tool.fit': 'Показать всё',
  'maps.title': 'Карты',
  'maps.import': 'Добавить карту',
  'maps.size': '{width} × {height}',
  'maps.importing': 'Готовим карту: {percent}%',
  'maps.cancelImport': 'Отменить',
  'maps.delete': 'Удалить карту «{name}»',
  'maps.deleteQuestion': 'Удалить карту «{name}»?',
  'maps.deleteHint': 'Настройки сетки пропадут. Исходный файл на компьютере останется.',
  'maps.deleteConfirm': 'Удалить',
  'maps.deleteCancel': 'Отмена',
  'maps.deleteFailed': 'Не удалось удалить карту. Попробуйте ещё раз.',
  'maps.listFailed': 'Не удалось прочитать список карт. Перезапустите приложение.',
  'import.unsupported': 'Это не PNG и не JPEG. Сохраните карту в одном из этих форматов.',
  'import.tooLarge': 'Карта больше 40 000 пикселей по стороне. Уменьшите её и попробуйте снова.',
  'import.unreadable': 'Файл не читается: возможно, он повреждён или скачан не полностью.',
  'import.diskFull': 'На диске не хватает места для карты.',
  'import.busy': 'Дождитесь, пока закончится текущая карта.',
  'import.unknown': 'Не удалось добавить карту. Попробуйте ещё раз.',
  'grid.title': 'Сетка',
  'grid.visible': 'Показывать сетку',
  'grid.size': 'Размер клетки, px',
  'grid.offsetX': 'Сдвиг по горизонтали, px',
  'grid.offsetY': 'Сдвиг по вертикали, px',
  'grid.color': 'Цвет',
  'grid.opacity': 'Заметность',
  'grid.outline.hint':
    'Обведите одну клетку на карте, и сетка подстроится под неё. Для точности можно обвести квадрат из нескольких клеток и указать их число.',
  'grid.outline.cells': 'Клеток в стороне квадрата',
  'grid.saveFailed': 'Не удалось сохранить сетку. Проверьте место на диске.',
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
  'panel.tools': 'Tools',
  'panel.maps': 'Maps and grid',
  'grid.outline.onMap': 'Outline a cell on the map. Esc cancels',
  'table.back': 'Exit to menu',
  'table.empty.title': 'Drop a map here',
  'table.empty.hint': 'PNG or JPEG, up to 40,000 pixels per side',
  'tool.pan': 'Hand',
  'tool.cell': 'Outline a cell',
  'tool.fit': 'Show all',
  'maps.title': 'Maps',
  'maps.import': 'Add a map',
  'maps.size': '{width} × {height}',
  'maps.importing': 'Preparing the map: {percent}%',
  'maps.cancelImport': 'Cancel',
  'maps.delete': 'Delete the map “{name}”',
  'maps.deleteQuestion': 'Delete the map “{name}”?',
  'maps.deleteHint': 'Its grid settings will be lost. The original file on your computer stays.',
  'maps.deleteConfirm': 'Delete',
  'maps.deleteCancel': 'Cancel',
  'maps.deleteFailed': 'Could not delete the map. Try again.',
  'maps.listFailed': 'Could not read the list of maps. Restart the application.',
  'import.unsupported': 'This is not a PNG or JPEG. Save the map in one of these formats.',
  'import.tooLarge': 'The map is over 40,000 pixels per side. Shrink it and try again.',
  'import.unreadable': 'The file cannot be read: it may be damaged or only partly downloaded.',
  'import.diskFull': 'There is not enough disk space for the map.',
  'import.busy': 'Wait until the current map is finished.',
  'import.unknown': 'Could not add the map. Try again.',
  'grid.title': 'Grid',
  'grid.visible': 'Show the grid',
  'grid.size': 'Cell size, px',
  'grid.offsetX': 'Horizontal offset, px',
  'grid.offsetY': 'Vertical offset, px',
  'grid.color': 'Colour',
  'grid.opacity': 'Strength',
  'grid.outline.hint':
    'Outline one cell on the map and the grid will match it. For more accuracy, outline a square of several cells and enter their number.',
  'grid.outline.cells': 'Cells along the side of the square',
  'grid.saveFailed': 'Could not save the grid. Check the free disk space.',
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
