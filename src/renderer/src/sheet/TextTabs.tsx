import type { ReactElement } from 'react';
import { COINS, type TextSection } from '@shared/rules/character';
import { InfoFields, LOOKS_FIELDS } from './DetailsPanel';
import { COUNT_LIMIT, NumberField } from './fields';
import type { SheetPartProps } from './sheet-context';
import { TextSectionView } from './TextSectionView';

function TextSections({
  sections,
  ...props
}: SheetPartProps & { readonly sections: readonly TextSection[] }): ReactElement {
  return (
    <>
      {sections.map((section) => (
        <TextSectionView key={section} {...props} section={section} />
      ))}
    </>
  );
}

export function AbilitiesTab(props: SheetPartProps): ReactElement {
  return <TextSections {...props} sections={['traits', 'features', 'feats', 'proficiencies']} />;
}

export function EquipmentTab(props: SheetPartProps): ReactElement {
  const { t, sheet, readOnly, update } = props;
  return (
    <>
      <section className="sheet-section">
        <h3>{t('sheet.coins')}</h3>
        <div className="sheet-coins">
          {COINS.map((coin) => (
            <NumberField
              key={coin}
              label={t(`sheet.coin.${coin}`)}
              value={sheet.coins[coin]}
              min={0}
              max={COUNT_LIMIT}
              readOnly={readOnly}
              onChange={(count) => {
                update(({ coins }) => ({ coins: { ...coins, [coin]: count } }));
              }}
            />
          ))}
        </div>
      </section>
      <TextSections {...props} sections={['equipment', 'treasure']} />
    </>
  );
}

export function NotesTab(props: SheetPartProps): ReactElement {
  return (
    <>
      <TextSections
        {...props}
        sections={['notes', 'goals', 'allies', 'background', 'appearance']}
      />
      <div className="sheet-section sheet-fields">
        <InfoFields {...props} fields={LOOKS_FIELDS} />
      </div>
    </>
  );
}
