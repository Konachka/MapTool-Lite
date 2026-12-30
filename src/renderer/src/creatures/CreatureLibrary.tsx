import { useState, type ReactElement } from 'react';
import type { Creature, GameState } from '@shared/game/state';
import type { Language } from '@shared/locale';
import type { Translate } from '../App';
import type { GameClient } from '../game/game-client';
import { NumberField } from '../table/NumberField';
import { TokenPicture } from '../table/TokenPicture';
import { ConfirmButton, Modal } from '../ui';
import { CreatureCard } from './CreatureCard';
import { CreatureEditor } from './CreatureEditor';
import { challengeValue, newCreature } from './new-creature';

export type CreatureLook = Pick<Creature, 'imageId' | 'shape' | 'frameColor'>;

export interface Placement {
  readonly count: number;
  readonly hidden: boolean;
  readonly fight: boolean;
}

interface CreatureLibraryProps {
  readonly t: Translate;
  readonly language: Language;
  readonly client: GameClient;
  readonly state: GameState;
  readonly canPlace: boolean;
  readonly onPlace: (creature: Creature, placement: Placement) => void;
  /** Lets the Master choose and frame a picture, then hands over the new look. */
  readonly onPicture: (current: CreatureLook, apply: (look: CreatureLook) => void) => void;
  readonly onClose: () => void;
}

const MOST_AT_ONCE = 20;

/** The Master's own monsters, kept in the campaign. */
export function CreatureLibrary({
  t,
  language,
  client,
  state,
  canPlace,
  onPlace,
  onPicture,
  onClose,
}: CreatureLibraryProps): ReactElement {
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [chosenId, setChosenId] = useState<string>();
  const [edited, setEdited] = useState<{ readonly saved: Creature; readonly draft: Creature }>();
  /** What was asked for while the form had unsaved changes. */
  const [postponed, setPostponed] = useState<() => void>();
  const [placement, setPlacement] = useState<Placement>({ count: 1, hidden: false, fight: false });

  const creatures = Object.values(state.creatures);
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
  const save = (creature: Creature): void => {
    client.run({ type: 'creature.save', creature });
    setEdited(undefined);
    setChosenId(creature.id);
  };

  return (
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
      <div className="creature-columns">
        <div className="creature-list">
          <button
            type="button"
            className="primary"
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
              onPicture={onPicture}
              onSave={save}
              onCancel={() => {
                leaveForm(() => undefined);
              }}
            />
          )}
          {!edited && !chosen && (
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
              <form
                className="creature-placement"
                onSubmit={(event) => {
                  event.preventDefault();
                  onPlace(chosen, placement);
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
                <button type="submit" className="primary" disabled={!canPlace}>
                  {t('creatures.place')}
                </button>
              </form>
              {!canPlace && <p className="hint">{t('creatures.needMap')}</p>}
              <CreatureCard key={chosen.id} t={t} language={language} creature={chosen} />
              <div className="row">
                <button
                  type="button"
                  onClick={() => {
                    onPicture(chosen, (look) => {
                      save({ ...chosen, ...look });
                    });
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
                  onConfirm={() => {
                    client.run({ type: 'creature.delete', id: chosen.id });
                  }}
                />
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
