import type { ReactElement, ReactNode } from 'react';
import { formatBonus } from '@shared/format-bonus';
import type { SheetPartProps } from './sheet-context';

interface RollButtonProps extends Pick<SheetPartProps, 't' | 'rollCheck'> {
  /** Goes to the dice log and to screen readers. */
  readonly label: string;
  readonly bonus: number;
  readonly children?: ReactNode;
}

/** A d20 roll. Amber numbers mean "this can be rolled" everywhere on the sheet. */
export function RollButton({
  t,
  rollCheck,
  label,
  bonus,
  children,
}: RollButtonProps): ReactElement {
  return (
    <button
      type="button"
      className="sheet-roll"
      aria-label={`${label} ${formatBonus(bonus)}`}
      title={t('sheet.roll.hint', { label })}
      onClick={(event) => {
        rollCheck(label, bonus, event);
      }}
    >
      {children}
      <b>{formatBonus(bonus)}</b>
    </button>
  );
}
