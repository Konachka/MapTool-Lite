import { useState, type ReactElement } from 'react';
import { changeHitPoints } from '@shared/rules/character';
import { ROLL_MODES, type RollMode } from '@shared/rules/dice';
import { COUNT_LIMIT } from './fields';
import { RollButton } from './RollButton';
import type { SheetPartProps } from './sheet-context';

interface SheetHeaderProps extends SheetPartProps {
  readonly portraitUrl: string | undefined;
  readonly mode: RollMode;
  readonly onModeChange: (mode: RollMode) => void;
  readonly onPickPortrait: () => void;
}

function HitPointsBar({ t, sheet, readOnly, update }: SheetPartProps): ReactElement {
  const [amount, setAmount] = useState('');
  const parsed = Number(amount);
  const valid = Number.isInteger(parsed) && parsed > 0 && parsed <= COUNT_LIMIT;
  const { current, max, temporary } = sheet.hitPoints;

  const change = (sign: 1 | -1): void => {
    update(({ hitPoints }) => ({ hitPoints: changeHitPoints(hitPoints, sign * parsed) }));
    setAmount('');
  };

  return (
    <div className="sheet-hp" role="group" aria-label={t('sheet.hitPoints')}>
      <div className="sheet-hp-count">
        <span className="sheet-caption">{t('sheet.hitPoints')}</span>
        <span>
          <strong>{current}</strong> / {max}
          {temporary > 0 && (
            <em title={t('sheet.hitPoints.temporary')}>
              {' '}
              {t('sheet.hitPoints.temporaryShort', { count: String(temporary) })}
            </em>
          )}
        </span>
        <meter min={0} max={Math.max(1, max)} value={current} aria-hidden="true" />
      </div>
      {!readOnly && (
        <div className="sheet-hp-change">
          <button
            type="button"
            className="sheet-button sheet-harm"
            disabled={!valid}
            onClick={() => {
              change(-1);
            }}
          >
            {t('sheet.hitPoints.damage')}
          </button>
          <input
            type="number"
            min={1}
            max={COUNT_LIMIT}
            value={amount}
            placeholder="0"
            aria-label={t('sheet.hitPoints.amount')}
            title={t('sheet.hitPoints.amount')}
            onChange={(event) => {
              setAmount(event.target.value);
            }}
          />
          <button
            type="button"
            className="sheet-button sheet-heal"
            disabled={!valid}
            onClick={() => {
              change(1);
            }}
          >
            {t('sheet.hitPoints.heal')}
          </button>
        </div>
      )}
    </div>
  );
}

function Portrait({
  t,
  portraitUrl,
  readOnly,
  onPickPortrait,
}: Pick<SheetHeaderProps, 't' | 'portraitUrl' | 'readOnly' | 'onPickPortrait'>): ReactElement {
  const picture = portraitUrl ? (
    <img src={portraitUrl} alt={t('sheet.portrait')} />
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="9" r="4" />
      <path d="M4 21c1-5 4-7 8-7s7 2 8 7" />
    </svg>
  );
  if (readOnly) return <span className="sheet-portrait">{picture}</span>;
  return (
    <button
      type="button"
      className="sheet-portrait"
      aria-label={t('sheet.portrait.pick')}
      title={t('sheet.portrait.pick')}
      onClick={onPickPortrait}
    >
      {picture}
    </button>
  );
}

export function SheetHeader(props: SheetHeaderProps): ReactElement {
  const { t, sheet, stats, readOnly, rollCheck, mode, onModeChange } = props;
  const { class: className, subclass, race } = sheet.info;
  const summary = [
    subclass ? `${className} (${subclass})`.trim() : className,
    t('sheet.level', { level: String(sheet.level) }),
    race,
  ];

  return (
    <div className="sheet-header">
      <div className="sheet-identity">
        <Portrait {...props} />
        <div>
          <h2>{sheet.name || t('sheet.unnamed')}</h2>
          <p>{summary.filter(Boolean).join(' · ')}</p>
          {readOnly && <p className="sheet-badge">{t('sheet.readOnly')}</p>}
        </div>
      </div>
      <HitPointsBar {...props} />
      <dl className="sheet-tiles">
        <div>
          <dt title={t('sheet.armorClass')}>{t('sheet.armorClass.short')}</dt>
          <dd>{stats.armorClass}</dd>
        </div>
        <div>
          <dt>{t('sheet.initiative')}</dt>
          <dd>
            <RollButton
              t={t}
              rollCheck={rollCheck}
              label={t('sheet.initiative')}
              bonus={stats.initiative}
            />
          </dd>
        </div>
        <div>
          <dt>{t('sheet.speed')}</dt>
          <dd>{t('sheet.speed.feet', { feet: String(sheet.speed) })}</dd>
        </div>
        <div>
          <dt title={t('sheet.passivePerception')}>{t('sheet.passivePerception.short')}</dt>
          <dd>{stats.passivePerception}</dd>
        </div>
      </dl>
      <div className="sheet-mode" role="group" aria-label={t('sheet.roll.mode')}>
        <span className="sheet-caption">{t('sheet.roll.mode')}</span>
        {ROLL_MODES.map((option) => (
          <button
            key={option}
            type="button"
            className="sheet-button"
            aria-pressed={option === mode}
            onClick={() => {
              onModeChange(option);
            }}
          >
            {t(`sheet.roll.${option}`)}
          </button>
        ))}
      </div>
    </div>
  );
}
