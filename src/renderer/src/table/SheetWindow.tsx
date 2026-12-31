import { useState, type ReactElement } from 'react';
import { assetUrl } from '@shared/assets';
import type { Character } from '@shared/game/state';
import type { Language } from '@shared/locale';
import type { CharacterSheet } from '@shared/rules/character';
import type { Translate } from '../App';
import { CharacterSheetView } from '../sheet/CharacterSheetView';
import { pickFile } from '../ui';
import type { RollRequest } from './DiceTray';

interface SheetWindowProps {
  readonly t: Translate;
  readonly language: Language;
  readonly character: Character;
  readonly onChange: (patch: Partial<CharacterSheet>) => void;
  readonly onRoll: (roll: RollRequest) => void;
  readonly onPortrait: (imageId: string) => void;
  readonly onClose: () => void;
}

/** Stands beside the map instead of covering it: people look at both during a fight. */
export function SheetWindow({
  t,
  language,
  character,
  onChange,
  onRoll,
  onPortrait,
  onClose,
}: SheetWindowProps): ReactElement {
  const [isRefused, setRefused] = useState(false);
  const { sheet, portraitId } = character;
  const portraitUrl = portraitId ? assetUrl({ kind: 'image', imageId: portraitId }) : undefined;

  const changePortrait = async (file: File): Promise<void> => {
    setRefused(false);
    try {
      onPortrait(await window.maptool.saveImage(await file.arrayBuffer()));
    } catch (error) {
      console.warn('The portrait was not accepted', error);
      setRefused(true);
    }
  };

  return (
    <section
      className="sheet-window"
      aria-label={sheet.name}
      onKeyDown={(event) => {
        // Letters typed here are not shortcuts of the table.
        event.stopPropagation();
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        onClose();
      }}
    >
      <header className="row sheet-window-bar">
        <span className="grow">{sheet.name}</span>
        <button type="button" onClick={onClose}>
          {t('common.close')}
        </button>
      </header>
      {isRefused && <p role="alert">{t('image.failed')}</p>}
      <div className="sheet-window-body">
        <CharacterSheetView
          key={character.id}
          t={t}
          language={language}
          sheet={sheet}
          portraitUrl={portraitUrl}
          readOnly={false}
          onChange={onChange}
          onRoll={(roll) => {
            onRoll({ ...roll, hidden: false });
          }}
          onPickPortrait={() => {
            pickFile('image/png,image/jpeg', (file) => void changePortrait(file));
          }}
        />
      </div>
    </section>
  );
}
