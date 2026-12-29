import { ABILITIES, SKILLS, type Ability, type Skill } from './abilities';
import {
  CharacterSheetSchema,
  EMPTY_SHEET,
  type CharacterSheet,
  type InfoField,
  type Resource,
  type TextSection,
  type Weapon,
} from './character';
import { clamp } from '../geometry';

/** Places worth a look after an import; each has a message in the interface dictionary. */
export const IMPORT_NOTES = [
  'shieldWithUnarmoredDefense',
  'textTruncated',
  'fieldsUnclear',
] as const;
export type ImportNote = (typeof IMPORT_NOTES)[number];

export interface ImportedSheet {
  readonly sheet: CharacterSheet;
  readonly notes: readonly ImportNote[];
  /** Portrait on the Long Story Short site, if the file has one. */
  readonly portraitUrl: string | undefined;
}

export class SheetImportError extends Error {
  override readonly name = 'SheetImportError';
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/*
 * Long Story Short leaves fields stale, empty or missing, so nothing about the file is taken for
 * granted: each reader returns undefined for a value that makes no sense.
 */
const read = (source: unknown, ...path: readonly string[]): unknown =>
  path.reduce<unknown>((node, key) => (isRecord(node) ? node[key] : undefined), source);

const readText = (source: unknown, ...path: readonly string[]): string | undefined => {
  const found = read(source, ...path);
  return typeof found === 'string' || typeof found === 'number' ? String(found).trim() : undefined;
};

const readNumber = (source: unknown, ...path: readonly string[]): number | undefined => {
  const text = readText(source, ...path);
  const parsed = Number(text);
  return text && Number.isFinite(parsed) ? parsed : undefined;
};

const readList = (source: unknown, ...path: readonly string[]): readonly unknown[] => {
  const found = read(source, ...path);
  return Array.isArray(found) ? found : [];
};

const INFO_SOURCES: Readonly<Record<InfoField, readonly string[]>> = {
  playerName: ['info', 'playerName', 'value'],
  class: ['info', 'charClass', 'value'],
  subclass: ['info', 'charSubclass', 'value'],
  race: ['info', 'race', 'value'],
  background: ['info', 'background', 'value'],
  alignment: ['info', 'alignment', 'value'],
  age: ['subInfo', 'age', 'value'],
  height: ['subInfo', 'height', 'value'],
  weight: ['subInfo', 'weight', 'value'],
  eyes: ['subInfo', 'eyes', 'value'],
  skin: ['subInfo', 'skin', 'value'],
  hair: ['subInfo', 'hair', 'value'],
};

const SKILL_SOURCES: Partial<Record<Skill, string>> = {
  animalHandling: 'animal handling',
  sleightOfHand: 'sleight of hand',
};

/** Several sections of the file can land in one of ours; they are joined in this order. */
const TEXT_SOURCES: Readonly<Record<TextSection, readonly string[]>> = {
  traits: ['traits'],
  features: ['features'],
  feats: ['feats'],
  proficiencies: ['prof'],
  equipment: ['equipment'],
  attacks: ['attacks'],
  spells: ['spells'],
  allies: ['allies'],
  goals: ['quests'],
  background: ['background', 'personality', 'ideals', 'bonds', 'flaws'],
  appearance: ['appearance'],
  treasure: ['items'],
  notes: ['notes-1', 'notes-2', 'notes-3', 'notes-4', 'notes-5', 'notes-6'],
};

const BOLD_MARK = 'bold';

/** Turns the site's rich text into lines, keeping only bold. */
function flattenRichText(node: unknown): string {
  const type = readText(node, 'type');
  if (type === 'text') {
    const text = read(node, 'text');
    if (typeof text !== 'string') return '';
    const bold = readList(node, 'marks').some((mark) => readText(mark, 'type') === BOLD_MARK);
    const trimmed = text.trim();
    return bold && trimmed ? text.replace(trimmed, () => `**${trimmed}**`) : text;
  }
  if (type === 'hardBreak') return '\n';
  const isBlock = type === 'paragraph' || type === 'heading';
  const children = readList(node, 'content').map(flattenRichText);
  return isBlock ? `${children.join('')}\n` : children.join('');
}

function readRichText(data: unknown, key: string): string {
  const content = read(data, 'text', key, 'value', 'data');
  const text = typeof content === 'string' ? content : flattenRichText(content);
  const label = readText(data, 'text', key, 'customLabel');
  const body = text.trimEnd();
  return label && body.trim() ? `**${label}**\n${body}` : body;
}

const isAbility = (value: unknown): value is Ability =>
  ABILITIES.some((ability) => ability === value);

const readWeapon = (source: unknown, index: number): Weapon => {
  const ability = read(source, 'ability');
  return {
    id: readText(source, 'id') ?? `weapon-${index}`,
    name: readText(source, 'name', 'value') ?? '',
    ability: isAbility(ability) ? ability : 'str',
    proficient: read(source, 'isProf') === true,
    bonus: readNumber(source, 'modBonus', 'value') ?? 0,
    damage: readText(source, 'dmg', 'value') ?? '',
    notes: readText(source, 'notes', 'value') ?? '',
  };
};

const readResource = (source: unknown, index: number): Resource => {
  const max = readNumber(source, 'resolvedMax') ?? readNumber(source, 'max') ?? 0;
  const reset = read(source, 'isShortRest') === true ? 'short' : 'long';
  const hasReset = read(source, 'isShortRest') === true || read(source, 'isLongRest') === true;
  return {
    id: readText(source, 'id') ?? `resource-${index}`,
    name: readText(source, 'name') ?? '',
    current: readNumber(source, 'current') ?? 0,
    max,
    reset: hasReset ? reset : 'none',
  };
};

export const mapKeys = <TKey extends string, TValue>(
  keys: readonly TKey[],
  value: (key: TKey) => TValue,
): Record<TKey, TValue> =>
  // fromEntries() forgets the key type; every key of the list is present by construction.
  Object.fromEntries(keys.map((key) => [key, value(key)])) as Record<TKey, TValue>;

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new SheetImportError('The file is not valid JSON', { cause: error });
  }
};

const UNARMORED_DEFENSE_CLASSES = ['монах', 'monk'] as const;
export const LEVELS = { min: 1, max: 30 } as const;
export const SCORES = { min: 1, max: 50 } as const;
export const DEATH_SAVES = 3;
export const MAX_EXHAUSTION = 6;
export const PROFICIENCY_LEVELS = [0, 1, 2] as const;

export const whole = (
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
): number => clamp(Math.round(value ?? fallback), min, max);

/** Monks lose Unarmored Defense while they hold a shield, so the two together look like a mistake. */
export const shieldNotes = (className: string, shield: boolean): readonly ImportNote[] =>
  shield && UNARMORED_DEFENSE_CLASSES.some((name) => className.toLowerCase().includes(name))
    ? ['shieldWithUnarmoredDefense']
    : [];

/** Reads a character exported from Long Story Short as JSON. */
export function importLssJson(text: string): ImportedSheet {
  const file = parseJson(text);
  const packed = read(file, 'data');
  // The character itself is JSON inside a string of the outer JSON.
  const data = typeof packed === 'string' ? parseJson(packed) : packed;
  if (!isRecord(data) || !isRecord(data['stats'])) {
    throw new SheetImportError('The file is not a Long Story Short character');
  }

  const spellAbility = read(data, 'spellsInfo', 'base', 'code');
  const resources = read(data, 'resources');
  const hitDieCount = readNumber(data, 'info', 'level', 'value');
  const level = whole(hitDieCount, 1, LEVELS.min, LEVELS.max);
  const shield = read(data, 'vitality', 'shield', 'value') === true;

  const sheet: CharacterSheet = {
    ...EMPTY_SHEET,
    name: readText(data, 'name', 'value') ?? '',
    info: { ...EMPTY_SHEET.info, ...readInfo(data) },
    level,
    experience: readNumber(data, 'info', 'experience', 'value') ?? 0,
    // The file also stores modifiers, but they are often stale, so only scores are read.
    abilities: mapKeys(ABILITIES, (ability) =>
      whole(
        readNumber(data, 'stats', ability, 'score'),
        EMPTY_SHEET.abilities[ability],
        SCORES.min,
        SCORES.max,
      ),
    ),
    proficiencyBonus: whole(
      readNumber(data, 'proficiency'),
      EMPTY_SHEET.proficiencyBonus,
      0,
      SCORES.max,
    ),
    saves: ABILITIES.filter((ability) => read(data, 'saves', ability, 'isProf') === true),
    skills: mapKeys(SKILLS, (skill) => {
      const stored = readNumber(data, 'skills', SKILL_SOURCES[skill] ?? skill, 'isProf');
      return PROFICIENCY_LEVELS.find((known) => known === stored) ?? 0;
    }),
    armor: readNumber(data, 'vitality', 'ac', 'value') ?? EMPTY_SHEET.armor,
    shield,
    speed: readNumber(data, 'vitality', 'speed', 'value') ?? EMPTY_SHEET.speed,
    initiative: readNumber(data, 'vitality', 'initiative', 'value') ?? null,
    hitPoints: {
      current: readNumber(data, 'vitality', 'hp-current', 'value') ?? 0,
      max: readNumber(data, 'vitality', 'hp-max', 'value') ?? 0,
      temporary: readNumber(data, 'vitality', 'hp-temp', 'value') ?? 0,
    },
    hitDice: {
      die: readText(data, 'vitality', 'hit-die', 'value') ?? EMPTY_SHEET.hitDice.die,
      current: readNumber(data, 'vitality', 'hp-dice-current', 'value') ?? level,
      max: level,
    },
    deathSaves: {
      successes: whole(readNumber(data, 'vitality', 'deathSuccesses'), 0, 0, DEATH_SAVES),
      failures: whole(readNumber(data, 'vitality', 'deathFails'), 0, 0, DEATH_SAVES),
    },
    inspiration: read(data, 'inspiration') === true,
    exhaustion: whole(readNumber(data, 'exhaustion'), 0, 0, MAX_EXHAUSTION),
    weapons: readList(data, 'weaponsList').map(readWeapon),
    resources: isRecord(resources) ? Object.values(resources).map(readResource) : [],
    spellAbility: isAbility(spellAbility) ? spellAbility : null,
    coins: mapKeys(
      ['cp', 'sp', 'ep', 'gp', 'pp'],
      (coin) => readNumber(data, 'coins', coin, 'value') ?? 0,
    ),
    texts: mapKeys(
      // Object.keys() widens to string[]; TEXT_SOURCES is total over TextSection.
      Object.keys(TEXT_SOURCES) as readonly TextSection[],
      (section) =>
        TEXT_SOURCES[section]
          .map((key) => readRichText(data, key))
          .filter((part) => part.trim())
          .join('\n\n'),
    ),
  };
  return {
    sheet: CharacterSheetSchema.parse(sheet),
    notes: shieldNotes(sheet.info.class, shield),
    portraitUrl: readText(data, 'avatar', 'webp') ?? readText(data, 'avatar', 'jpeg'),
  };
}

function readInfo(data: unknown): Partial<Record<InfoField, string>> {
  return mapKeys(
    // Object.keys() widens to string[]; INFO_SOURCES is total over InfoField.
    Object.keys(INFO_SOURCES) as readonly InfoField[],
    (field) => readText(data, ...INFO_SOURCES[field]) ?? '',
  );
}
