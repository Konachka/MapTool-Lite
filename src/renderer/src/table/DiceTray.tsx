import { useState, type ReactElement } from 'react';
import type { Language } from '@shared/i18n';
import {
  canHaveAdvantage,
  DIE_SIDES,
  formatDice,
  parseDice,
  ROLL_MODES,
  type DieSides,
  type RollMode,
} from '@shared/rules/dice';
import type { Translate } from '../App';

export interface RollRequest {
  readonly formula: string;
  readonly label: string;
  readonly mode: RollMode;
  readonly hidden: boolean;
}

interface DiceTrayProps {
  readonly t: Translate;
  readonly language: Language;
  readonly isMaster: boolean;
  readonly onRoll: (roll: RollRequest) => void;
}

const LETTER = { ru: 'к', en: 'd' } as const satisfies Record<Language, 'к' | 'd'>;
const MAX_COUNT = 50;

/** Adds one die to what is written: "2к6" and another к6 make "3к6". */
const withDie = (text: string, sides: DieSides, letter: 'к' | 'd'): string => {
  const formula = parseDice(text) ?? { groups: [], modifier: 0 };
  const index = formula.groups.findIndex((group) => group.sides === sides && group.sign > 0);
  const groups =
    index < 0
      ? [...formula.groups, { count: 1, sides, sign: 1 as const }]
      : formula.groups.map((group, position) =>
          position === index
            ? { ...group, count: Math.min(MAX_COUNT, group.count + 1) }
            : group,
        );
  return formatDice({ ...formula, groups }, letter);
};

export function DiceTray({ t, language, isMaster, onRoll }: DiceTrayProps): ReactElement {
  const [text, setText] = useState('');
  const [mode, setMode] = useState<RollMode>('normal');
  const [hidden, setHidden] = useState(false);
  const letter = LETTER[language];
  const formula = parseDice(text);
  const roll = (): void => {
    if (formula) onRoll({ formula: text.trim(), label: '', mode, hidden });
  };
  return (
    <form
      className="dice-tray"
      onSubmit={(event) => {
        event.preventDefault();
        roll();
      }}
    >
      <div className="row">
        {DIE_SIDES.map((sides) => (
          <button
            key={sides}
            type="button"
            className="die"
            title={t('dice.dieHint')}
            onClick={() => {
              setText(withDie(text, sides, letter));
            }}
            onDoubleClick={() => {
              setText('');
              onRoll({ formula: `1${letter}${sides}`, label: '', mode, hidden });
            }}
          >
            {letter}
            {sides}
          </button>
        ))}
      </div>
      <div className="row">
        <input
          className="grow"
          value={text}
          maxLength={100}
          placeholder={t('dice.formulaExample')}
          aria-label={t('dice.formula')}
          aria-invalid={Boolean(text.trim()) && !formula}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
        <button
          type="button"
          disabled={!text}
          onClick={() => {
            setText('');
          }}
        >
          {t('dice.clear')}
        </button>
        <button type="submit" className="primary" disabled={!formula}>
          {t('dice.roll')}
        </button>
      </div>
      <div className="row">
        <select
          value={mode}
          aria-label={t('dice.mode')}
          disabled={Boolean(formula) && !canHaveAdvantage(formula ?? { groups: [], modifier: 0 })}
          onChange={(event) => {
            const next = ROLL_MODES.find((known) => known === event.target.value);
            if (next) setMode(next);
          }}
        >
          {ROLL_MODES.map((option) => (
            <option key={option} value={option}>
              {t(`rollMode.${option}`)}
            </option>
          ))}
        </select>
        {isMaster && (
          <label className="check">
            <input
              type="checkbox"
              checked={hidden}
              onChange={(event) => {
                setHidden(event.target.checked);
              }}
            />
            {t('dice.hidden')}
          </label>
        )}
      </div>
    </form>
  );
}
