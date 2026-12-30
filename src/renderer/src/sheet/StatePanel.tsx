import type { ReactElement } from 'react';
import { clamp } from '@shared/geometry';
import { CONDITIONS } from '@shared/rules/conditions';
import { ConditionIcon } from '../conditions/ConditionIcon';
import { CheckField, Stepper } from './fields';
import type { SheetPartProps } from './sheet-context';

const MAX_EXHAUSTION = 6;
const DEATH_SAVES = [1, 2, 3] as const;

function DeathSaves({
  t,
  sheet,
  readOnly,
  update,
  outcome,
}: SheetPartProps & { readonly outcome: 'successes' | 'failures' }): ReactElement {
  const count = sheet.deathSaves[outcome];
  const title = t(`sheet.deathSaves.${outcome}`);
  return (
    <span className="sheet-pips" role="group" aria-label={title} data-outcome={outcome}>
      <span>{title}</span>
      {DEATH_SAVES.map((place) => (
        <button
          key={place}
          type="button"
          aria-label={`${title}: ${place}`}
          aria-pressed={place <= count}
          disabled={readOnly}
          onClick={() => {
            // Pressing the last mark again takes it back.
            update(({ deathSaves }) => ({
              deathSaves: {
                ...deathSaves,
                [outcome]: deathSaves[outcome] === place ? place - 1 : place,
              },
            }));
          }}
        />
      ))}
    </span>
  );
}

export function StatePanel(props: SheetPartProps): ReactElement {
  const { t, sheet, readOnly, update } = props;
  const conditions = CONDITIONS.filter(
    (condition) => !readOnly || sheet.conditions.includes(condition),
  );
  return (
    <section className="sheet-section">
      <h3>{t('sheet.state')}</h3>
      <div className="sheet-state">
        <CheckField
          label={t('sheet.inspiration')}
          checked={sheet.inspiration}
          readOnly={readOnly}
          onChange={(inspiration) => {
            update(() => ({ inspiration }));
          }}
        />
        <span className="sheet-pair">
          {t('sheet.exhaustion')}
          <Stepper
            t={t}
            name={t('sheet.exhaustion')}
            value={sheet.exhaustion}
            max={MAX_EXHAUSTION}
            readOnly={readOnly}
            onStep={(delta) => {
              update(({ exhaustion }) => ({
                exhaustion: clamp(exhaustion + delta, 0, MAX_EXHAUSTION),
              }));
            }}
          />
        </span>
      </div>
      <h4>{t('sheet.deathSaves')}</h4>
      <div className="sheet-state">
        <DeathSaves {...props} outcome="successes" />
        <DeathSaves {...props} outcome="failures" />
      </div>
      <h4>{t('sheet.conditions')}</h4>
      <div className="sheet-chips">
        {conditions.map((condition) => (
          <button
            key={condition}
            type="button"
            aria-pressed={sheet.conditions.includes(condition)}
            disabled={readOnly}
            onClick={() => {
              update(({ conditions: active }) => ({
                conditions: active.includes(condition)
                  ? active.filter((other) => other !== condition)
                  : [...active, condition],
              }));
            }}
          >
            <ConditionIcon condition={condition} />
            {t(`sheet.condition.${condition}`)}
          </button>
        ))}
        {!conditions.length && <span className="sheet-hint">{t('sheet.conditions.none')}</span>}
      </div>
    </section>
  );
}
