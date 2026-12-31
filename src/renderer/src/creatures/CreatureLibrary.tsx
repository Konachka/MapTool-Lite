import { useState, type ReactElement } from 'react';
import type { Creature } from '@shared/game/state';
import type { Language } from '@shared/locale';
import type { Translate } from '../App';
import { NumberField } from '../table/NumberField';
import { TokenPicture } from '../table/TokenPicture';
import { TokenImageDialog } from '../token-image/TokenImageDialog';
import { ConfirmButton, PICTURE_TYPES, Modal, pickFile } from '../ui';
import { CreatureCard } from './CreatureCard';
import { CreatureEditor } from './CreatureEditor';
import { challengeValue, newCreature } from './new-creature';
import { useCreatureLibrary } from './use-creature-library';
import './creature-library.css';

export interface Placement {
  readonly count: number;
  readonly hidden: boolean;
  readonly fight: boolean;
}

/** What the library can do only while a game is running. */
export interface LibraryTable {
  readonly hasMap: boolean;
  readonly onPlace: (creature: Creature, placement: Placement) => void;
  readonly onSaved: (creature: Creature) => void;
}

interface CreatureLibraryProps {
  readonly t: Translate;
  readonly language: Language;
  /** Undefined in the main menu, where there is no map to place anybody on. */
  readonly table?: LibraryTable;
  readonly onClose: () => void;
}

const MOST_AT_ONCE = 20;

/** The Master's own monsters, the same in the main menu and in every campaign. */
export function CreatureLibrary({
  t,
  language,
  table,
  onClose,
}: CreatureLibraryProps): ReactElement {
  const library = useCreatureLibrary();
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [chosenId, setChosenId] = useState<string>();
  const [edited, setEdited] = useState<{ readonly saved: Creature; readonly draft: Creature }>();
  /** What was asked for while the form had unsaved changes. */
  const [postponed, setPostponed] = useState<() => void>();
  const [placement, setPlacement] = useState<Placement>({ count: 1, hidden: false, fight: false });
  const [picture, setPicture] = useState<{ readonly file: File; readonly creature: Creature }>();

  const creatures = library.creatures ?? [];
  const wanted = search.trim().toLowerCase();
  const kinds = [...new Set(creatures.map((creature) => creature.kind).filter(Boolean))].sort(
    (a, b) => a.localeCompare(b, language),
  );
  const found = creatures
    .filter((creature) => !kind || creature.kind === kind)
    .filter(({ name }) => name.toLowerCase().includes(wanted))
    .toSorted(
      (a, b) =>
        challengeValue(a.challenge) - challengeValue(b.challenge) ||
        a.name.localeCompare(b.name, language),
    );
  const chosen = creatures.find(({ id }) => id === chosenId);

  /** Does it at once, or after a question if it would throw away what was typed. */
  const leaveForm = (action: () => void): void => {
    const leave = (): void => {
      setPostponed(undefined);
      setEdited(undefined);
      action();
    };
    // A function given to the setter would be called instead of stored.
    if (edited && edited.draft !== edited.saved) setPostponed(() => leave);
    else leave();
  };
  const edit = (creature: Creature): void => {
    setEdited({ saved: creature, draft: creature });
  };
  const save = async (creature: Creature): Promise<void> => {
    // After a failure the form stays open with everything that was typed.
    if (!(await library.save(creature))) return;
    table?.onSaved(creature);
    setEdited(undefined);
    setChosenId(creature.id);
  };
  const choosePicture = (creature: Creature): void => {
    pickFile(PICTURE_TYPES, (file) => {
      setPicture({ file, creature });
    });
  };
  const applyPicture = async (
    creature: Creature,
    { image, ...look }: { readonly image: Blob } & Pick<Creature, 'shape' | 'frameColor'>,
  ): Promise<void> => {
    setPicture(undefined);
    const imageId = await library.saveImage(image);
    if (imageId === undefined) return;
    if (!edited) {
      await save({ ...creature, ...look, imageId });
      return;
    }
    // The form may have been left, or typed in, while the picture was being stored.
    setEdited((current) =>
      current?.draft.id === creature.id
        ? { ...current, draft: { ...current.draft, ...look, imageId } }
        : current,
    );
  };

  return (
    <>
      <Modal
        title={t('creatures.title')}
        closeLabel={t('common.close')}
        className="creature-library"
        onClose={() => {
          leaveForm(onClose);
        }}
      >
        {postponed && (
          <div className="confirm" role="alertdialog" aria-label={t('creature.unsaved')}>
            <p>{t('creature.unsaved')}</p>
            <div className="row">
              <button type="button" className="danger" onClick={postponed}>
                {t('creature.discard')}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => {
                  setPostponed(undefined);
                }}
              >
                {t('creature.keepEditing')}
              </button>
            </div>
          </div>
        )}
        {library.problem && (
          <p className="creature-problem" role="alert">
            {t(library.problem)}
          </p>
        )}
        <div className="creature-columns">
          <div className="creature-list">
            <button
              type="button"
              className="primary"
              disabled={!library.creatures}
              onClick={() => {
                leaveForm(() => {
                  setChosenId(undefined);
                  edit(newCreature(''));
                });
              }}
            >
              {t('creatures.new')}
            </button>
            <input
              type="search"
              aria-label={t('creatures.search')}
              placeholder={t('creatures.search')}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
              }}
            />
            <select
              aria-label={t('creatures.kind')}
              value={kind}
              onChange={(event) => {
                setKind(event.target.value);
              }}
            >
              <option value="">{t('creatures.anyKind')}</option>
              {kinds.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
            {Boolean(creatures.length) && !found.length && (
              <p className="hint">{t('creatures.nothing')}</p>
            )}
            <ul className="item-list">
              {found.map((creature) => (
                <li key={creature.id}>
                  <button
                    type="button"
                    className="item"
                    aria-pressed={creature.id === chosenId}
                    onClick={() => {
                      leaveForm(() => {
                        setChosenId(creature.id);
                      });
                    }}
                  >
                    <TokenPicture token={creature} />
                    <span className="item-name">{creature.name}</span>
                    <span className="hint">
                      {[
                        creature.challenge &&
                          t('creature.challengeShort', { challenge: creature.challenge }),
                        creature.kind,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="creature-details">
            {edited && (
              <CreatureEditor
                key={edited.saved.id}
                t={t}
                draft={edited.draft}
                onChange={(patch) => {
                  setEdited(
                    (current) => current && { ...current, draft: { ...current.draft, ...patch } },
                  );
                }}
                saving={library.busy}
                onPicture={() => {
                  choosePicture(edited.draft);
                }}
                onSave={(creature) => void save(creature)}
                onCancel={() => {
                  leaveForm(() => undefined);
                }}
              />
            )}
            {!edited && !chosen && library.creatures && (
              <>
                <p>{t(creatures.length ? 'creatures.choose' : 'creatures.empty')}</p>
                {!creatures.length && <p className="hint">{t('creatures.emptyHint')}</p>}
              </>
            )}
            {!edited && chosen && (
              <>
                <div className="row">
                  <TokenPicture token={chosen} />
                  <h3 className="grow">{chosen.name}</h3>
                </div>
                {table && (
                  <form
                    className="creature-placement"
                    onSubmit={(event) => {
                      event.preventDefault();
                      table.onPlace(chosen, placement);
                    }}
                  >
                    <NumberField
                      label={t('creatures.count')}
                      value={placement.count}
                      min={1}
                      max={MOST_AT_ONCE}
                      onChange={(count) => {
                        setPlacement({ ...placement, count: Math.round(count) });
                      }}
                    />
                    {(['hidden', 'fight'] as const).map((option) => (
                      <label key={option} className="check">
                        <input
                          type="checkbox"
                          checked={placement[option]}
                          onChange={(event) => {
                            setPlacement({ ...placement, [option]: event.target.checked });
                          }}
                        />
                        {t(`creatures.${option}`)}
                      </label>
                    ))}
                    <button type="submit" className="primary" disabled={!table.hasMap}>
                      {t('creatures.place')}
                    </button>
                  </form>
                )}
                {table && !table.hasMap && <p className="hint">{t('creatures.needMap')}</p>}
                <CreatureCard key={chosen.id} t={t} language={language} creature={chosen} />
                <div className="row">
                  <button
                    type="button"
                    onClick={() => {
                      choosePicture(chosen);
                    }}
                  >
                    {t('creatures.picture')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      edit(chosen);
                    }}
                  >
                    {t('creatures.edit')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const name = t('creatures.copyName', { name: chosen.name });
                      edit({ ...chosen, id: crypto.randomUUID(), name });
                    }}
                  >
                    {t('creatures.copy')}
                  </button>
                  <ConfirmButton
                    t={t}
                    className="danger-text"
                    label={t('creatures.delete')}
                    question={t('creatures.deleteQuestion', { name: chosen.name })}
                    onConfirm={() => void library.remove(chosen.id)}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </Modal>
      {picture && (
        <TokenImageDialog
          t={t}
          file={picture.file}
          initialShape={picture.creature.shape}
          initialFrameColor={picture.creature.frameColor}
          onCancel={() => {
            setPicture(undefined);
          }}
          onConfirm={(result) => void applyPicture(picture.creature, result)}
        />
      )}
    </>
  );
}
