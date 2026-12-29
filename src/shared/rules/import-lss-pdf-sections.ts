import type { Resource, TextSection } from './character';
import { readResources } from './import-lss-pdf-tables';
import {
  bottomOf,
  findLabel,
  itemsInside,
  lineText,
  rightOf,
  toLines,
  type PdfPageText,
  type PdfRect,
  type PdfTextItem,
} from './pdf-page';
import { flowText, type TextColumn } from './pdf-text';

interface SectionLayout {
  readonly title: string;
  readonly section: TextSection;
  readonly columns?: 1 | 2;
  /** Label inside the panel that the text starts below. */
  readonly after?: string;
  /** Label inside the panel that the text ends above. */
  readonly until?: string;
}

/** Text panels that are printed on one page together. */
const PAGE_SECTIONS: readonly (readonly SectionLayout[])[] = [
  [
    { title: 'УМЕНИЯ И СПОСОБНОСТИ', section: 'traits', columns: 2 },
    { title: 'АТАКИ И ЗАКЛИНАНИЯ', section: 'attacks' },
    { title: 'ЧЕРТЫ', section: 'feats' },
    {
      title: 'ВЛАДЕНИЕ СНАРЯЖЕНИЕМ И УМЕНИЯ',
      section: 'proficiencies',
      after: 'ВЛАДЕНИЕ ИНСТРУМЕНТАМИ И ЯЗЫКАМИ',
    },
  ],
  [
    { title: 'СОЮЗНИКИ И ОРГАНИЗАЦИИ', section: 'allies' },
    { title: 'ЦЕЛИ И ЗАДАЧИ', section: 'goals' },
    { title: 'ДОПОЛНИТЕЛЬНЫЕ СПОСОБНОСТИ И УМЕНИЯ', section: 'features' },
    { title: 'СОКРОВИЩА', section: 'treasure' },
  ],
  [
    { title: 'ЗАКЛИНАНИЯ', section: 'spells' },
    { title: 'ВНЕШНОСТЬ', section: 'appearance' },
    {
      title: 'ПРЕДЫСТОРИЯ И ЛИЧНЫЕ КАЧЕСТВА',
      section: 'background',
      until: 'МИРОВОЗЗРЕНИЕ',
    },
    {
      title: 'СНАРЯЖЕНИЕ',
      section: 'equipment',
      until: 'НАСТРОЙКА НА МАГИЧЕСКИЕ ПРЕДМЕТЫ',
    },
  ],
];
const NOTES_TITLE = 'ЗАМЕТКИ';

/** Panels with fields rather than text; anything else on a page has a title the player chose. */
const FIELD_TITLES: readonly string[] = [
  'БОНУС ВЛАДЕНИЯ',
  'СИЛА',
  'ЛОВКОСТЬ',
  'ТЕЛОСЛОЖЕНИЕ',
  'ИНТЕЛЛЕКТ',
  'МУДРОСТЬ',
  'ХАРИЗМА',
  'ИСТОЩЕНИЕ',
  'ИНИЦИАТИВА',
  'СКОРОСТЬ',
  'П. ВОСПРИЯТИЕ',
  'СОСТОЯНИЯ',
  'ОРУЖИЕ И БОЕВЫЕ ЗАГОВОРЫ',
  'ПОРТРЕТ',
  'РАЗМЕР',
  'ГРУЗОПОДЪЁМНОСТЬ',
  'ПРЫЖОК В.',
  'ПРЫЖОК Д.',
  'ЯЧЕЙКИ ЗАКЛИНАНИЙ',
  'МОНЕТЫ',
];

interface Panel {
  readonly frame: PdfRect;
  readonly title: string;
  /** Baseline of the title. */
  readonly top: number;
  readonly items: readonly PdfTextItem[];
}

interface FoundSection {
  readonly panel: Panel;
  readonly layout: Pick<SectionLayout, 'section' | 'columns' | 'after' | 'until'>;
  /** Heading for the text when the player has renamed the panel. */
  readonly label: string | undefined;
  /** Renamed, and there is no telling which section it was. */
  readonly misplaced: boolean;
}

export interface SectionTexts {
  readonly texts: ReadonlyMap<TextSection, string>;
  readonly resources: readonly Resource[];
  readonly truncated: boolean;
  readonly unclear: boolean;
}

/** A title is centred at the very top of its frame; field panels without one start lower. */
const TITLE_REACH = 16;
/** Smaller frames hold single values. */
const TEXT_PANEL = { width: 90, height: 60 } as const;
const PADDING = 4.5;
/** Labels of the panels that begin with a value, not a title. */
const VALUE_PANEL_LABELS = ['ИМЯ ПЕРСОНАЖА', 'ХИТЫ', 'ХАРАКТЕРИСТИКА'] as const;

function readPanels(page: PdfPageText): readonly Panel[] {
  return page.frames.flatMap((frame) => {
    const items = itemsInside(page, frame);
    const [first] = toLines(items);
    if (!first || first.y - frame.y > TITLE_REACH) return [];
    return [{ frame, title: lineText(first), top: first.y, items }];
  });
}

export const findPanel = (
  page: PdfPageText,
  title: string,
): Pick<Panel, 'frame' | 'items'> | undefined =>
  readPanels(page).find((panel) => panel.title === title);

/** The sheet prints titles in capitals, so the original case of a name is lost. */
const toSentenceCase = (title: string): string =>
  `${title.slice(0, 1).toUpperCase()}${title.slice(1).toLowerCase()}`;

/** The only label that a renamed panel can stand for is the one missing from the page. */
function findSections(page: PdfPageText): readonly FoundSection[] {
  const panels = readPanels(page).filter(({ title, frame, items }) => {
    const isLarge = frame.width >= TEXT_PANEL.width && frame.height >= TEXT_PANEL.height;
    return isLarge && !FIELD_TITLES.includes(title) && !findLabel(items, VALUE_PANEL_LABELS);
  });
  const has = (title: string): boolean => panels.some((panel) => panel.title === title);
  const expected = PAGE_SECTIONS.find((layouts) => layouts.some(({ title }) => has(title))) ?? [];
  const missing = expected.filter(({ title }) => !has(title));
  const isKnown = (title: string): boolean => expected.some((layout) => layout.title === title);
  const renamed = panels.filter(({ title }) => title !== NOTES_TITLE && !isKnown(title));
  const [replaced] = missing.length === 1 && renamed.length === 1 ? missing : [];

  return panels.map((panel) => {
    const layout = expected.find(({ title }) => title === panel.title);
    if (layout) return { panel, layout, label: undefined, misplaced: false };
    const isNotes = panel.title === NOTES_TITLE;
    return {
      panel,
      layout: (isNotes ? undefined : replaced) ?? { section: 'notes' },
      label: isNotes ? undefined : toSentenceCase(panel.title),
      misplaced: !isNotes && !replaced && expected.length > 0,
    };
  });
}

function toColumns(frame: PdfRect, count: 1 | 2): readonly TextColumn[] {
  const [left, right] = [frame.x, rightOf(frame)];
  if (count === 1) return [{ left, right: right - PADDING }];
  const middle = (left + right) / 2;
  return [
    { left, right: middle - PADDING },
    { left: middle, right: right - PADDING },
  ];
}

interface ReadSection {
  readonly section: TextSection;
  readonly text: string;
  readonly full: boolean;
  readonly unclear: boolean;
  readonly resources: readonly Resource[];
}

function readSection(page: PdfPageText, found: FoundSection): ReadSection {
  const { panel, layout, label, misplaced } = found;
  const { frame, items, top } = panel;
  const start = layout.after ? (findLabel(items, [layout.after])?.y ?? top) : top;
  const end = layout.until ? findLabel(items, [layout.until]) : undefined;
  const body = items.filter(({ y }) => y > start && (!end || y < end.y - 1));
  const { resources, rest, unclear } = readResources(body, frame, page.icons);
  const bottom = end ? end.y - end.height : bottomOf(frame);
  const { text, full } = flowText(rest, toColumns(frame, layout.columns ?? 1), bottom);
  return {
    section: layout.section,
    text: label && text ? `**${label}**\n${text}` : text,
    full,
    resources,
    unclear: unclear || misplaced,
  };
}

export function readSections(pages: readonly PdfPageText[]): SectionTexts {
  const found = pages.flatMap((page) =>
    findSections(page)
      .toSorted((a, b) => a.panel.frame.x - b.panel.frame.x || a.panel.frame.y - b.panel.frame.y)
      .map((section) => readSection(page, section)),
  );
  const texts = new Map<TextSection, string>();
  for (const { section, text } of found) {
    const before = texts.get(section);
    if (text) texts.set(section, before ? `${before}\n\n${text}` : text);
  }
  return {
    texts,
    resources: found
      .flatMap(({ resources }) => resources)
      .map((resource, index) => ({ ...resource, id: `resource-${index}` })),
    truncated: found.some(({ full }) => full),
    unclear: found.some(({ unclear }) => unclear),
  };
}
