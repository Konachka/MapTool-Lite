import { useState, type MouseEvent, type ReactElement } from 'react';
import type { Creature } from '@shared/game/state';
import type { Language } from '@shared/locale';
import { formatBonus } from '@shared/format-bonus';
import { ABILITIES, abilityModifier } from '@shared/rules/abilities';
import type { Translate } from '../App';
import { checkFormula, rollModeFor } from '../sheet/sheet-actions';
import type { RollRequest } from '../table/DiceTray';
import { formulaText } from '../table/JournalPanel';
import { readDamageParts } from './damage';

interface CreatureCardProps {
  readonly t: Translate;
  readonly language: Language;
  readonly creature: Creature;
  /** Without it the numbers are only shown. */
  readonly onRoll?: (roll: RollRequest) => void;
}

/** Everything the Master needs to play a monster; numbers are buttons that roll. */
export function CreatureCard({ t, language, creature, onRoll }: CreatureCardProps): ReactElement {
  const [hidden, setHidden] = useState(false);
  const check =
    (label: string, bonus: number) =>
    (event: MouseEvent): void => {
      const mode = rollModeFor('normal', event);
      onRoll?.({ formula: checkFormula(bonus, language), label, mode, hidden });
    };
  const facts = [
    [t('creature.armorClass'), String(creature.armorClass)],
    [
      t('creature.hitPoints'),
      `${creature.hitPoints}${creature.hitDice && ` (${formulaText(creature.hitDice, language)})`}`,
    ],
    [t('creature.speed'), creature.speed],
  ].filter(([, value]) => value);

  return (
    <div className="creature-card">
      <p className="hint">
        {[
          creature.kind,
          t(`size.${creature.size}`),
          creature.challenge && t('creature.challengeShort', { challenge: creature.challenge }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <dl className="creature-facts">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="creature-abilities">
        {ABILITIES.map((ability) => {
          const bonus = abilityModifier(creature.abilities[ability]);
          const name = t(`sheet.ability.${ability}`);
          const label = t('creature.checkLabel', { creature: creature.name, ability: name });
          return (
            <button
              key={ability}
              type="button"
              disabled={!onRoll}
              title={`${name}. ${t('creature.rollHint')}`}
              aria-label={label}
              onClick={check(label, bonus)}
            >
              <span className="hint">{t(`sheet.ability.short.${ability}`)}</span>
              <strong>{formatBonus(bonus)}</strong>
              <span className="hint">{creature.abilities[ability]}</span>
            </button>
          );
        })}
      </div>
      {Boolean(creature.attacks.length) && (
        <>
          <h3>{t('creature.attacks')}</h3>
          <ul className="creature-attacks">
            {creature.attacks.map((attack, index) => {
              const names = { creature: creature.name, attack: attack.name };
              const label = t('creature.attackLabel', names);
              return (
                // Attacks have no identity of their own and never change order.
                <li key={index} className="row">
                  <span className="grow">{attack.name}</span>
                  <button
                    type="button"
                    disabled={!onRoll}
                    title={t('creature.rollHint')}
                    aria-label={label}
                    onClick={check(label, attack.bonus)}
                  >
                    {formatBonus(attack.bonus)}
                  </button>
                  {readDamageParts(attack.damage).map(({ formula, type }, part) =>
                    formula ? (
                      <button
                        key={part}
                        type="button"
                        disabled={!onRoll}
                        aria-label={`${t('creature.damageLabel', names)} ${type}`}
                        onClick={() => {
                          onRoll?.({
                            formula,
                            label: `${t('creature.damageLabel', names)} (${type})`,
                            mode: 'normal',
                            hidden,
                          });
                        }}
                      >
                        {formulaText(formula, language)} {type}
                      </button>
                    ) : (
                      <span key={part} className="hint">
                        {type}
                      </span>
                    ),
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {onRoll && (
        <label className="check">
          <input
            type="checkbox"
            checked={hidden}
            onChange={(event) => {
              setHidden(event.target.checked);
            }}
          />
          {t('creature.rollHidden')}
        </label>
      )}
      {creature.notes && <p className="creature-notes">{creature.notes}</p>}
    </div>
  );
}
