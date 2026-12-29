import type { ReactElement } from 'react';
import type { CharacterSheet } from '@shared/rules/character';
import type { Skill } from '@shared/rules/abilities';
import type { Translate } from '../App';

export type Proficiency = CharacterSheet['skills'][Skill];

interface ProficiencyButtonProps {
  readonly t: Translate;
  readonly name: string;
  readonly value: Proficiency;
  readonly readOnly: boolean;
  readonly onCycle: () => void;
}

/** An empty, filled or ringed dot: no proficiency, proficiency, expertise. */
export function ProficiencyButton({
  t,
  name,
  value,
  readOnly,
  onCycle,
}: ProficiencyButtonProps): ReactElement {
  const state = t(`sheet.proficiency.${value}`, { name });
  return (
    <button
      type="button"
      className="sheet-proficiency"
      data-level={value}
      aria-label={state}
      title={readOnly ? state : `${state}. ${t('sheet.proficiency.change')}`}
      disabled={readOnly}
      onClick={onCycle}
    />
  );
}
