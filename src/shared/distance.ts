import type { MessageKey } from './locale';
import type { Settings } from './settings';

type Translate = (key: MessageKey, params?: Readonly<Record<string, string>>) => string;

/** The rules count a cell as 5 feet, or 1.5 m in metric editions: exactly 0.3 m per foot. */
const DECIMETRES_PER_FOOT = 3;
const DECIMETRES_PER_METRE = 10;

export function formatDistance(feet: number, unit: Settings['distanceUnit'], t: Translate): string {
  if (unit === 'feet') return t('ruler.feet', { feet: String(Math.round(feet)) });
  // Whole decimetres first: 0.3 has no exact binary form and would show as 4.499999.
  const metres = Math.round(feet * DECIMETRES_PER_FOOT) / DECIMETRES_PER_METRE;
  const text = String(metres).replace('.', t('settings.decimalSeparator'));
  return t('settings.metres', { metres: text });
}
