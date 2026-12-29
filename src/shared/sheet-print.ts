import { splitBold } from './bold-text';
import { formatBonus } from './format-bonus';
import { html, type Html } from './html';
import { translate, type Language, type MessageKey } from './locale';
import { ABILITIES, SKILLS } from './rules/abilities';
import {
  COINS,
  deriveStats,
  TEXT_SECTIONS,
  type CharacterSheet,
  type DerivedStats,
  type InfoField,
  type TextSection,
} from './rules/character';
import { SHEET_PRINT_STYLE } from './sheet-print-style';

interface PrintContext {
  readonly t: (key: MessageKey, params?: Readonly<Record<string, string>>) => string;
  readonly language: Language;
  readonly sheet: CharacterSheet;
  readonly stats: DerivedStats;
}

const NOTHING = html``;
const DEATH_SAVES = [1, 2, 3] as const;
const FACTS = [
  'background',
  'alignment',
  'playerName',
  'age',
  'height',
  'weight',
  'eyes',
  'skin',
  'hair',
] as const satisfies readonly InfoField[];
const DOTS = {
  0: html`<i class="dot"></i>`,
  1: html`<i class="dot on"></i>`,
  2: html`<i class="dot on ring"></i>`,
};

function renderTop({ t, sheet }: PrintContext, portrait: string | undefined): Html {
  const { class: className, subclass, race } = sheet.info;
  const summary = [
    subclass ? `${className} (${subclass})`.trim() : className,
    t('sheet.level', { level: String(sheet.level) }),
    race,
  ];
  const facts = FACTS.filter((field) => sheet.info[field]).map(
    (field) => html`<span>${t(`sheet.info.${field}`)}: ${sheet.info[field]}</span> `,
  );
  // Anything but embedded data would send the hidden window to the network or the disk.
  const picture = portrait?.startsWith('data:image/')
    ? html`<img src="${portrait}" alt="" />`
    : NOTHING;
  return html`<header class="top">
    ${picture}
    <div>
      <h1>${sheet.name || t('sheet.unnamed')}</h1>
      <p class="summary">${summary.filter(Boolean).join(' · ')}</p>
      <p class="facts">${facts}<span>${t('sheet.experience')}: ${sheet.experience}</span></p>
    </div>
  </header>`;
}

function renderNumbers({ t, sheet, stats }: PrintContext): Html {
  const { hitPoints, hitDice } = sheet;
  const temporary = hitPoints.temporary
    ? ` ${t('sheet.hitPoints.temporaryShort', { count: String(hitPoints.temporary) })}`
    : '';
  const numbers = [
    [t('sheet.armorClass'), String(stats.armorClass)],
    [t('sheet.hitPoints'), `${hitPoints.current} / ${hitPoints.max}${temporary}`],
    [`${t('sheet.hitDice')}, ${hitDice.die}`, `${hitDice.current} / ${hitDice.max}`],
    [t('sheet.initiative'), formatBonus(stats.initiative)],
    [t('sheet.speed'), t('sheet.speed.feet', { feet: String(sheet.speed) })],
    [t('sheet.passivePerception'), String(stats.passivePerception)],
    [t('sheet.proficiencyBonus'), formatBonus(sheet.proficiencyBonus)],
  ] as const;
  return html`<dl class="numbers">
    ${numbers.map(
      ([label, value]) =>
        html`<div>
          <dt>${label}</dt>
          <dd>${value}</dd>
        </div>`,
    )}
  </dl>`;
}

function renderScores({ t, language, sheet, stats }: PrintContext): Html {
  const abilities = ABILITIES.map(
    (ability) =>
      html`<tr>
        <td>${t(`sheet.ability.${ability}`)}</td>
        <td class="number">${sheet.abilities[ability]}</td>
        <td class="number">${formatBonus(stats.modifiers[ability])}</td>
        <td class="number">
          ${DOTS[sheet.saves.includes(ability) ? 1 : 0]} ${formatBonus(stats.saves[ability])}
        </td>
      </tr>`,
  );
  const skills = SKILLS.map((skill) => ({ skill, name: t(`sheet.skill.${skill}`) }))
    .sort((first, second) => first.name.localeCompare(second.name, language))
    .map(
      ({ skill, name }) =>
        html`<li>
          ${DOTS[sheet.skills[skill]]}<span>${name}</span><b>${formatBonus(stats.skills[skill])}</b>
        </li>`,
    );
  return html`<div class="scores">
    <section>
      <h2>${t('sheet.abilities')}</h2>
      <table>
        <thead>
          <tr>
            <th></th>
            <th class="number">${t('sheet.abilityScore')}</th>
            <th class="number">${t('sheet.abilityCheck')}</th>
            <th class="number">${t('sheet.save')}</th>
          </tr>
        </thead>
        <tbody>
          ${abilities}
        </tbody>
      </table>
    </section>
    <section>
      <h2>${t('sheet.skills')}</h2>
      <ul class="skills">
        ${skills}
      </ul>
      <p class="legend">${t('sheet.print.proficiency')}</p>
    </section>
  </div>`;
}

function renderState({ t, sheet }: PrintContext): Html {
  const saves = (outcome: 'successes' | 'failures'): Html =>
    html`<span
      >${t(`sheet.deathSaves.${outcome}`)}${DEATH_SAVES.map(
        (place) => DOTS[place <= sheet.deathSaves[outcome] ? 1 : 0],
      )}</span
    >`;
  const conditions = sheet.conditions.map((condition) => t(`sheet.condition.${condition}`));
  return html`<p class="line">
    <span>${t('sheet.inspiration')}${DOTS[sheet.inspiration ? 1 : 0]}</span>
    <span>${t('sheet.exhaustion')}: ${sheet.exhaustion}</span>
    <span>${t('sheet.deathSaves')}: ${saves('successes')} ${saves('failures')}</span>
    <span>${t('sheet.conditions')}: ${conditions.join(', ') || t('sheet.conditions.none')}</span>
  </p>`;
}

function renderWeapons({ t, sheet, stats }: PrintContext): Html {
  if (!sheet.weapons.length) return NOTHING;
  const rows = sheet.weapons.map(
    ({ name, damage, notes }, index) =>
      html`<tr>
        <td>${name}</td>
        <td class="number">${formatBonus(stats.attackBonuses[index] ?? 0)}</td>
        <td>${damage}</td>
        <td>${notes}</td>
      </tr>`,
  );
  return html`<section>
    <h2>${t('sheet.weapons')}</h2>
    <table class="weapons">
      <thead>
        <tr>
          <th>${t('sheet.weapon.name')}</th>
          <th class="number">${t('sheet.print.bonus')}</th>
          <th>${t('sheet.weapon.damage')}</th>
          <th>${t('sheet.weapon.notes')}</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  </section>`;
}

function renderResources({ t, sheet }: PrintContext): Html {
  if (!sheet.resources.length) return NOTHING;
  const items = sheet.resources.map(
    ({ name, current, max, reset }) =>
      html`<li>
        <span>${name} <small>${t(`sheet.resource.reset.${reset}`)}</small></span
        ><b>${current} / ${max}</b>
      </li>`,
  );
  return html`<section>
    <h2>${t('sheet.resources')}</h2>
    <ul class="skills resources">
      ${items}
    </ul>
  </section>`;
}

function renderSpellsAndCoins({ t, sheet, stats }: PrintContext): Html {
  const { spellAbility } = sheet;
  const spells =
    spellAbility === null
      ? NOTHING
      : html`<p class="line">
          <span>${t('sheet.spells')}: ${t(`sheet.ability.${spellAbility}`)}</span>
          <span>${t('sheet.spells.difficulty')}: <b>${stats.spellSaveDifficulty ?? ''}</b></span>
          <span>${t('sheet.spells.attack')}: <b>${formatBonus(stats.spellAttack ?? 0)}</b></span>
        </p>`;
  const coins = COINS.map(
    (coin) => html`<span>${t(`sheet.coin.${coin}`)}: <b>${sheet.coins[coin]}</b></span> `,
  );
  return html`${spells}
    <p class="line">${coins}</p>`;
}

function renderText({ t, sheet }: PrintContext, section: TextSection): Html {
  const lines = sheet.texts[section].split('\n');
  const paragraphs = lines.flatMap((line, index) => {
    if (!line.trim()) return [];
    const runs = splitBold(line);
    const isBold = runs.every(({ text, bold }) => bold || !text.trim());
    const afterGap = index > 0 && !lines[index - 1]?.trim();
    // Such a line is usually a heading in all but name, so it stays with the line below it.
    const isLead = (isBold || afterGap) && Boolean(lines[index + 1]?.trim());
    const classes = [isLead ? 'lead' : '', afterGap ? 'gap' : ''];
    const content = runs.map(({ text, bold }) => (bold ? html`<b>${text}</b>` : html`${text}`));
    return [html`<p class="${classes.join(' ').trim()}">${content}</p>`];
  });
  return paragraphs.length
    ? html`<h2>${t(`sheet.text.${section}`)}</h2>
        ${paragraphs}`
    : NOTHING;
}

/** A complete A4 document. `portraitDataUrl` must be a `data:image/…` address; others are ignored. */
export function renderSheetHtml(
  sheet: CharacterSheet,
  language: Language,
  portraitDataUrl: string | undefined,
): string {
  const context: PrintContext = {
    t: (key, params) => translate(language, key, params),
    language,
    sheet,
    stats: deriveStats(sheet),
  };
  const style: Html = { markup: SHEET_PRINT_STYLE };
  const page = html`<html lang="${language}">
    <head>
      <meta charset="UTF-8" />
      <meta
        http-equiv="Content-Security-Policy"
        content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"
      />
      <title>${sheet.name || context.t('sheet.unnamed')}</title>
      <style>
        ${style}
      </style>
    </head>
    <body>
      ${renderTop(context, portraitDataUrl)} ${renderNumbers(context)} ${renderScores(context)}
      ${renderState(context)} ${renderSpellsAndCoins(context)} ${renderWeapons(context)}
      ${renderResources(context)}
      <div class="texts">${TEXT_SECTIONS.map((section) => renderText(context, section))}</div>
    </body>
  </html>`;
  return `<!doctype html>\n${page.markup}`;
}
