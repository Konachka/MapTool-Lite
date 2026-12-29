import { useEffect, useState, type ReactElement } from 'react';
import type { Creature, GameState } from '@shared/game/state';
import type { Language } from '@shared/locale';
import type { Translate } from '../App';
import type { GameClient } from '../game/game-client';
import { NumberField } from '../table/NumberField';
import { TokenPicture } from '../table/TokenPicture';
import { ConfirmButton, Modal } from '../ui';
import { CreatureCard } from './CreatureCard';
import { CreatureEditor } from './CreatureEditor';
import {
  challengeValue,
  loadRuleCreatures,
  newCreature,
  toCreature,
  type RuleCreature,
} from './srd';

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
  readonly onPicture: (creature: Creature) => void;
  readonly onClose: () => void;
}

type Source = 'all' | 'own' | 'rules';
const SOURCES: readonly Source[] = ['all', 'own', 'rules'];
const MOST_AT_ONCE = 20;

type Rules =
  | { readonly status: 'loading' | 'failed' }
  | { readonly status: 'ready'; readonly creatures: readonly RuleCreature[] };

const useRules = (): Rules => {
  const [rules, setRules] = useState<Rules>({ status: 'loading' });
  useEffect(() => {
    let isOpen = true;
    const load = async (): Promise<void> => {
      try {
        const creatures = await loadRuleCreatures();
        if (isOpen) setRules({ status: 'ready', creatures });
      } catch (error) {
        console.error('The creatures of the rules could not be read', error);
        if (isOpen) setRules({ status: 'failed' });
      }
    };
    void load();
    return () => {
      isOpen = false;
    };
  }, []);
  return rules;
};

/** The Master's monsters: those of the open rules and those of the campaign. */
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
  const rules = useRules();
  const [search, setSearch] = useState('');
  const [source, setSource] = useState<Source>('all');
  const [kind, setKind] = useState('');
  const [chosenId, setChosenId] = useState<string>();
  const [edited, setEdited] = useState<Creature>();
  const [placement, setPlacement] = useState<Placement>({ count: 1, hidden: false, fight: false });

  // One taken from the rules may have been changed since, and then replaces the original.
  const own = Object.values(state.creatures);
  const ruleList =
    rules.status === 'ready' ? rules.creatures.map((rule) => toCreature(rule, language)) : [];
  const bySource: Readonly<Record<Source, readonly Creature[]>> = {
    all: [...own, ...ruleList.filter(({ id }) => !state.creatures[id])],
    own,
    rules: ruleList.map((creature) => state.creatures[creature.id] ?? creature),
  };
  const englishNames = new Map(
    rules.status === 'ready' ? rules.creatures.map(({ id, name }) => [id, name.en]) : [],
  );
  const wanted = search.trim().toLowerCase();
  const kinds = [...new Set(bySource.all.map((creature) => creature.kind).filter(Boolean))].sort(
    (a, b) => a.localeCompare(b, language),
  );
  const found = bySource[source]
    .filter((creature) => !kind || creature.kind === kind)
    .filter(({ id, name }) =>
      [name, englishNames.get(id) ?? ''].some((text) => text.toLowerCase().includes(wanted)),
    )
    .toSorted(
      (a, b) =>
        challengeValue(a.challenge) - challengeValue(b.challenge) ||
        a.name.localeCompare(b.name, language),
    );
  const chosen = bySource.all.find(({ id }) => id === chosenId);
  const isOwn = Boolean(chosen && state.creatures[chosen.id]);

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
      onClose={onClose}
    >
      <div className="creature-columns">
        <div className="creature-list">
          <input
            type="search"
            autoFocus
            aria-label={t('creatures.search')}
            placeholder={t('creatures.search')}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
          />
          <div className="switch">
            {SOURCES.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={source === option}
                onClick={() => {
                  setSource(option);
                }}
              >
                {t(`creatures.source.${option}`)}
              </button>
            ))}
          </div>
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
          {rules.status === 'loading' && <p role="status">{t('common.loading')}</p>}
          {rules.status === 'failed' && <p role="alert">{t('creatures.loadFailed')}</p>}
          {rules.status !== 'loading' && !found.length && (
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
                    setChosenId(creature.id);
                    setEdited(undefined);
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
          <button
            type="button"
            onClick={() => {
              setEdited(newCreature(''));
            }}
          >
            {t('creatures.new')}
          </button>
        </div>

        <div className="creature-details">
          {edited && (
            <CreatureEditor
              key={edited.id}
              t={t}
              creature={edited}
              onSave={save}
              onCancel={() => {
                setEdited(undefined);
              }}
            />
          )}
          {!edited && !chosen && (
            <>
              <p>{t('creatures.choose')}</p>
              <p className="hint">{t('creatures.license')}</p>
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
                    onPicture(chosen);
                  }}
                >
                  {t('creatures.picture')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEdited(chosen);
                  }}
                >
                  {t('creatures.edit')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const name = t('creatures.copyName', { name: chosen.name });
                    setEdited({ ...chosen, id: crypto.randomUUID(), name });
                  }}
                >
                  {t('creatures.copy')}
                </button>
                {isOwn && (
                  <ConfirmButton
                    t={t}
                    className="danger-text"
                    label={t('creatures.delete')}
                    question={t('creatures.deleteQuestion', { name: chosen.name })}
                    onConfirm={() => {
                      client.run({ type: 'creature.delete', id: chosen.id });
                    }}
                  />
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
