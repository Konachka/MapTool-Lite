import { ABILITIES, type Ability } from './abilities';
import type { Resource, Weapon } from './character';
import {
  bottomOf,
  findLabel,
  isBlank,
  lineText,
  rightOf,
  toLines,
  type PdfIcon,
  type PdfRect,
  type PdfTextItem,
} from './pdf-page';

// One space of any kind: "140 000" and "30\u00a0фт." match, "65" does not.
// https://regex101.com/?flavor=javascript&regex=%5Cs&flags=gu&testString=140%20000%0A30%C2%A0%D1%84%D1%82.%0A65
const SPACE = /\s/gu;

/** Leading whole number: "+5", "−1", "140 000" and "30 фт." all count. */
export function toNumber(text: string): number | undefined {
  const parsed = Number.parseInt(text.replace(SPACE, '').replaceAll('−', '-'), 10);
  return Number.isNaN(parsed) ? undefined : parsed;
}

export interface AttackRules {
  readonly modifiers: Readonly<Record<Ability, number>>;
  readonly proficiencyBonus: number;
  readonly spellAbility: Ability | null;
}

type AttackSource = Pick<Weapon, 'ability' | 'proficient' | 'bonus'>;

/**
 * The sheet prints only the total, so this picks the explanation with the smallest extra bonus.
 * Weapons use Strength or Dexterity, and cantrips use the spell ability; equal ones go in that
 * order, which only matters once the scores change. Whatever is left becomes the bonus, so the
 * total always matches the printed one.
 */
export function explainAttack(total: number, rules: AttackRules): AttackSource {
  const { modifiers, proficiencyBonus, spellAbility } = rules;
  const abilities = [...new Set<Ability>(['str', 'dex', ...(spellAbility ? [spellAbility] : [])])];
  const explain = (proficient: boolean): readonly AttackSource[] =>
    abilities
      .map((ability) => ({
        ability,
        proficient,
        bonus: total - modifiers[ability] - (proficient ? proficiencyBonus : 0),
      }))
      .filter(({ bonus }) => bonus >= 0)
      .sort((a, b) => a.bonus - b.bonus);
  const [best] = [...explain(true), ...explain(false)];
  if (best) return best;
  // A penalty: the least one is with the weakest ability and without proficiency.
  const [weakest = 'str'] = abilities.toSorted((a, b) => modifiers[a] - modifiers[b]);
  return { ability: weakest, proficient: false, bonus: total - modifiers[weakest] };
}

export interface WeaponTable {
  readonly weapons: readonly Weapon[];
  /** The table or a note in it has no free lines left. */
  readonly full: boolean;
  readonly unclear: boolean;
}

/** Lines of one row are closer than this, in font sizes; lines of different rows are not. */
const ROW_GAP = 1.35;
/** Height of a row in font sizes. */
const ROW_HEIGHT = 2.75;
const NOTE_LINES = 2;
/** Magic weapons add up to three; much more means that the attack was not understood. */
const LIKELY_BONUS = 5;
const COLUMN_SLACK = 2;

const joinLines = (items: readonly PdfTextItem[]): string => toLines(items).map(lineText).join(' ');

function splitRows(items: readonly PdfTextItem[]): readonly (readonly PdfTextItem[])[] {
  const rows: PdfTextItem[][] = [];
  for (const item of items.toSorted((a, b) => a.y - b.y)) {
    const previous = rows.at(-1)?.at(-1);
    if (previous && item.y - previous.y < item.height * ROW_GAP) rows.at(-1)?.push(item);
    else rows.push([item]);
  }
  return rows;
}

export function readWeapons(
  items: readonly PdfTextItem[],
  frame: PdfRect,
  rules: AttackRules,
): WeaponTable {
  const name = findLabel(items, ['Название']);
  const bonus = findLabel(items, ['Бонус /', 'Бонус']);
  const damage = findLabel(items, ['Урон / Вид', 'Урон']);
  const notes = findLabel(items, ['Заметки']);
  if (!name || !bonus || !damage || !notes) return { weapons: [], full: false, unclear: true };

  const headerBottom = findLabel(items, ['Сложность'])?.y ?? name.y;
  const between = (
    row: readonly PdfTextItem[],
    { x }: PdfTextItem,
    end?: PdfTextItem,
  ): readonly PdfTextItem[] =>
    row.filter(
      (item) => item.x >= x - COLUMN_SLACK && item.x < (end?.x ?? rightOf(frame)) - COLUMN_SLACK,
    );
  const rows = splitRows(items.filter((item) => !isBlank(item) && item.y > headerBottom + 1));
  const read = rows.map((row, index) => {
    const total = toNumber(joinLines(between(row, bonus, damage)));
    const noteItems = between(row, notes);
    const source: AttackSource =
      total === undefined
        ? { ability: 'str', proficient: false, bonus: 0 }
        : explainAttack(total, rules);
    return {
      weapon: {
        id: `weapon-${index}`,
        name: joinLines(between(row, name, bonus)),
        ...source,
        damage: joinLines(between(row, damage, notes)),
        notes: joinLines(noteItems),
      },
      full: toLines(noteItems).length >= NOTE_LINES,
      unclear: total === undefined || Math.abs(source.bonus) > LIKELY_BONUS,
    };
  });
  const last = rows.at(-1)?.at(-1);
  return {
    weapons: read.map(({ weapon }) => weapon),
    full:
      read.some(({ full }) => full) ||
      (last !== undefined && bottomOf(frame) - last.y < last.height * ROW_HEIGHT),
    unclear: read.some(({ unclear }) => unclear),
  };
}

const SLASH = '/';
/** The slash between the two amounts is drawn twice as large as the text around it. */
const LARGE_SLASH = 12;
/** Outline length of the sun, the sign of a short rest. The other signs were not seen yet. */
const SHORT_REST_OUTLINE = 192;

export interface ResourceList {
  readonly resources: readonly Resource[];
  /** The text of the panel without the resources. */
  readonly rest: readonly PdfTextItem[];
  readonly unclear: boolean;
}

/** Resources stand in the middle of text as rows of "name, current / maximum, sign of the rest". */
export function readResources(
  items: readonly PdfTextItem[],
  frame: PdfRect,
  icons: readonly PdfIcon[],
): ResourceList {
  const rows = items
    .filter(({ text, height }) => text.trim() === SLASH && height > LARGE_SLASH)
    .map((slash) => {
      const inRow = ({ y }: { readonly y: number }): boolean =>
        y > slash.y - slash.height && y <= slash.y + 1;
      const row = items.filter((item) => item !== slash && inRow(item));
      const amount = (near: (item: PdfTextItem) => number): PdfTextItem | undefined =>
        row.find(
          (item) =>
            near(item) >= 0 && near(item) < slash.height && toNumber(item.text) !== undefined,
        );
      const current = amount((item) => slash.x - rightOf(item));
      const max = amount((item) => item.x - rightOf(slash));
      const icon = icons.find(
        ({ x, y, height }) => inRow({ y: y + height / 2 }) && x > slash.x && x < rightOf(frame),
      );
      const name = row.filter((item) => item !== current && item.x < slash.x);
      return { slash, row, current, max, icon, name };
    });
  const used = new Set(rows.flatMap(({ slash, row }) => [slash, ...row]));
  return {
    resources: rows.map(({ current, max, icon, name }, index) => ({
      id: `resource-${index}`,
      name: joinLines(name),
      current: toNumber(current?.text ?? '') ?? 0,
      max: toNumber(max?.text ?? '') ?? 0,
      reset: icon?.outlineLength === SHORT_REST_OUTLINE ? 'short' : 'none',
    })),
    rest: items.filter((item) => !used.has(item)),
    unclear: rows.some(({ icon }) => icon && icon.outlineLength !== SHORT_REST_OUTLINE),
  };
}

export const ABILITY_TITLES: Readonly<Record<Ability, string>> = {
  str: 'СИЛА',
  dex: 'ЛОВКОСТЬ',
  con: 'ТЕЛОСЛОЖЕНИЕ',
  int: 'ИНТЕЛЛЕКТ',
  wis: 'МУДРОСТЬ',
  cha: 'ХАРИЗМА',
};

export const abilityByName = (name: string): Ability | undefined =>
  ABILITIES.find((ability) => ABILITY_TITLES[ability] === name.trim().toUpperCase());
