import { useState, type ReactElement } from 'react';
import { assetUrl } from '@shared/assets';
import type { Character } from '@shared/game/state';
import type { Language } from '@shared/locale';
import type { CharacterSheet } from '@shared/rules/character';
import { renderSheetHtml } from '@shared/sheet-print';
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

type Problem = 'sheet.printFailed' | 'image.failed';

const readAsDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
    };
    reader.onerror = () => {
      reject(new Error('The portrait could not be read', { cause: reader.error }));
    };
    reader.readAsDataURL(blob);
  });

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
  const [problem, setProblem] = useState<Problem>();
  const { sheet, portraitId } = character;
  const portraitUrl = portraitId ? assetUrl({ kind: 'image', imageId: portraitId }) : undefined;

  const print = async (): Promise<void> => {
    setProblem(undefined);
    try {
      const portrait = portraitUrl
        ? await readAsDataUrl(await (await fetch(portraitUrl)).blob())
        : undefined;
      await window.maptool.printSheet(renderSheetHtml(sheet, language, portrait), sheet.name);
    } catch (error) {
      console.error('Printing the sheet failed', error);
      setProblem('sheet.printFailed');
    }
  };
  const changePortrait = async (file: File): Promise<void> => {
    setProblem(undefined);
    try {
      onPortrait(await window.maptool.saveImage(await file.arrayBuffer()));
    } catch (error) {
      console.warn('The portrait was not accepted', error);
      setProblem('image.failed');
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
        <button type="button" onClick={() => void print()}>
          {t('sheet.savePdf')}
        </button>
        <button type="button" onClick={onClose}>
          {t('common.close')}
        </button>
      </header>
      {problem && <p role="alert">{t(problem)}</p>}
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
