import {
  ABILITIES,
  abilityModifier,
  SKILL_ABILITIES,
  SKILLS,
  type Ability,
  type Skill,
} from './abilities';
import {
  CharacterSheetSchema,
  COINS,
  EMPTY_SHEET,
  SHIELD_BONUS,
  TEXT_SECTIONS,
  type CharacterSheet,
} from './character';
import {
  DEATH_SAVES,
  LEVELS,
  mapKeys,
  MAX_EXHAUSTION,
  PROFICIENCY_LEVELS,
  SCORES,
  SheetImportError,
  shieldNotes,
  whole,
  type ImportedSheet,
  type ImportNote,
} from './import-lss';
import { findPanel, readSections } from './import-lss-pdf-sections';
import { ABILITY_TITLES, abilityByName, readWeapons, toNumber } from './import-lss-pdf-tables';
import {
  findLabel,
  isBlank,
  marksNear,
  rightOf,
  valueAbove,
  valueBelow,
  type FieldValue,
  type PdfPageText,
  type PdfTextItem,
} from './pdf-page';

const SAVE_LABEL = 'Спасбросок';
/** Long names are printed on two lines, and the first is enough to tell them apart. */
const SKILL_LABELS: Readonly<Record<Skill, string>> = {
  acrobatics: 'Акробатика',
  animalHandling: 'Уход за',
  arcana: 'Магия',
  athletics: 'Атлетика',
  deception: 'Обман',
  history: 'История',
  insight: 'Проницательность',
  intimidation: 'Запугивание',
  investigation: 'Анализ',
  medicine: 'Медицина',
  nature: 'Природа',
  perception: 'Восприятие',
  performance: 'Выступление',
  persuasion: 'Убеждение',
  religion: 'Религия',
  sleightOfHand: 'Ловкость рук',
  stealth: 'Скрытность',
  survival: 'Выживание',
};

const COIN_LABELS = { cp: 'ММ', sp: 'СМ', ep: 'ЭМ', gp: 'ЗМ', pp: 'ПМ' } as const;

/** Collects doubts while the fields are read. */
class Doubts {
  readonly #notes = new Set<ImportNote>();

  add(note: ImportNote, condition: boolean): void {
    if (condition) this.#notes.add(note);
  }

  /** The value, or the fallback together with a note that the field was not understood. */
  expect<TValue>(value: TValue | undefined, fallback: TValue): TValue {
    this.add('fieldsUnclear', value === undefined);
    return value ?? fallback;
  }

  text({ text, full }: FieldValue): string {
    this.add('textTruncated', full);
    return text;
  }

  list(): readonly ImportNote[] {
    return [...this.#notes];
  }
}

const NUMBER_REACH = 12;
const ROW_SLACK = 4;

/** The bonus printed to the left of a skill or saving throw. */
function bonusOf(items: readonly PdfTextItem[], label: string): number | undefined {
  const name = findLabel(items, [label]);
  const bonus = items.find(
    (item) =>
      name &&
      !isBlank(item) &&
      Math.abs(item.y - name.y) < ROW_SLACK &&
      item.x < name.x &&
      name.x - rightOf(item) < NUMBER_REACH,
  );
  return bonus && toNumber(bonus.text);
}

interface AbilityBlock {
  readonly score: number;
  readonly save: number | undefined;
  readonly items: readonly PdfTextItem[];
}

function readAbility(page: PdfPageText, ability: Ability, doubts: Doubts): AbilityBlock {
  const items = findPanel(page, ABILITY_TITLES[ability])?.items ?? [];
  const printed = toNumber(valueAbove(items, findLabel(items, ['ЗНАЧЕНИЕ'])).text);
  const score = doubts.expect(printed, EMPTY_SHEET.abilities[ability]);
  return {
    score: whole(score, score, SCORES.min, SCORES.max),
    save: bonusOf(items, SAVE_LABEL),
    items,
  };
}

/** Printed total minus the ability modifier is zero, one or two proficiency bonuses. */
const proficiencyLevel = (
  bonus: number | undefined,
  modifier: number,
  proficiencyBonus: number,
): 0 | 1 | 2 | undefined =>
  bonus === undefined
    ? undefined
    : PROFICIENCY_LEVELS.find((level) => level * proficiencyBonus === bonus - modifier);

/** "14 / 14", or nothing when the player left it empty. */
const readHitDice = (text: string, level: number): { current: number; max: number } => {
  const [current = '', max = ''] = text.split('/');
  return { current: toNumber(current) ?? level, max: toNumber(max) ?? level };
};

const SAME_ROW = 3;

type Vitality = Pick<
  CharacterSheet,
  | 'armor'
  | 'shield'
  | 'speed'
  | 'hitPoints'
  | 'hitDice'
  | 'deathSaves'
  | 'inspiration'
  | 'exhaustion'
>;

function readVitality(page: PdfPageText, level: number, doubts: Doubts): Vitality {
  const { items, marks } = page;
  const label = (...names: readonly string[]): PdfTextItem | undefined => findLabel(items, names);
  const numberAbove = (item: PdfTextItem | undefined): number =>
    toNumber(valueAbove(items, item).text) ?? 0;

  const max = label('МАКСИМУМ');
  const die = label('КОСТЬ');
  // Both hit points and hit dice have a field called "current".
  const isHitPoints = ({ y }: PdfTextItem): boolean =>
    max !== undefined && Math.abs(y - max.y) < SAME_ROW;
  const currentHitPoints = findLabel(items, ['ТЕКУЩИЕ'], isHitPoints);
  const currentHitDice = findLabel(items, ['ТЕКУЩИЕ'], (item) => !isHitPoints(item));

  const [shieldMark] = marksNear(marks, label('ЩИТ'), 'below');
  const shield = doubts.expect(shieldMark?.checked, false);
  const total = toNumber(valueBelow(items, label('ЗАЩИТЫ')).text);
  const checked = (name: string, side: 'above' | 'below', limit: number): number =>
    Math.min(marksNear(marks, label(name), side).filter((mark) => mark.checked).length, limit);
  return {
    armor: doubts.expect(total, EMPTY_SHEET.armor) - (shield && total ? SHIELD_BONUS : 0),
    shield,
    speed: doubts.expect(toNumber(valueBelow(items, label('СКОРОСТЬ')).text), EMPTY_SHEET.speed),
    hitPoints: {
      current: numberAbove(currentHitPoints),
      max: numberAbove(max),
      temporary: numberAbove(label('ВРЕМЕННЫЕ')),
    },
    hitDice: {
      die: valueAbove(items, die).text || EMPTY_SHEET.hitDice.die,
      ...readHitDice(valueAbove(items, currentHitDice).text, level),
    },
    deathSaves: {
      successes: checked('УСПЕХИ', 'above', DEATH_SAVES),
      failures: checked('ПРОВАЛЫ', 'above', DEATH_SAVES),
    },
    inspiration: checked('ВДОХНОВЕНИЕ', 'below', 1) > 0,
    exhaustion: checked('ИСТОЩЕНИЕ', 'below', MAX_EXHAUSTION),
  };
}

/** Reads the text of a character sheet that Long Story Short made as a PDF in Russian. */
export function importLssPdf(pages: readonly PdfPageText[]): ImportedSheet {
  const front = pages.find(({ items }) => findLabel(items, ['ИМЯ ПЕРСОНАЖА']));
  if (!front || !ABILITIES.every((ability) => findPanel(front, ABILITY_TITLES[ability]))) {
    throw new SheetImportError('The PDF is not a Long Story Short character');
  }
  const magic = pages.find(({ items }) => findLabel(items, ['ХАРАКТЕРИСТИКА']));

  const doubts = new Doubts();
  // "КЛАСС" is also the first line of "КЛАСС ЗАЩИТЫ", which is printed higher than these fields.
  const nameLabel = findLabel(front.items, ['ИМЯ ПЕРСОНАЖА']);
  const classLabel = findLabel(front.items, ['КЛАСС'], ({ y }) => y > (nameLabel?.y ?? 0));
  const field = (page: PdfPageText | undefined, ...labels: readonly string[]): string =>
    page ? doubts.text(valueAbove(page.items, findLabel(page.items, labels))) : '';
  const numberBelow = (page: PdfPageText | undefined, label: string): number | undefined =>
    page && toNumber(valueBelow(page.items, findLabel(page.items, [label])).text);

  const level = whole(toNumber(field(front, 'УРОВЕНЬ')), 1, LEVELS.min, LEVELS.max);
  const blocks = mapKeys(ABILITIES, (ability) => readAbility(front, ability, doubts));
  const modifiers = mapKeys(ABILITIES, (ability) => abilityModifier(blocks[ability].score));
  const proficiencyBonus = whole(
    doubts.expect(numberBelow(front, 'БОНУС ВЛАДЕНИЯ'), EMPTY_SHEET.proficiencyBonus),
    0,
    0,
    SCORES.max,
  );
  const initiative = numberBelow(front, 'ИНИЦИАТИВА');
  const spellAbilityName = field(magic, 'ХАРАКТЕРИСТИКА');
  const spellAbility = abilityByName(spellAbilityName) ?? null;
  doubts.add('fieldsUnclear', spellAbilityName !== '' && spellAbility === null);

  const table = findPanel(front, 'ОРУЖИЕ И БОЕВЫЕ ЗАГОВОРЫ');
  const arsenal = table
    ? readWeapons(table.items, table.frame, { modifiers, proficiencyBonus, spellAbility })
    : { weapons: [], full: false, unclear: true };
  const sections = readSections(pages);
  doubts.add('textTruncated', arsenal.full || sections.truncated);
  doubts.add('fieldsUnclear', arsenal.unclear || sections.unclear);

  const className = doubts.text(valueAbove(front.items, classLabel));
  const vitality = readVitality(front, level, doubts);
  const alignmentLabel = magic && findLabel(magic.items, ['МИРОВОЗЗРЕНИЕ']);
  const sheet: CharacterSheet = {
    ...EMPTY_SHEET,
    ...vitality,
    name: field(front, 'ИМЯ ПЕРСОНАЖА'),
    info: {
      ...EMPTY_SHEET.info,
      class: className,
      subclass: field(front, 'ПОДКЛАСС'),
      race: field(front, 'ВИД', 'РАСА'),
      background: field(front, 'ПРЕДЫСТОРИЯ'),
      alignment: magic ? doubts.text(valueBelow(magic.items, alignmentLabel)) : '',
    },
    level,
    experience: toNumber(field(front, 'ОПЫТ')) ?? 0,
    abilities: mapKeys(ABILITIES, (ability) => blocks[ability].score),
    proficiencyBonus,
    saves: ABILITIES.filter((ability) => {
      const found = proficiencyLevel(blocks[ability].save, modifiers[ability], proficiencyBonus);
      return doubts.expect(found, 0) > 0;
    }),
    skills: mapKeys(SKILLS, (skill) => {
      const ability = SKILL_ABILITIES[skill];
      const bonus = bonusOf(blocks[ability].items, SKILL_LABELS[skill]);
      return doubts.expect(proficiencyLevel(bonus, modifiers[ability], proficiencyBonus), 0);
    }),
    initiative: initiative === undefined || initiative === modifiers.dex ? null : initiative,
    weapons: [...arsenal.weapons],
    resources: [...sections.resources],
    spellAbility,
    coins: mapKeys(COINS, (coin) => numberBelow(magic, COIN_LABELS[coin]) ?? 0),
    texts: mapKeys(TEXT_SECTIONS, (section) => sections.texts.get(section) ?? ''),
  };
  const checked = CharacterSheetSchema.safeParse(sheet);
  if (!checked.success) {
    throw new SheetImportError('The PDF has values out of range', { cause: checked.error });
  }
  return {
    sheet: checked.data,
    notes: [...shieldNotes(className, vitality.shield), ...doubts.list()],
    portraitUrl: undefined,
  };
}
