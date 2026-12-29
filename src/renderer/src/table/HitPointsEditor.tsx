import { useState, type ReactElement } from 'react';
import { changeHitPoints, type HitPoints } from '@shared/rules/character';
import type { Translate } from '../App';

interface HitPointsEditorProps {
  readonly t: Translate;
  readonly hitPoints: HitPoints;
  readonly onChange: (hitPoints: HitPoints) => void;
}

/** Damage and healing the way people say them: "minus seven". */
export function HitPointsEditor({ t, hitPoints, onChange }: HitPointsEditorProps): ReactElement {
  const [amount, setAmount] = useState('');
  const value = Math.abs(Math.round(Number(amount))) || 0;
  const apply = (delta: number): void => {
    onChange(changeHitPoints(hitPoints, delta));
    setAmount('');
  };
  const temporary = hitPoints.temporary ? ` +${hitPoints.temporary}` : '';
  return (
    <div className="hit-points">
      <span className="hit-points-value">
        {hitPoints.current}
        {temporary} / {hitPoints.max}
      </span>
      <button
        type="button"
        disabled={!value}
        onClick={() => {
          apply(-value);
        }}
      >
        {t('token.damage')}
      </button>
      <input
        type="number"
        min={0}
        value={amount}
        aria-label={t('token.amount')}
        onChange={(event) => {
          setAmount(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && value) apply(-value);
        }}
      />
      <button
        type="button"
        disabled={!value}
        onClick={() => {
          apply(value);
        }}
      >
        {t('token.heal')}
      </button>
    </div>
  );
}
