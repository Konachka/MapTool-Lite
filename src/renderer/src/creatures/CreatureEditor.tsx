import type { ReactElement } from 'react';
import { CREATURE_LIMITS, type Creature } from '@shared/game/state';
import { ABILITIES } from '@shared/rules/abilities';
import { CREATURE_SIZES } from '@shared/rules/conditions';
import type { Translate } from '../App';
import { NumberField } from '../table/NumberField';
import { TokenPicture } from '../table/TokenPicture';
import { TrashIcon } from '../ui';
import type { CreatureLook } from './CreatureLibrary';

interface CreatureEditorProps {
  readonly t: Translate;
  readonly draft: Creature;
  readonly onChange: (patch: Partial<Creature>) => void;
  readonly onPicture: (current: CreatureLook, apply: (look: CreatureLook) => void) => void;
  readonly onSave: (creature: Creature) => void;
  readonly onCancel: () => void;
}

const TEXT_FIELDS = [
  ['name', 'creature.name', undefined],
  ['kind', 'creature.kindField', 'creature.kindExample'],
  ['challenge', 'creature.challenge', 'creature.challengeExample'],
  ['hitDice', 'creature.hitDice', 'creature.hitDiceExample'],
  ['speed', 'creature.speed', 'creature.speedExample'],
] as const;
const MAX_LENGTH = { name: 200, kind: 200, challenge: 20, hitDice: 200, speed: 200 } as const;

/** Changes a draft: the campaign hears of it once, when it is saved. */
export function CreatureEditor({
  t,
  draft,
  onChange: change,
  onPicture,
  onSave,
  onCancel,
}: CreatureEditorProps): ReactElement {
  const changeAttack = (index: number, patch: Partial<Creature['attacks'][number]>): void => {
    change({
      attacks: draft.attacks.map((attack, at) => (at === index ? { ...attack, ...patch } : attack)),
    });
  };

  return (
    <form
      className="form creature-editor"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ ...draft, name: draft.name.trim() || t('creatures.newName') });
      }}
    >
      <div className="row">
        <TokenPicture token={draft} />
        <button
          type="button"
          onClick={() => {
            onPicture(draft, change);
          }}
        >
          {t('creatures.picture')}
        </button>
      </div>
      {TEXT_FIELDS.map(([field, label, example], index) => (
        <label key={field} className="field">
          <span>{t(label)}</span>
          <input
            type="text"
            autoFocus={!index}
            placeholder={example && t(example)}
            value={draft[field]}
            maxLength={MAX_LENGTH[field]}
            onChange={(event) => {
              change({ [field]: event.target.value });
            }}
          />
        </label>
      ))}
      <label className="field">
        <span>{t('creature.size')}</span>
        <select
          value={draft.size}
          onChange={(event) => {
            const size = CREATURE_SIZES.find((known) => known === event.target.value);
            if (size) change({ size });
          }}
        >
          {CREATURE_SIZES.map((size) => (
            <option key={size} value={size}>
              {t(`size.${size}`)}
            </option>
          ))}
        </select>
      </label>
      <NumberField
        label={t('creature.armorClass')}
        value={draft.armorClass}
        min={0}
        max={100}
        onChange={(armorClass) => {
          change({ armorClass: Math.round(armorClass) });
        }}
      />
      <NumberField
        label={t('creature.hitPoints')}
        value={draft.hitPoints}
        min={1}
        max={CREATURE_LIMITS.hitPoints}
        onChange={(hitPoints) => {
          change({ hitPoints: Math.round(hitPoints) });
        }}
      />
      <div className="creature-scores">
        {ABILITIES.map((ability) => (
          <NumberField
            key={ability}
            label={t(`sheet.ability.short.${ability}`)}
            value={draft.abilities[ability]}
            min={1}
            max={99}
            onChange={(score) => {
              change({ abilities: { ...draft.abilities, [ability]: Math.round(score) } });
            }}
          />
        ))}
      </div>
      <h3>{t('creature.attacks')}</h3>
      {draft.attacks.map((attack, index) => (
        // Rows are only added at the end, and each is fully controlled.
        <div key={index} className="creature-attack">
          <input
            type="text"
            aria-label={t('creature.attackName')}
            placeholder={t('creature.attackName')}
            value={attack.name}
            maxLength={200}
            onChange={(event) => {
              changeAttack(index, { name: event.target.value });
            }}
          />
          <NumberField
            label={t('creature.attackBonus')}
            value={attack.bonus}
            min={-100}
            max={100}
            onChange={(bonus) => {
              changeAttack(index, { bonus: Math.round(bonus) });
            }}
          />
          <button
            type="button"
            className="quiet"
            title={t('creature.removeAttack')}
            aria-label={t('creature.removeAttack')}
            onClick={() => {
              change({ attacks: draft.attacks.filter((_, at) => at !== index) });
            }}
          >
            <TrashIcon />
          </button>
          <input
            type="text"
            aria-label={t('creature.attackDamage')}
            placeholder={t('creature.attackDamage')}
            value={attack.damage}
            maxLength={200}
            onChange={(event) => {
              changeAttack(index, { damage: event.target.value });
            }}
          />
        </div>
      ))}
      <button
        type="button"
        disabled={draft.attacks.length >= CREATURE_LIMITS.attacks}
        onClick={() => {
          change({ attacks: [...draft.attacks, { name: '', bonus: 0, damage: '' }] });
        }}
      >
        {t('creature.addAttack')}
      </button>
      <label className="field-block">
        <span>{t('creature.notes')}</span>
        <textarea
          rows={8}
          value={draft.notes}
          maxLength={CREATURE_LIMITS.notes}
          onChange={(event) => {
            change({ notes: event.target.value });
          }}
        />
      </label>
      <div className="row">
        <button type="submit" className="primary">
          {t('creature.save')}
        </button>
        <button type="button" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}
