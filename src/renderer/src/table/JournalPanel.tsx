import type { ReactElement } from 'react';
import type { Roll } from '@shared/game/state';
import type { Language } from '@shared/locale';
import { formatDice, parseDice } from '@shared/rules/dice';
import type { Translate } from '../App';

const DICE_LETTER = { ru: 'к', en: 'd' } as const satisfies Record<Language, 'к' | 'd'>;
const SHORT_TIME = { hour: '2-digit', minute: '2-digit' } as const;

export const formulaText = (formula: string, language: Language): string => {
  const parsed = parseDice(formula);
  return parsed ? formatDice(parsed, DICE_LETTER[language]) : formula;
};

interface RollLineProps {
  readonly t: Translate;
  readonly language: Language;
  readonly roll: Roll;
}

export function RollLine({ t, language, roll }: RollLineProps): ReactElement {
  const sign = roll.modifier < 0 ? '−' : '+';
  const modifier = roll.modifier ? `${sign}${String(Math.abs(roll.modifier))}` : '';
  return (
    <div className="roll">
      <span className="roll-who">
        {roll.userName}
        {roll.label && `: ${roll.label}`}
      </span>
      <strong className="roll-total">{roll.total}</strong>
      <span className="hint">
        {formulaText(roll.formula, language)}
        {roll.mode !== 'normal' && `, ${t(`rollMode.${roll.mode}`)}`} ={' '}
        {roll.dice.map(({ value, sides, dropped }, index) => (
          <span
            key={index}
            className="roll-die"
            data-dropped={dropped}
            data-best={value === sides}
            data-worst={value === 1}
          >
            {value}
          </span>
        ))}
        {modifier}
        {roll.hidden && ` · ${t('journal.hidden')}`}
      </span>
    </div>
  );
}

interface JournalPanelProps {
  readonly t: Translate;
  readonly language: Language;
  readonly rolls: Readonly<Record<string, Roll>>;
}

export function JournalPanel({ t, language, rolls }: JournalPanelProps): ReactElement {
  const newest = Object.values(rolls).sort((a, b) => b.at - a.at);
  return (
    <section className="panel-section">
      {!newest.length && <p className="hint">{t('journal.empty')}</p>}
      <ol className="journal">
        {newest.map((roll) => (
          <li key={roll.id}>
            <time className="hint">
              {new Date(roll.at).toLocaleTimeString(language, SHORT_TIME)}
            </time>
            <RollLine t={t} language={language} roll={roll} />
          </li>
        ))}
      </ol>
    </section>
  );
}
