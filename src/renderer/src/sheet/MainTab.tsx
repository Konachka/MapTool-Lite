import type { ReactElement } from 'react';
import { ABILITIES, SKILL_ABILITIES, SKILLS } from '@shared/rules/abilities';
import { DetailsPanel } from './DetailsPanel';
import { NumberField } from './fields';
import { ProficiencyButton, type Proficiency } from './ProficiencyButton';
import { RollButton } from './RollButton';
import type { SheetPartProps } from './sheet-context';
import { StatePanel } from './StatePanel';

const SCORES = { min: 1, max: 50 } as const;
const NEXT_PROFICIENCY: Readonly<Record<Proficiency, Proficiency>> = { 0: 1, 1: 2, 2: 0 };

function AbilitiesPanel({
  t,
  sheet,
  stats,
  readOnly,
  update,
  rollCheck,
}: SheetPartProps): ReactElement {
  return (
    <section className="sheet-section">
      <h3>{t('sheet.abilities')}</h3>
      <ul className="sheet-abilities">
        {ABILITIES.map((ability) => {
          const name = t(`sheet.ability.${ability}`);
          const save = t('sheet.roll.save', { name });
          return (
            <li key={ability}>
              <NumberField
                compact
                label={t('sheet.ability.score', { name })}
                value={sheet.abilities[ability]}
                {...SCORES}
                readOnly={readOnly}
                onChange={(score) => {
                  update(({ abilities }) => ({ abilities: { ...abilities, [ability]: score } }));
                }}
              />
              <RollButton
                t={t}
                rollCheck={rollCheck}
                label={t('sheet.roll.check', { name })}
                bonus={stats.modifiers[ability]}
              >
                <span>{name}</span>
              </RollButton>
              <ProficiencyButton
                t={t}
                name={save}
                value={sheet.saves.includes(ability) ? 1 : 0}
                readOnly={readOnly}
                onCycle={() => {
                  update(({ saves }) => ({
                    saves: saves.includes(ability)
                      ? saves.filter((other) => other !== ability)
                      : [...saves, ability],
                  }));
                }}
              />
              <RollButton t={t} rollCheck={rollCheck} label={save} bonus={stats.saves[ability]}>
                <span>{t('sheet.save')}</span>
              </RollButton>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function SkillsPanel({
  t,
  language,
  sheet,
  stats,
  readOnly,
  update,
  rollCheck,
}: SheetPartProps): ReactElement {
  const skills = SKILLS.map((skill) => ({ skill, name: t(`sheet.skill.${skill}`) })).sort(
    (first, second) => first.name.localeCompare(second.name, language),
  );
  return (
    <section className="sheet-section">
      <h3>{t('sheet.skills')}</h3>
      <ul className="sheet-skills">
        {skills.map(({ skill, name }) => (
          <li key={skill}>
            <ProficiencyButton
              t={t}
              name={name}
              value={sheet.skills[skill]}
              readOnly={readOnly}
              onCycle={() => {
                update(({ skills: levels }) => ({
                  skills: { ...levels, [skill]: NEXT_PROFICIENCY[levels[skill]] },
                }));
              }}
            />
            <RollButton t={t} rollCheck={rollCheck} label={name} bonus={stats.skills[skill]}>
              <span>
                {name} <small>{t(`sheet.ability.short.${SKILL_ABILITIES[skill]}`)}</small>
              </span>
            </RollButton>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MainTab(props: SheetPartProps): ReactElement {
  return (
    <div className="sheet-main">
      <div>
        <AbilitiesPanel {...props} />
        <StatePanel {...props} />
      </div>
      <SkillsPanel {...props} />
      <DetailsPanel {...props} />
    </div>
  );
}
