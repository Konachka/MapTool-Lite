import type { ReactElement } from 'react';
import { formatBonus } from '@shared/format-bonus';
import type { InfoField } from '@shared/rules/character';
import { CheckField, COUNT_LIMIT, NumberField, TextField } from './fields';
import type { SheetPartProps } from './sheet-context';

const MAX_LEVEL = 30;
const MAX_PROFICIENCY_BONUS = 20;
const DIE_LENGTH = 10;
const ABOUT_FIELDS = [
  'class',
  'subclass',
  'race',
  'background',
  'alignment',
  'playerName',
] as const;
export const LOOKS_FIELDS = ['age', 'height', 'weight', 'eyes', 'skin', 'hair'] as const;

export function InfoFields({
  t,
  sheet,
  readOnly,
  update,
  fields,
}: SheetPartProps & { readonly fields: readonly InfoField[] }): ReactElement {
  return (
    <>
      {fields.map((field) => (
        <TextField
          key={field}
          label={t(`sheet.info.${field}`)}
          value={sheet.info[field]}
          readOnly={readOnly}
          onChange={(value) => {
            update(({ info }) => ({ info: { ...info, [field]: value } }));
          }}
        />
      ))}
    </>
  );
}

/** The numbers and names that change rarely, away from what is needed on every turn. */
export function DetailsPanel(props: SheetPartProps): ReactElement {
  const { t, sheet, stats, readOnly, update } = props;
  return (
    <div className="sheet-details">
      <section className="sheet-section">
        <h3>{t('sheet.numbers')}</h3>
        <div className="sheet-fields">
          <NumberField
            label={t('sheet.hitPoints.current')}
            value={sheet.hitPoints.current}
            min={0}
            max={COUNT_LIMIT}
            readOnly={readOnly}
            onChange={(current) => {
              update(({ hitPoints }) => ({ hitPoints: { ...hitPoints, current } }));
            }}
          />
          <NumberField
            label={t('sheet.hitPoints.max')}
            value={sheet.hitPoints.max}
            min={0}
            max={COUNT_LIMIT}
            readOnly={readOnly}
            onChange={(max) => {
              update(({ hitPoints }) => ({ hitPoints: { ...hitPoints, max } }));
            }}
          />
          <NumberField
            label={t('sheet.hitPoints.temporary')}
            value={sheet.hitPoints.temporary}
            min={0}
            max={COUNT_LIMIT}
            readOnly={readOnly}
            onChange={(temporary) => {
              update(({ hitPoints }) => ({ hitPoints: { ...hitPoints, temporary } }));
            }}
          />
          <NumberField
            label={t('sheet.armor')}
            value={sheet.armor}
            min={0}
            max={COUNT_LIMIT}
            readOnly={readOnly}
            onChange={(armor) => {
              update(() => ({ armor }));
            }}
          />
          <NumberField
            label={t('sheet.speedField')}
            value={sheet.speed}
            min={0}
            max={COUNT_LIMIT}
            readOnly={readOnly}
            onChange={(speed) => {
              update(() => ({ speed }));
            }}
          />
          <NumberField
            label={t('sheet.initiativeField')}
            value={sheet.initiative}
            placeholder={formatBonus(stats.modifiers.dex)}
            min={-COUNT_LIMIT}
            max={COUNT_LIMIT}
            readOnly={readOnly}
            onChange={(initiative) => {
              update(() => ({ initiative }));
            }}
            onClear={() => {
              update(() => ({ initiative: null }));
            }}
          />
          <NumberField
            label={t('sheet.hitDice.left')}
            value={sheet.hitDice.current}
            min={0}
            max={COUNT_LIMIT}
            readOnly={readOnly}
            onChange={(current) => {
              update(({ hitDice }) => ({ hitDice: { ...hitDice, current } }));
            }}
          />
          <NumberField
            label={t('sheet.hitDice.max')}
            value={sheet.hitDice.max}
            min={0}
            max={COUNT_LIMIT}
            readOnly={readOnly}
            onChange={(max) => {
              update(({ hitDice }) => ({ hitDice: { ...hitDice, max } }));
            }}
          />
          <TextField
            label={t('sheet.hitDice.die')}
            value={sheet.hitDice.die}
            maxLength={DIE_LENGTH}
            readOnly={readOnly}
            onChange={(die) => {
              update(({ hitDice }) => ({ hitDice: { ...hitDice, die } }));
            }}
          />
        </div>
        <CheckField
          label={t('sheet.shield')}
          checked={sheet.shield}
          readOnly={readOnly}
          onChange={(shield) => {
            update(() => ({ shield }));
          }}
        />
      </section>
      <section className="sheet-section">
        <h3>{t('sheet.about')}</h3>
        <div className="sheet-fields">
          <TextField
            label={t('sheet.name')}
            value={sheet.name}
            readOnly={readOnly}
            onChange={(name) => {
              update(() => ({ name }));
            }}
          />
          <InfoFields {...props} fields={ABOUT_FIELDS} />
          <NumberField
            label={t('sheet.levelField')}
            value={sheet.level}
            min={1}
            max={MAX_LEVEL}
            readOnly={readOnly}
            onChange={(level) => {
              update(() => ({ level }));
            }}
          />
          <NumberField
            label={t('sheet.experience')}
            value={sheet.experience}
            min={0}
            max={COUNT_LIMIT}
            readOnly={readOnly}
            onChange={(experience) => {
              update(() => ({ experience }));
            }}
          />
          <NumberField
            label={t('sheet.proficiencyBonus')}
            value={sheet.proficiencyBonus}
            min={0}
            max={MAX_PROFICIENCY_BONUS}
            readOnly={readOnly}
            onChange={(proficiencyBonus) => {
              update(() => ({ proficiencyBonus }));
            }}
          />
        </div>
      </section>
    </div>
  );
}
