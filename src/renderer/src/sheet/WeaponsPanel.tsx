import { useState, type ReactElement } from 'react';
import { ABILITIES } from '@shared/rules/abilities';
import type { Weapon } from '@shared/rules/character';
import {
  CheckField,
  COUNT_LIMIT,
  NumberField,
  RemoveButton,
  SelectField,
  TextField,
} from './fields';
import { RollButton } from './RollButton';
import { readDamage } from './sheet-actions';
import type { SheetPartProps } from './sheet-context';

const MAX_WEAPONS = 200;
const NOTES_LENGTH = 100_000;

interface WeaponProps extends SheetPartProps {
  readonly weapon: Weapon;
}

function WeaponRow({
  t,
  language,
  readOnly,
  rollCheck,
  rollDamage,
  weapon,
  attackBonus,
  onEdit,
}: WeaponProps & { readonly attackBonus: number; readonly onEdit: () => void }): ReactElement {
  const name = weapon.name || t('sheet.weapon.new');
  const damage = readDamage(weapon.damage, language);
  const { formula } = damage;
  const damageLabel = t('sheet.roll.damage', { name });
  return (
    <>
      <div className="sheet-item-title">
        <strong>{name}</strong>
        {!readOnly && (
          <button
            type="button"
            className="sheet-link"
            aria-label={t('sheet.edit.item', { name })}
            onClick={onEdit}
          >
            {t('sheet.edit')}
          </button>
        )}
      </div>
      <div className="sheet-item-rolls">
        <RollButton
          t={t}
          rollCheck={rollCheck}
          label={t('sheet.roll.attack', { name })}
          bonus={attackBonus}
        >
          <span>{t('sheet.weapon.attack')}</span>
        </RollButton>
        <button
          type="button"
          className="sheet-roll"
          disabled={formula === undefined}
          title={formula === undefined ? t('sheet.weapon.damageUnclear') : damageLabel}
          aria-label={`${damageLabel} ${formula ?? weapon.damage}`}
          onClick={() => {
            if (formula !== undefined) rollDamage(damageLabel, formula);
          }}
        >
          <span>{t('sheet.weapon.damage')}</span>
          <b>{formula ?? (weapon.damage || '—')}</b>
        </button>
        {formula !== undefined && <span>{damage.type}</span>}
      </div>
      {weapon.notes && <p className="sheet-hint">{weapon.notes}</p>}
    </>
  );
}

function WeaponEditor({
  t,
  readOnly,
  update,
  weapon,
  onDone,
}: WeaponProps & { readonly onDone: () => void }): ReactElement {
  const { id } = weapon;
  const patch = (change: Partial<Weapon>): void => {
    update(({ weapons }) => ({
      weapons: weapons.map((other) => (other.id === id ? { ...other, ...change } : other)),
    }));
  };
  return (
    <div className="sheet-fields">
      <TextField
        label={t('sheet.weapon.name')}
        value={weapon.name}
        readOnly={readOnly}
        onChange={(name) => {
          patch({ name });
        }}
      />
      <TextField
        label={t('sheet.weapon.damage')}
        value={weapon.damage}
        hint={t('sheet.weapon.damageHint')}
        readOnly={readOnly}
        onChange={(damage) => {
          patch({ damage });
        }}
      />
      <SelectField
        label={t('sheet.weapon.ability')}
        value={weapon.ability}
        options={ABILITIES.map((value) => ({ value, label: t(`sheet.ability.${value}`) }))}
        readOnly={readOnly}
        onChange={(ability) => {
          patch({ ability });
        }}
      />
      <NumberField
        label={t('sheet.weapon.bonus')}
        value={weapon.bonus}
        min={-COUNT_LIMIT}
        max={COUNT_LIMIT}
        readOnly={readOnly}
        onChange={(bonus) => {
          patch({ bonus });
        }}
      />
      <CheckField
        label={t('sheet.weapon.proficient')}
        checked={weapon.proficient}
        readOnly={readOnly}
        onChange={(proficient) => {
          patch({ proficient });
        }}
      />
      <TextField
        label={t('sheet.weapon.notes')}
        value={weapon.notes}
        maxLength={NOTES_LENGTH}
        readOnly={readOnly}
        onChange={(notes) => {
          patch({ notes });
        }}
      />
      <div className="sheet-item-actions">
        <button type="button" className="sheet-button" onClick={onDone}>
          {t('sheet.done')}
        </button>
        <RemoveButton
          t={t}
          name={weapon.name}
          onRemove={() => {
            update(({ weapons }) => ({ weapons: weapons.filter((other) => other.id !== id) }));
          }}
        />
      </div>
    </div>
  );
}

export function WeaponsPanel(props: SheetPartProps): ReactElement {
  const { t, sheet, stats, readOnly, update } = props;
  const [editedId, setEditedId] = useState<string>();

  const add = (): void => {
    const weapon: Weapon = {
      id: crypto.randomUUID(),
      name: t('sheet.weapon.new'),
      ability: 'str',
      proficient: true,
      bonus: 0,
      damage: '',
      notes: '',
    };
    update(({ weapons }) => ({ weapons: [...weapons, weapon] }));
    setEditedId(weapon.id);
  };

  return (
    <section className="sheet-section">
      <h3>{t('sheet.weapons')}</h3>
      {!sheet.weapons.length && <p className="sheet-hint">{t('sheet.weapons.empty')}</p>}
      <ul className="sheet-items">
        {sheet.weapons.map((weapon, index) => (
          <li key={weapon.id}>
            {weapon.id === editedId && !readOnly ? (
              <WeaponEditor
                {...props}
                weapon={weapon}
                onDone={() => {
                  setEditedId(undefined);
                }}
              />
            ) : (
              <WeaponRow
                {...props}
                weapon={weapon}
                attackBonus={stats.attackBonuses[index] ?? 0}
                onEdit={() => {
                  setEditedId(weapon.id);
                }}
              />
            )}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <button
          type="button"
          className="sheet-button"
          disabled={sheet.weapons.length >= MAX_WEAPONS}
          onClick={add}
        >
          {t('sheet.weapon.add')}
        </button>
      )}
    </section>
  );
}
