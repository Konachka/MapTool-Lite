import type { ReactElement } from 'react';
import { ABILITIES } from '@shared/rules/abilities';
import { SelectField } from './fields';
import { ResourcesPanel } from './ResourcesPanel';
import { RollButton } from './RollButton';
import type { SheetPartProps } from './sheet-context';
import { TextSectionView } from './TextSectionView';
import { WeaponsPanel } from './WeaponsPanel';

const NO_ABILITY = 'none';
const SPELL_ABILITIES = [NO_ABILITY, ...ABILITIES] as const;

function SpellNumbers({
  t,
  sheet,
  stats,
  readOnly,
  update,
  rollCheck,
}: SheetPartProps): ReactElement {
  const { spellAttack, spellSaveDifficulty } = stats;
  return (
    <section className="sheet-section">
      <h3>{t('sheet.spells')}</h3>
      <div className="sheet-spells">
        <SelectField
          label={t('sheet.spells.ability')}
          value={sheet.spellAbility ?? NO_ABILITY}
          options={SPELL_ABILITIES.map((value) => ({
            value,
            label: t(`sheet.ability.${value}`),
          }))}
          readOnly={readOnly}
          onChange={(chosen) => {
            update(() => ({ spellAbility: chosen === NO_ABILITY ? null : chosen }));
          }}
        />
        {spellSaveDifficulty !== undefined && (
          <span className="sheet-pair">
            {t('sheet.spells.difficulty')}
            <strong>{spellSaveDifficulty}</strong>
          </span>
        )}
        {spellAttack !== undefined && (
          <RollButton
            t={t}
            rollCheck={rollCheck}
            label={t('sheet.roll.spellAttack')}
            bonus={spellAttack}
          >
            <span>{t('sheet.spells.attack')}</span>
          </RollButton>
        )}
      </div>
    </section>
  );
}

export function AttacksTab(props: SheetPartProps): ReactElement {
  return (
    <>
      <WeaponsPanel {...props} />
      <ResourcesPanel {...props} />
      <SpellNumbers {...props} />
      <TextSectionView {...props} section="spells" />
      <TextSectionView {...props} section="attacks" />
    </>
  );
}
