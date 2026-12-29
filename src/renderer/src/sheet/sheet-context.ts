import type { Language } from '@shared/locale';
import type { CharacterSheet, DerivedStats } from '@shared/rules/character';
import type { Translate } from '../App';
import type { HeldKeys } from './sheet-actions';

/** Builds the patch from the newest sheet, so quick changes in a row do not undo each other. */
export type UpdateSheet = (change: (sheet: CharacterSheet) => Partial<CharacterSheet>) => void;

/** What every part of the sheet needs. */
export interface SheetPartProps {
  readonly t: Translate;
  readonly language: Language;
  readonly sheet: CharacterSheet;
  readonly stats: DerivedStats;
  readonly readOnly: boolean;
  readonly update: UpdateSheet;
  readonly rollCheck: (label: string, bonus: number, keys: HeldKeys) => void;
  readonly rollDamage: (label: string, formula: string) => void;
}
